// PDF analysis core. Builds an independent, re-measured model of every page
// (AGENT_06 §3.6: never trust the renderer's self-probe).
//
//  pdf-lib  -> page boxes (Media/Crop/Bleed/Trim), Info dictionary, font dictionaries
//  pdfjs v6 -> text runs with positions, operator list (paths/images/clips), link annotations
import path from 'node:path';
import { createRequire } from 'node:module';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument, PDFName } from 'pdf-lib';
import { sha256Hex } from '@book-factory/bus-protocol';

const require = createRequire(import.meta.url);
const PDFJS_DIR = path.dirname(require.resolve('pdfjs-dist/package.json'));
export const PDFJS_VERSION = pdfjs.version;
const OPS = pdfjs.OPS;

const PAINT = {
  [OPS.fill]: 'fill', [OPS.eoFill]: 'fill',
  [OPS.stroke]: 'stroke', [OPS.closeStroke]: 'stroke',
  [OPS.fillStroke]: 'fillStroke', [OPS.eoFillStroke]: 'fillStroke',
  [OPS.closeFillStroke]: 'fillStroke', [OPS.closeEOFillStroke]: 'fillStroke',
};
const TEXT_SHOW = new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText]);

// ---- 2D affine helpers (pdf.js convention: m1 x m2 applies m2 first) ----
export const mul = (m1, m2) => [
  m1[0] * m2[0] + m1[2] * m2[1], m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3], m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4], m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
];
export const apply = (m, x, y) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
export function bboxT(m, b) {
  const pts = [apply(m, b[0], b[1]), apply(m, b[2], b[1]), apply(m, b[0], b[3]), apply(m, b[2], b[3])];
  return [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
}
export function intersect(a, b) {
  if (!a) return b; if (!b) return a;
  const r = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  return r[0] < r[2] && r[1] < r[3] ? r : null;
}
export const area = (b) => (b ? Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]) : 0);
const scaleX = (m) => Math.hypot(m[0], m[1]);
const scaleY = (m) => Math.hypot(m[2], m[3]);
const boxArr = (r) => [r.x, r.y, r.x + r.width, r.y + r.height];

function hexOf(args) {
  if (typeof args?.[0] === 'string') return args[0].toLowerCase();
  if (args && args.length >= 3) return '#' + [0, 1, 2].map((i) => Math.round(Math.max(0, Math.min(255, args[i]))).toString(16).padStart(2, '0')).join('');
  return '#000000';
}
export const isWhiteHex = (hex) => /^#(f[c-f]){3}$/i.test(hex ?? '');

export async function loadPdf(bytes) {
  const data = new Uint8Array(bytes);
  const header = Buffer.from(data.subarray(0, 1024)).toString('latin1');
  const version = /%PDF-(\d\.\d)/.exec(header)?.[1] ?? null;
  const lib = await PDFDocument.load(data, { updateMetadata: false, ignoreEncryption: false });
  const doc = await pdfjs.getDocument({
    data: data.slice(),
    useSystemFonts: false,
    disableFontFace: true,
    isEvalSupported: false,
    verbosity: 0,
    standardFontDataUrl: path.join(PDFJS_DIR, 'standard_fonts') + path.sep,
    cMapUrl: path.join(PDFJS_DIR, 'cmaps') + path.sep,
    cMapPacked: true,
    wasmUrl: path.join(PDFJS_DIR, 'wasm') + path.sep,
  }).promise;
  return { lib, doc, version, sha256: sha256Hex(Buffer.from(bytes)), bytes: Buffer.from(bytes) };
}

function decodeName(n) {
  if (!n) return null;
  const s = n.asString ? n.asString() : String(n);
  return s.replace(/^\//, '').replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

export function pdfInfo(lib) {
  const info = (k) => { try { return lib[`get${k}`]() ?? null; } catch { return null; } };
  return {
    title: info('Title'), author: info('Author'), subject: info('Subject'), keywords: info('Keywords'),
    producer: info('Producer'), creator: info('Creator'),
  };
}

function pageBoxes(libPage) {
  const has = (k) => !!libPage.node.get(PDFName.of(k));
  const media = boxArr(libPage.getMediaBox());
  const crop = has('CropBox') ? boxArr(libPage.getCropBox()) : media;
  const bleed = has('BleedBox') ? boxArr(libPage.getBleedBox()) : crop;
  const trim = has('TrimBox') ? boxArr(libPage.getTrimBox()) : crop;
  return { media, crop, bleed, trim, hasTrim: has('TrimBox'), hasBleed: has('BleedBox') };
}

// Walk the operator list tracking CTM, clip, colours and alpha.
async function walkOperators(page, view) {
  const { fnArray, argsArray } = await page.getOperatorList({ intent: 'print' });
  let st = { ctm: [1, 0, 0, 1, 0, 0], fill: '#000000', stroke: '#000000', lw: 1, fa: 1, sa: 1, clip: view, pendingClip: false };
  const stack = [];
  const paths = [];
  const images = [];
  let textShows = 0;
  const pushImage = (objId, w, h, kind) => {
    const bb = bboxT(st.ctm, [0, 0, 1, 1]);
    const vis = intersect(st.clip, bb);
    if (!vis || st.fa === 0) return;
    const wPt = scaleX(st.ctm);
    const hPt = scaleY(st.ctm);
    const dpiX = wPt > 0 ? w / (wPt / 72) : Infinity;
    const dpiY = hPt > 0 ? h / (hPt / 72) : Infinity;
    images.push({ objId, pxW: w, pxH: h, bbox: vis, drawnWpt: wPt, drawnHpt: hPt, dpiX, dpiY, dpi: Math.min(dpiX, dpiY), kind });
  };
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i];
    const a = argsArray[i];
    switch (fn) {
      case OPS.save: stack.push({ ...st }); break;
      case OPS.restore: st = stack.pop() ?? st; break;
      case OPS.transform: st.ctm = mul(st.ctm, a); break;
      case OPS.paintFormXObjectBegin:
        stack.push({ ...st });
        if (Array.isArray(a?.[0]) || ArrayBuffer.isView(a?.[0])) st.ctm = mul(st.ctm, Array.from(a[0]));
        if (a?.[1]) st.clip = intersect(st.clip, bboxT(st.ctm, Array.from(a[1])));
        break;
      case OPS.paintFormXObjectEnd: st = stack.pop() ?? st; break;
      case OPS.clip: case OPS.eoClip: st.pendingClip = true; break;
      case OPS.setFillRGBColor: st.fill = hexOf(a); break;
      case OPS.setStrokeRGBColor: st.stroke = hexOf(a); break;
      case OPS.setFillGray: st.fill = hexOf([a[0] * 255, a[0] * 255, a[0] * 255]); break;
      case OPS.setStrokeGray: st.stroke = hexOf([a[0] * 255, a[0] * 255, a[0] * 255]); break;
      case OPS.setFillColorN: case OPS.setFillCMYKColor: st.fill = '#7f7f7e'; break; // pattern/CMYK: treat as visible ink
      case OPS.setStrokeColorN: case OPS.setStrokeCMYKColor: st.stroke = '#7f7f7e'; break;
      case OPS.setLineWidth: st.lw = a[0]; break;
      case OPS.setGState:
        for (const [k, v] of a?.[0] ?? []) { if (k === 'ca') st.fa = v; else if (k === 'CA') st.sa = v; else if (k === 'LW') st.lw = v; }
        break;
      case OPS.constructPath: {
        const [op, , minMax] = a;
        if (!minMax || !Number.isFinite(minMax[0]) || !Number.isFinite(minMax[2])) { st.pendingClip = false; break; }
        let bb = bboxT(st.ctm, Array.from(minMax));
        if (st.pendingClip) { st.clip = intersect(st.clip, bb) ?? [0, 0, 0, 0]; st.pendingClip = false; }
        const kind = PAINT[op];
        if (!kind) break; // endPath: clip-only geometry
        if (kind !== 'fill') { const hw = (st.lw * Math.max(scaleX(st.ctm), scaleY(st.ctm))) / 2; bb = [bb[0] - hw, bb[1] - hw, bb[2] + hw, bb[3] + hw]; }
        const vis = intersect(st.clip, bb);
        if (!vis) break;
        const color = kind === 'stroke' ? st.stroke : st.fill;
        const alpha = kind === 'stroke' ? st.sa : st.fa;
        const invisible = alpha === 0 || (kind === 'fill' && isWhiteHex(st.fill));
        paths.push({ bbox: vis, raw: bb, kind, color, alpha, invisible, lineWidth: st.lw * Math.max(scaleX(st.ctm), scaleY(st.ctm)) });
        break;
      }
      case OPS.paintImageXObject: pushImage(a[0], a[1], a[2], 'xobject'); break;
      case OPS.paintInlineImageXObject: pushImage('inline', a[0]?.width ?? 0, a[0]?.height ?? 0, 'inline'); break;
      case OPS.paintImageMaskXObject: pushImage('mask', a[0]?.width ?? 0, a[0]?.height ?? 0, 'mask'); break;
      case OPS.shadingFill: { const vis = st.clip; if (vis) paths.push({ bbox: vis, raw: vis, kind: 'shading', color: '#7f7f7e', alpha: st.fa, invisible: st.fa === 0 }); break; }
      default:
        if (TEXT_SHOW.has(fn)) textShows++;
    }
  }
  return { paths, images, textShows };
}

function buildLines(items) {
  const sorted = [...items].sort((p, q) => (Math.abs(q.y - p.y) > 0.01 ? q.y - p.y : p.x - q.x));
  const lines = [];
  for (const it of sorted) {
    const line = lines.find((l) => Math.abs(l.y - it.y) <= Math.max(1.2, 0.35 * Math.min(l.fontSize, it.fontSize)));
    if (line) { line.items.push(it); line.fontSize = Math.max(line.fontSize, it.fontSize); }
    else lines.push({ y: it.y, fontSize: it.fontSize, items: [it] });
  }
  for (const l of lines) {
    l.items.sort((p, q) => p.x - q.x);
    let text = '';
    let prevEnd = null;
    for (const it of l.items) {
      if (prevEnd !== null && it.x - prevEnd > 0.18 * it.fontSize && !text.endsWith(' ') && !it.str.startsWith(' ')) text += ' ';
      text += it.str;
      prevEnd = it.x + it.w;
    }
    l.text = text.replace(/\s+/g, ' ').trim();
    l.bbox = [Math.min(...l.items.map((i) => i.bbox[0])), Math.min(...l.items.map((i) => i.bbox[1])), Math.max(...l.items.map((i) => i.bbox[2])), Math.max(...l.items.map((i) => i.bbox[3]))];
    l.fonts = [...new Set(l.items.map((i) => i.fontName))];
  }
  return lines.sort((p, q) => q.y - p.y);
}

// -> model { numPages, version, info, sha256, pages[], doc, lib }
export async function analyzePdf(bytes, { onPage = null } = {}) {
  const { lib, doc, version, sha256 } = await loadPdf(bytes);
  const libPages = lib.getPages();
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const boxes = pageBoxes(libPages[n - 1]);
    const view = Array.from(page.view);
    const tc = await page.getTextContent({ disableNormalization: false });
    const text = [];
    for (const t of tc.items) {
      if (!t.str || !t.str.trim()) continue;
      const tr = t.transform;
      const fontSize = Math.hypot(tr[2], tr[3]) || Math.hypot(tr[0], tr[1]) || 1;
      const style = tc.styles[t.fontName] ?? {};
      const asc = Number.isFinite(style.ascent) ? style.ascent : 0.8;
      const desc = Number.isFinite(style.descent) ? style.descent : -0.2;
      const x = tr[4];
      const y = tr[5];
      const w = t.width;
      text.push({ str: t.str, x, y, w, fontSize, fontName: t.fontName, bbox: [x, y + desc * fontSize, x + w, y + asc * fontSize] });
    }
    const ops = await walkOperators(page, boxes.media);
    const annots = (await page.getAnnotations({ intent: 'display' }))
      .filter((an) => an.annotationType === 2)
      .map((an) => ({ rect: Array.from(an.rect), dest: an.dest ?? null, url: an.url ?? an.unsafeUrl ?? null, action: an.action ?? null }));
    const model = { index: n, view, boxes, text, lines: buildLines(text), paths: ops.paths, images: ops.images, textShows: ops.textShows, annots };
    pages.push(model);
    page.cleanup();
    if (onPage) await onPage(model);
  }
  return { numPages: doc.numPages, version, info: pdfInfo(lib), sha256, pages, doc, lib };
}

export async function resolveDestPage(doc, dest) {
  try {
    const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
    if (!Array.isArray(explicit) || !explicit.length) return null;
    const ref = explicit[0];
    if (Number.isInteger(ref)) return ref + 1;
    if (ref && typeof ref === 'object') return (await doc.getPageIndex(ref)) + 1;
    return null;
  } catch { return null; }
}

export { decodeName, PDFJS_DIR, buildLines };
