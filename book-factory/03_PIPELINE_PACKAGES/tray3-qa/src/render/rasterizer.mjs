// Playwright visual inspection: pdf.js runs inside headless Chromium and paints
// PDF pages onto a canvas at a requested DPI. Everything is served through a
// Playwright route on a private origin — zero network access.
import fs from 'node:fs/promises';
import path from 'node:path';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { PDFJS_DIR } from '../pdf/analyze.mjs';
import { BusError } from '@book-factory/bus-protocol';

const ORIGIN = 'http://qa-render.local';
const PAGE_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<script type="module">
import * as pdfjsLib from '/pdfjs/build/pdf.mjs';
pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdfjs/build/pdf.worker.mjs';
const docs = {};
window.__open = async (id) => {
  docs[id] = await pdfjsLib.getDocument({ url: '/doc/' + id + '.pdf', standardFontDataUrl: '/pdfjs/standard_fonts/',
    cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, wasmUrl: '/pdfjs/wasm/', isEvalSupported: false }).promise;
  return docs[id].numPages;
};
window.__render = async (id, n, scale) => {
  const page = await docs[id].getPage(n);
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const ctx = c.getContext('2d', { alpha: false });
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, canvas: c, viewport: vp, intent: 'print', background: '#ffffff' }).promise;
  const url = c.toDataURL('image/png');
  page.cleanup();
  return { url, view: page.view, width: c.width, height: c.height };
};
window.__close = async (id) => { if (docs[id]) { await docs[id].destroy(); delete docs[id]; } };
window.__ready = true;
</script></body></html>`;

const MIME = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json', '.bcmap': 'application/octet-stream', '.pfb': 'application/octet-stream', '.ttf': 'font/ttf', '.wasm': 'application/wasm' };

export class Rasterizer {
  constructor(browser, context, page) { Object.assign(this, { browser, context, page, docs: new Map(), seq: 0 }); }

  static async launch() {
    let browser;
    try { browser = await chromium.launch({ args: ['--disable-gpu', '--font-render-hinting=none'] }); }
    catch (err) { throw new BusError('E903', `cannot launch Chromium for visual inspection: ${err.message}`, { cause: err }); }
    const context = await browser.newContext({ deviceScaleFactor: 1 });
    const r = new Rasterizer(browser, context, null);
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== ORIGIN) return route.abort('blockedbyclient');
      if (url.pathname === '/' || url.pathname === '/index.html') return route.fulfill({ body: PAGE_HTML, contentType: 'text/html' });
      if (url.pathname.startsWith('/doc/')) {
        const id = path.basename(url.pathname, '.pdf');
        const bytes = r.docs.get(id);
        return bytes ? route.fulfill({ body: bytes, contentType: 'application/pdf' }) : route.fulfill({ status: 404, body: '' });
      }
      if (url.pathname.startsWith('/pdfjs/')) {
        const rel = decodeURIComponent(url.pathname.slice('/pdfjs/'.length));
        const file = path.join(PDFJS_DIR, rel);
        if (!file.startsWith(PDFJS_DIR)) return route.fulfill({ status: 403, body: '' });
        try { return route.fulfill({ body: await fs.readFile(file), contentType: MIME[path.extname(file)] ?? 'application/octet-stream' }); }
        catch { return route.fulfill({ status: 404, body: '' }); }
      }
      return route.fulfill({ status: 404, body: '' });
    });
    r.page = await context.newPage();
    await r.page.goto(`${ORIGIN}/`);
    await r.page.waitForFunction(() => window.__ready === true, null, { timeout: 30_000 });
    r.versions = { chromium: browser.version() };
    return r;
  }

  async open(bytes) {
    const id = `d${++this.seq}`;
    this.docs.set(id, Buffer.from(bytes));
    const pages = await this.page.evaluate((i) => window.__open(i), id);
    return { id, pages };
  }

  // -> { png: Buffer, width, height, data: RGBA Buffer, view, scale }
  async render(docId, pageNo, dpi) {
    const scale = dpi / 72;
    const res = await this.page.evaluate(([i, n, s]) => window.__render(i, n, s), [docId, pageNo, scale]);
    const png = Buffer.from(res.url.split(',')[1], 'base64');
    const decoded = PNG.sync.read(png);
    return { png, width: decoded.width, height: decoded.height, data: decoded.data, view: res.view, scale };
  }

  async closeDoc(docId) { await this.page.evaluate((i) => window.__close(i), docId); this.docs.delete(docId); }
  async close() { await this.browser?.close(); }
}

// ---- pixel helpers ----
export function chromaStats(img, region = null) {
  const { width, height, data } = img;
  const [x0, y0, x1, y1] = region ?? [0, 0, width, height];
  let max = 0; let count = 0; let total = 0;
  for (let y = Math.max(0, y0); y < Math.min(height, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(width, x1); x++) {
      const i = (y * width + x) * 4;
      const r = data[i]; const g = data[i + 1]; const b = data[i + 2];
      const c = Math.max(r, g, b) - Math.min(r, g, b);
      if (c > max) max = c;
      if (c > 2) count++;
      total++;
    }
  }
  return { maxChroma: max, chromaPixels: count, totalPixels: total };
}

// Non-white ink pixels inside a PDF-space rectangle.
export function inkInPdfRect(img, pdfRect, { threshold = 10 } = {}) {
  const [vx0, , , vy1] = img.view;
  const s = img.scale;
  const x0 = Math.floor((pdfRect[0] - vx0) * s); const x1 = Math.ceil((pdfRect[2] - vx0) * s);
  const y0 = Math.floor((vy1 - pdfRect[3]) * s); const y1 = Math.ceil((vy1 - pdfRect[1]) * s);
  let ink = 0;
  for (let y = Math.max(0, y0); y < Math.min(img.height, y1); y++) {
    for (let x = Math.max(0, x0); x < Math.min(img.width, x1); x++) {
      const i = (y * img.width + x) * 4;
      if (255 - Math.min(img.data[i], img.data[i + 1], img.data[i + 2]) > threshold) ink++;
    }
  }
  return ink;
}
