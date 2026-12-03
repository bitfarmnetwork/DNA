// REFERENCE TEST DOUBLE — AGENT_04 PDF Print Engine Specialist.
// Chromium (Playwright) + Paged.js 0.4.3, fresh context per edition, zero network, edition activated
// via the edition stylesheet + html[data-edition]; bleed/crop "marks layer" CSS from theme.print;
// self-probe fix loop (orphan headings -> break-before, max 3 iterations); pdf-lib post-processing
// declares TrimBox/BleedBox and deterministic metadata. Strict E702 when embed:true fonts are absent.
// Probe scope note: this double probes orphans and empty pages only; overflow is observed and
// recorded but left to AGENT_06's independent battery (so QA feedback loops can be exercised).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { PDFDocument } from 'pdf-lib';
import { BUS, BusError, readSentinel, verifySentinel, resolveThemePack, mmToPt, sha256Hex, join } from '@book-factory/bus-protocol';
import { readRemediation } from '../../../src/remediation.mjs';
import { runStage, HARNESS_VERSION } from './common.mjs';

const require = createRequire(import.meta.url);
function packageRoot(name) {
  let dir = path.dirname(require.resolve(name));
  while (dir !== path.dirname(dir)) {
    const pj = path.join(dir, 'package.json');
    if (fs.existsSync(pj) && JSON.parse(fs.readFileSync(pj, 'utf8')).name === name) return dir;
    dir = path.dirname(dir);
  }
  throw new Error(`cannot locate package root for ${name}`);
}
const PAGED_ROOT = packageRoot('pagedjs');
const POLYFILL = fs.readFileSync(path.join(PAGED_ROOT, 'dist', 'paged.polyfill.js'), 'utf8');
const PAGED_VERSION = JSON.parse(fs.readFileSync(path.join(PAGED_ROOT, 'package.json'), 'utf8')).version;
const PW_VERSION = JSON.parse(fs.readFileSync(path.join(packageRoot('playwright'), 'package.json'), 'utf8')).version;
const MIME = { html: 'text/html', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf' };
const nf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function prepareHtml(html, { edition, trimMm, bleedMm, cropMarks, breakIds, breakTexts, suppressBlank }) {
  let h = html.replace(/<html\b([^>]*)>/, `<html$1 data-edition="${edition}">`);
  if (edition === 'ink-saving') h = h.replace('href="editions/full-colour.css"', 'href="editions/ink-saving.css"');
  if (suppressBlank) {
    const m = /\s*(<!--[^>]*-->\s*)?<div class="running-book-title"[^>]*>[\s\S]*?<\/div>(?=[\s\S]*<section class="page cover")/.exec(h);
    if (m) h = h.replace(m[0], '').replace('<div class="cover-inner">', `<div class="cover-inner">${m[0].replace(/<!--[^>]*-->/, '')}`);
  }
  for (const id of breakIds) h = h.replace(new RegExp(`(<h[1-4]\\b[^>]*id="${escRe(id)}")`), '$1 style="break-before: page"');
  for (const text of breakTexts) h = h.replace(new RegExp(`(<h[1-4]\\b)([^>]*>\\s*${escRe(text.replace(/&/g, '&amp;'))}\\s*</h[1-4]>)`), '$1 style="break-before: page"$2');
  // Engine note E-01: Paged.js 0.4.3 only honours `bleed` in an @page rule that also declares `size`.
  const marks = `<style id="marks-layer">@page { size: ${trimMm.width}mm ${trimMm.height}mm; bleed: ${bleedMm}mm; marks: ${cropMarks ? 'crop cross' : 'none'}; }</style>`;
  const boot = `<script>window.PagedConfig={auto:true,before:async()=>{await Promise.all([...document.fonts].map(f=>f.load().catch(()=>null)));await document.fonts.ready;},after:()=>{window.__pagedDone=true;}};</script><script src="/__paged.polyfill.js"></script>`;
  return h.replace('</head>', `${marks}\n${boot}\n</head>`);
}

const PROBE = () => {
  const pages = [...document.querySelectorAll('.pagedjs_page')];
  const orphans = []; const empty = []; const overflow = [];
  pages.forEach((pg, i) => {
    const content = pg.querySelector('.pagedjs_page_content');
    if (!content) return;
    if (!content.innerText.trim() && !content.querySelector('img,svg,table')) empty.push(i + 1);
    const blocks = [...content.querySelectorAll('h1,h2,h3,h4,p,li,table,figure,aside')].filter((el) => el.innerText.trim() || el.querySelector('img'));
    const last = blocks[blocks.length - 1];
    if (last && /^H[1-4]$/.test(last.tagName) && i < pages.length - 1) orphans.push({ page: i + 1, id: last.id || null, text: last.innerText.trim() });
    const box = content.getBoundingClientRect();
    for (const el of content.querySelectorAll('p,li,td,th,table,figure,img,pre')) { const r = el.getBoundingClientRect(); if (r.right > box.right + 2 || r.left < box.left - 2) { overflow.push({ page: i + 1, tag: el.tagName, excess_px: Math.round(Math.max(r.right - box.right, box.left - r.left)) }); break; } }
  });
  return { pageCount: pages.length, orphans, empty, overflow };
};

export function agent04(ctx) {
  return {
    agent: 'AGENT_04', mode: 'in-process (REFERENCE TEST DOUBLE)',
    run: ({ jobId, onLeaseAcquired }) => runStage(ctx, { agent: 'AGENT_04', stage: 'render', jobId, onLeaseAcquired, fn: async (c) => {
      const cs = await readSentinel(c.storage, jobId, 'compose');
      const cv = await verifySentinel(c.storage, cs);
      if (!cv.ok) throw new BusError('E701', `bundle/sentinel checksum mismatch (${[...cv.missing, ...cv.mismatched.map((x) => x.name)].join(', ')})`);
      const cm = JSON.parse(cv.bytes.get(`${jobId}.composed-manifest.json`).toString('utf8'));
      const files = new Map([...cv.bytes.entries()].filter(([k]) => k.startsWith(`${jobId}/`)).map(([k, b]) => [k.slice(jobId.length + 1), b]));
      const book = await c.storage.readJson(join(BUS.validated, `${jobId}.validated-book.json`));
      const theme = await resolveThemePack(c.storage, book.lineage.theme_pack_id, { roots: c.orchestrator.themeRoots });
      // E702: every embed:true font whose role the composed CSS applies must be present in the bundle.
      const css = [files.get('paged.css').toString('utf8'), ...[...files.get('book.html').toString('utf8').matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1])].join('\n').replace(/:root\s*\{[^}]*\}/g, '');
      const roleVar = { display_font: '--font-display', body_font: '--font-body', mono_font: '--font-mono' };
      const fontFiles = [...files.keys()].filter((k) => k.startsWith('assets/fonts/'));
      const missing = Object.entries(theme.theme.typography).filter(([role, spec]) => spec?.embed === true && css.includes(`var(${roleVar[role]})`) && !fontFiles.some((f) => nf(f.split('/').pop()).startsWith(nf(spec.family)))).map(([role, spec]) => `${spec.family} (${role})`);
      if (missing.length) throw new BusError('E702', `embed:true font file(s) missing from the composed bundle: ${missing.join(', ')} — refusing silent fallback`, { evidence: `bundle fonts: [${fontFiles.join(', ') || 'none'}]` });
      const remediation = await readRemediation(c.storage, jobId);
      const rd = remediation?.render_directives ?? {};
      const g = cm.geometry;
      const browser = await chromium.launch();
      const editions = {}; const audit = []; const probes = {};
      try {
        for (const edition of ['full-colour', 'ink-saving']) {
          const breakIds = new Set();
          let probe; let pdf;
          for (let iter = 1; iter <= 3; iter++) {
            const context = await browser.newContext(); // fresh engine state per render
            const page = await context.newPage();
            const html = prepareHtml(files.get('book.html').toString('utf8'), { edition, trimMm: g.trim_mm, bleedMm: g.bleed_mm, cropMarks: g.crop_marks, breakIds: [...breakIds], breakTexts: rd.force_break_before ?? [], suppressBlank: !!rd.suppress_blank_pages });
            await context.route('**/*', (route) => {
              const u = new URL(route.request().url());
              if (u.host !== 'bundle.local') return route.abort('blockedbyclient'); // zero network
              const p = decodeURIComponent(u.pathname.slice(1));
              if (p === '__paged.polyfill.js') return route.fulfill({ body: POLYFILL, contentType: 'text/javascript' });
              if (p === 'book.html') return route.fulfill({ body: html, contentType: 'text/html' });
              const b = files.get(p);
              return b ? route.fulfill({ body: b, contentType: MIME[p.split('.').pop()] ?? 'application/octet-stream' }) : route.fulfill({ status: 404, body: '' });
            });
            await page.goto('http://bundle.local/book.html');
            try { await page.waitForFunction(() => window.__pagedDone === true, null, { timeout: 180_000 }); }
            catch (err) { await context.close(); throw new BusError('E706', `Paged.js did not complete (${edition}): ${err.message}`); }
            probe = await page.evaluate(PROBE);
            const fixable = probe.orphans.filter((o) => o.id && !breakIds.has(o.id));
            audit.push({ edition, iteration: iter, pages: probe.pageCount, orphans: probe.orphans.length, empty_pages: probe.empty, overflow_observed: probe.overflow.length, fixes_applied: fixable.map((o) => `break-before:${o.id}`) });
            if (!fixable.length || iter === 3) {
              pdf = Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true }));
              await context.close();
              break;
            }
            for (const o of fixable) breakIds.add(o.id);
            await context.close();
          }
          if (probe.orphans.length) throw new BusError('E703', `${probe.orphans.length} orphan heading(s) persist after 3 fix iterations (${edition})`);
          probes[edition] = probe;
          // post-process: print boxes + deterministic metadata
          const doc = await PDFDocument.load(pdf, { updateMetadata: false });
          // TrimBox = the known trim, centred in whatever MediaBox the engine produced (never assume bleed applied).
          const tw = mmToPt(g.trim_mm.width); const th = mmToPt(g.trim_mm.height);
          for (const p of doc.getPages()) {
            const { width, height } = p.getMediaBox();
            const ix = Math.max(0, (width - tw) / 2); const iy = Math.max(0, (height - th) / 2);
            p.setBleedBox(0, 0, width, height);
            p.setTrimBox(ix, iy, width - 2 * ix, height - 2 * iy);
          }
          const meta = book.book_metadata;
          doc.setTitle(meta.title); if (meta.author) doc.setAuthor(meta.author);
          doc.setSubject(`${meta.title} — ${edition} edition`);
          doc.setKeywords([meta.sku, jobId, edition]);
          doc.setCreator(`Book Factory AGENT_04 ${HARNESS_VERSION} (reference renderer)`);
          doc.setProducer(`Paged.js ${PAGED_VERSION} + Chromium ${browser.version()} + pdf-lib`);
          doc.setCreationDate(new Date(book.validated_at)); doc.setModificationDate(new Date(book.validated_at));
          const bytes = Buffer.from(await doc.save({ useObjectStreams: false }));
          const name = `${jobId}.${edition}.pdf`;
          await c.storage.writeAtomic(join(BUS.rendered, name), bytes);
          editions[edition] = { file: name, sha256: sha256Hex(bytes), bytes: bytes.length, page_count: doc.getPageCount(), fix_iterations: audit.filter((a) => a.edition === edition).length, forced_breaks: [...breakIds] };
        }
      } finally { await browser.close(); }
      if (editions['full-colour'].page_count !== editions['ink-saving'].page_count) {
        const err = new BusError('E704', `edition page counts differ: ${editions['full-colour'].page_count} vs ${editions['ink-saving'].page_count}`);
        err.routeUpstream = true; // layout-affecting colour rules leaked -> recompose (AGENT_03)
        throw err;
      }
      const rm = {
        render_manifest_version: '1.0.0', job_id: jobId, produced_by: 'AGENT_04', produced_at: c.clock.iso(),
        engine: { name: 'bf-reference-renderer (TEST DOUBLE)', version: HARNESS_VERSION, playwright: PW_VERSION, chromium: ctx.chromiumVersion ?? null, 'paged.js': PAGED_VERSION },
        composed_hash: cm.composed_hash, editions, intentional_blank_pages: [], geometry: g,
        self_probe: Object.fromEntries(Object.entries(probes).map(([k, p]) => [k, { orphans: p.orphans.length, empty_pages: p.empty, overflow_observed: p.overflow }])),
        fix_loop_audit: audit, render_directives: rd,
      };
      const rmName = `${jobId}.render-manifest.json`;
      await c.storage.writeAtomic(join(BUS.rendered, rmName), JSON.stringify(rm, null, 2) + '\n');
      return { artifacts: [editions['full-colour'].file, editions['ink-saving'].file, rmName], versions: { rendered_hash: { 'full-colour': editions['full-colour'].sha256, 'ink-saving': editions['ink-saving'].sha256 } },
        sentinelExtra: { page_counts: { 'full-colour': editions['full-colour'].page_count, 'ink-saving': editions['ink-saving'].page_count } },
        note: `rendered ${editions['full-colour'].page_count} pp x 2 editions (Paged.js ${PAGED_VERSION}); fix iterations ${audit.length}; overflow observed on ${Object.values(probes).reduce((a, p) => a + p.overflow.length, 0)} page(s) (left to AGENT_06)` };
    } }),
  };
}
