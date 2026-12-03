// Core AGENT_04 PDF rendering engine (Playwright Chromium + Paged.js 0.4.3 + pdf-lib) per AGENT_04_DIRECTIVE.md.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { PDFDocument } from 'pdf-lib';
import {
  BUS, ORCH, PACKAGE_DIR, THEME_PACKS_DIR, BusError, deleteOwnArtifacts, mmToPt,
  readSentinel, resolveThemePack, severityOf, sha256Hex, treeHash, verifySentinel, writeSentinel, join,
} from '@book-factory/bus-protocol';

export const RENDERER_ENGINE = '@book-factory/tray2-renderer';
export const RENDERER_VERSION = '1.0.0';

const require = createRequire(import.meta.url);
function findPackageRoot(pkgName) {
  let dir = path.dirname(require.resolve(pkgName));
  while (dir !== path.dirname(dir)) {
    const pj = path.join(dir, 'package.json');
    if (fs.existsSync(pj) && JSON.parse(fs.readFileSync(pj, 'utf8')).name === pkgName) return dir;
    dir = path.dirname(dir);
  }
  throw new Error(`unable to locate package.json for ${pkgName}`);
}

const PAGED_ROOT = findPackageRoot('pagedjs');
const PAGED_POLYFILL = fs.readFileSync(path.join(PAGED_ROOT, 'dist', 'paged.polyfill.js'), 'utf8');
export const PAGED_VERSION = JSON.parse(fs.readFileSync(path.join(PAGED_ROOT, 'package.json'), 'utf8')).version;
export const PLAYWRIGHT_VERSION = JSON.parse(fs.readFileSync(path.join(findPackageRoot('playwright'), 'package.json'), 'utf8')).version;
export const PDFLIB_VERSION = JSON.parse(fs.readFileSync(path.join(findPackageRoot('pdf-lib'), 'package.json'), 'utf8')).version;

const BUNDLE_MIMES = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
  otf: 'font/otf',
};

const normFontKey = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const escRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Canonicalize Chromium's process-counter AXNodeId strings (`node\d{8}`, always 12 ASCII bytes in
// uncompressed StructElem /ID and Table /Headers objects) in order of first appearance so identical
// inputs + engine versions yield byte-identical PDF outputs without shifting xref offsets.
function canonicalizeStructNodeIds(buf) {
  const s = buf.toString('latin1');
  const map = new Map();
  const out = s.replace(/node\d{8}/g, (tok) => {
    let norm = map.get(tok);
    if (!norm) {
      norm = `node${String(map.size + 1).padStart(8, '0')}`;
      map.set(tok, norm);
    }
    return norm;
  });
  return map.size ? Buffer.from(out, 'latin1') : buf;
}

async function loadRemediationDirectives(storage, jobId) {
  const p = join(ORCH.remediation, `${jobId}.remediation.json`);
  if (!(await storage.exists(p))) return {};
  const doc = await storage.readJson(p);
  return doc?.render_directives ?? {};
}

export function injectRenderRuntime(rawHtml, {
  edition, trimMm, bleedMm, cropMarks, breakIds = [], breakTexts = [], suppressBlank = false,
}) {
  let html = rawHtml.replace(/<html\b([^>]*)>/, `<html$1 data-edition="${edition}">`);
  if (edition === 'ink-saving') {
    html = html.replace('href="editions/full-colour.css"', 'href="editions/ink-saving.css"');
  }
  if (suppressBlank) {
    const stray = /\s*(?:<!--[^>]*-->\s*)?<div class="running-book-title"[^>]*>[\s\S]*?<\/div>(?=[\s\S]*<section class="page cover")/.exec(html);
    if (stray) {
      html = html.replace(stray[0], '').replace('<div class="cover-inner">', `<div class="cover-inner">${stray[0].replace(/<!--[^>]*-->/g, '')}`);
    }
  }
  for (const id of breakIds) {
    html = html.replace(new RegExp(`(<h[1-4]\\b[^>]*id="${escRegex(id)}")`), '$1 style="break-before: page"');
  }
  for (const txt of breakTexts) {
    const escapedHtmlTxt = txt.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    html = html.replace(new RegExp(`(<h[1-4]\\b)([^>]*>\\s*${escRegex(escapedHtmlTxt)}\\s*</h[1-4]>)`), '$1 style="break-before: page"$2');
  }

  // Engine note E-01: Paged.js 0.4.3 requires @page size alongside bleed/marks
  const marksStyle = `<style id="marks-layer">@page { size: ${trimMm.width}mm ${trimMm.height}mm; bleed: ${bleedMm}mm; marks: ${cropMarks ? 'crop cross' : 'none'}; }</style>`;
  const bootScript = `<script>window.PagedConfig={auto:true,before:async()=>{await Promise.all([...document.fonts].map(f=>f.load().catch(()=>null)));await document.fonts.ready;},after:()=>{window.__pagedDone=true;}};</script><script src="/__paged.polyfill.js"></script>`;
  return html.replace('</head>', `${marksStyle}\n${bootScript}\n</head>`);
}

// Executed inside Playwright page context after Paged.js pagination completes
const PAGINATION_PROBE_FN = () => {
  const pages = [...document.querySelectorAll('.pagedjs_page')];
  const orphans = [];
  const empty = [];
  const overflow = [];
  let leftPages = 0;
  let rightPages = 0;

  pages.forEach((pg, idx) => {
    if (pg.classList.contains('pagedjs_left_page')) leftPages++;
    if (pg.classList.contains('pagedjs_right_page')) rightPages++;
    const content = pg.querySelector('.pagedjs_page_content');
    if (!content) return;
    const hasVisibleContent = Boolean(content.innerText.trim() || content.querySelector('img,svg,table'));
    if (!hasVisibleContent) empty.push(idx + 1);

    const blocks = [...content.querySelectorAll('h1,h2,h3,h4,p,li,table,figure,aside')]
      .filter((el) => el.innerText.trim() || el.querySelector('img,svg'));
    const last = blocks[blocks.length - 1];
    if (last && /^H[1-4]$/.test(last.tagName) && idx < pages.length - 1) {
      orphans.push({ page: idx + 1, id: last.id || null, text: last.innerText.trim() });
    }

    const box = content.getBoundingClientRect();
    for (const el of content.querySelectorAll('p,li,td,th,table,figure,img,pre')) {
      const r = el.getBoundingClientRect();
      if (r.right > box.right + 2 || r.left < box.left - 2) {
        overflow.push({
          page: idx + 1,
          tag: el.tagName,
          excess_px: Math.round(Math.max(r.right - box.right, box.left - r.left)),
        });
        break;
      }
    }
  });

  // Verify TOC anchor targets exist in the paginated DOM
  const tocLinks = [...document.querySelectorAll('.toc a[href^="#"]')];
  let tocResolved = 0;
  for (const a of tocLinks) {
    const href = a.getAttribute('href') || '';
    const targetId = href.slice(1);
    if (targetId && document.getElementById(targetId)) tocResolved++;
  }

  return {
    pageCount: pages.length,
    orphans,
    empty,
    overflow,
    tocLinksTotal: tocLinks.length,
    tocLinksResolved: tocResolved,
    duplexPages: { left: leftPages, right: rightPages },
  };
};

/**
 * Render both print editions (full-colour and ink-saving) with 3-iteration self-probe fix loop,
 * TrimBox/BleedBox print geometry, deterministic metadata, and parity verification.
 */
export async function runRender({ storage, schemas, clock, jobId, themeRoots = [THEME_PACKS_DIR], logger = null }) {
  const compSentinel = await readSentinel(storage, jobId, 'compose');
  if (!compSentinel) throw new BusError('E701', `missing compose sentinel for ${jobId}`);
  const ver = await verifySentinel(storage, compSentinel);
  if (!ver.ok) {
    throw new BusError('E701', `composed bundle/sentinel checksum mismatch (${[...ver.missing, ...ver.mismatched.map((x) => x.name)].join(', ')})`);
  }

  const cmBytes = ver.bytes.get(`${jobId}.composed-manifest.json`);
  if (!cmBytes) throw new BusError('E701', 'missing composed-manifest.json in compose sentinel');
  const cm = JSON.parse(cmBytes.toString('utf8'));

  const bundleFiles = new Map();
  const hashEntries = [];
  for (const [k, b] of ver.bytes.entries()) {
    if (!k.startsWith(`${jobId}/`)) continue;
    const rel = k.slice(jobId.length + 1);
    bundleFiles.set(rel, b);
    hashEntries.push({ path: rel, sha256: sha256Hex(b) });
  }
  const actualComposedHash = treeHash(hashEntries);
  if (actualComposedHash !== cm.composed_hash) {
    throw new BusError('E701', `composed_hash mismatch: manifest=${cm.composed_hash} actual=${actualComposedHash}`);
  }

  const book = await storage.readJson(join(BUS.validated, `${jobId}.validated-book.json`));
  if (schemas) schemas.assert('validatedBook', book, 'validated-book.json');
  const theme = await resolveThemePack(storage, book.lineage.theme_pack_id, { roots: themeRoots, schemas });
  if (!theme) throw new BusError('E702', `Theme Pack ${book.lineage.theme_pack_id} missing at render time`);

  // E702: enforce embed:true font presence in bundle assets/fonts/ (never silently substitute)
  const combinedCss = [
    bundleFiles.get('paged.css')?.toString('utf8') ?? '',
    ...[...(bundleFiles.get('book.html')?.toString('utf8') ?? '').matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]),
  ].join('\n').replace(/:root\s*\{[^}]*\}/g, '');

  const roleVar = { display_font: '--font-display', body_font: '--font-body', mono_font: '--font-mono' };
  const fontAssets = [...bundleFiles.keys()].filter((p) => p.startsWith('assets/fonts/'));
  const missingFonts = Object.entries(theme.theme.typography)
    .filter(([role, spec]) =>
      spec?.embed === true &&
      combinedCss.includes(`var(${roleVar[role]})`) &&
      !fontAssets.some((f) => normFontKey(f.split('/').pop()).startsWith(normFontKey(spec.family)))
    )
    .map(([role, spec]) => `${spec.family} (${role})`);

  if (missingFonts.length > 0) {
    throw new BusError(
      'E702',
      `embed:true font file(s) missing from composed bundle: ${missingFonts.join(', ')} — refusing silent fallback`,
      { evidence: `bundle fonts: [${fontAssets.join(', ') || 'none'}]` }
    );
  }

  await deleteOwnArtifacts(storage, BUS.rendered, jobId);

  const rd = await loadRemediationDirectives(storage, jobId);
  const g = cm.geometry;
  const workDir = join(PACKAGE_DIR.AGENT_04, 'work', jobId);

  const browser = await chromium.launch();
  let chromiumVersion = null;
  const editions = {};
  const fixLoopAudit = [];
  const probes = {};
  const scratchPdfs = new Map();

  try {
    chromiumVersion = browser.version();

    for (const edition of ['full-colour', 'ink-saving']) {
      const breakIds = new Set();
      let suppressBlank = Boolean(rd.suppress_blank_pages);
      let probe = null;
      let rawPdfBytes = null;

      for (let iter = 1; iter <= 3; iter++) {
        const context = await browser.newContext(); // Fresh engine state per render (AGENT_04 §6)
        const page = await context.newPage();
        const runtimeHtml = injectRenderRuntime(bundleFiles.get('book.html').toString('utf8'), {
          edition,
          trimMm: g.trim_mm,
          bleedMm: g.bleed_mm,
          cropMarks: g.crop_marks,
          breakIds: [...breakIds],
          breakTexts: rd.force_break_before ?? [],
          suppressBlank,
        });

        await context.route('**/*', (route) => {
          const url = new URL(route.request().url());
          if (url.host !== 'bundle.local') return route.abort('blockedbyclient'); // Strictly zero network access
          const relPath = decodeURIComponent(url.pathname.slice(1));
          if (relPath === '__paged.polyfill.js') {
            return route.fulfill({ body: PAGED_POLYFILL, contentType: 'text/javascript; charset=utf-8' });
          }
          if (relPath === 'book.html') {
            return route.fulfill({ body: runtimeHtml, contentType: 'text/html; charset=utf-8' });
          }
          const buf = bundleFiles.get(relPath);
          if (!buf) return route.fulfill({ status: 404, body: '' });
          const ext = relPath.split('.').pop().toLowerCase();
          return route.fulfill({ body: buf, contentType: BUNDLE_MIMES[ext] ?? 'application/octet-stream' });
        });

        try {
          await page.goto('http://bundle.local/book.html');
          await page.waitForFunction(() => window.__pagedDone === true, null, { timeout: 180_000 });
        } catch (err) {
          await context.close();
          throw new BusError('E706', `Paged.js render failed or timed out (${edition}, iter ${iter}): ${err.message}`);
        }

        probe = await page.evaluate(PAGINATION_PROBE_FN);
        const fixableOrphans = probe.orphans.filter((o) => o.id && !breakIds.has(o.id));
        const fixableBlank = probe.empty.includes(1) && !suppressBlank;
        const fixesApplied = [
          ...fixableOrphans.map((o) => `break-before:${o.id}`),
          ...(fixableBlank ? ['suppress-leading-blank'] : []),
        ];

        fixLoopAudit.push({
          edition,
          iteration: iter,
          pages: probe.pageCount,
          orphans: probe.orphans.length,
          empty_pages: probe.empty,
          overflow_observed: probe.overflow.length,
          toc_links_resolved: `${probe.tocLinksResolved}/${probe.tocLinksTotal}`,
          fixes_applied: fixesApplied,
        });

        if (fixesApplied.length === 0 || iter === 3) {
          rawPdfBytes = Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true }));
          await context.close();
          break;
        }
        for (const o of fixableOrphans) breakIds.add(o.id);
        if (fixableBlank) suppressBlank = true;
        await context.close();
      }

      if (probe.orphans.length > 0) {
        throw new BusError('E703', `${probe.orphans.length} orphan heading(s) persist after 3 fix iterations (${edition})`);
      }

      probes[edition] = probe;

      // Post-process PDF boxes (TrimBox centred in MediaBox + BleedBox) and deterministic metadata
      const pdfDoc = await PDFDocument.load(rawPdfBytes, { updateMetadata: false });
      const trimW = mmToPt(g.trim_mm.width);
      const trimH = mmToPt(g.trim_mm.height);
      for (const pg of pdfDoc.getPages()) {
        const { width, height } = pg.getMediaBox();
        const insetX = Math.max(0, (width - trimW) / 2);
        const insetY = Math.max(0, (height - trimH) / 2);
        pg.setBleedBox(0, 0, width, height);
        pg.setTrimBox(insetX, insetY, width - 2 * insetX, height - 2 * insetY);
      }

      const meta = book.book_metadata;
      pdfDoc.setTitle(meta.title);
      pdfDoc.setAuthor(meta.author ?? meta.publisher ?? 'Book Factory');
      pdfDoc.setSubject(`${meta.title} — ${edition} edition`);
      pdfDoc.setKeywords([meta.sku, jobId, edition]);
      pdfDoc.setCreator(`Book Factory AGENT_04 (${RENDERER_ENGINE}@${RENDERER_VERSION})`);
      pdfDoc.setProducer(`Paged.js ${PAGED_VERSION} + Chromium ${chromiumVersion} + pdf-lib ${PDFLIB_VERSION}`);
      const frozenDate = new Date(book.validated_at);
      pdfDoc.setCreationDate(frozenDate);
      pdfDoc.setModificationDate(frozenDate);

      const finalPdfBytes = canonicalizeStructNodeIds(Buffer.from(await pdfDoc.save({ useObjectStreams: false })));
      const pdfFileName = `${jobId}.${edition}.pdf`;
      // Stage in AGENT_04 scratch work/{jobId}/ first (AGENT_04 §2.3)
      await storage.writeAtomic(join(workDir, pdfFileName), finalPdfBytes);
      scratchPdfs.set(edition, { name: pdfFileName, bytes: finalPdfBytes, pageCount: pdfDoc.getPageCount(), breakIds: [...breakIds] });
    }
  } finally {
    await browser.close();
  }

  // Edition page-count parity gate BEFORE promoting PDFs to 05_STAGE_RENDERED (AGENT_04 §3.6 / E704)
  const fcScratch = scratchPdfs.get('full-colour');
  const inkScratch = scratchPdfs.get('ink-saving');
  if (fcScratch.pageCount !== inkScratch.pageCount) {
    const err = new BusError(
      'E704',
      `edition page-count mismatch: full-colour=${fcScratch.pageCount} vs ink-saving=${inkScratch.pageCount}`
    );
    err.routeUpstream = true;
    err.recomposeRequired = true;
    throw err;
  }

  // Promote verified PDFs to 05_STAGE_RENDERED via .partial -> rename
  for (const edition of ['full-colour', 'ink-saving']) {
    const item = scratchPdfs.get(edition);
    await storage.writeAtomic(join(BUS.rendered, item.name), item.bytes);
    editions[edition] = {
      file: item.name,
      sha256: sha256Hex(item.bytes),
      bytes: item.bytes.length,
      page_count: item.pageCount,
      fix_iterations: fixLoopAudit.filter((a) => a.edition === edition).length,
      forced_breaks: item.breakIds,
    };
  }

  const fontInventory = fontAssets.map((f) => ({
    bundle_path: f,
    sha256: sha256Hex(bundleFiles.get(f)),
    embedded: true,
  }));

  const renderManifest = {
    render_manifest_version: '1.0.0',
    job_id: jobId,
    produced_by: 'AGENT_04',
    produced_at: clock.iso(),
    pdf_version: '1.7',
    engine: {
      name: RENDERER_ENGINE,
      version: RENDERER_VERSION,
      playwright: PLAYWRIGHT_VERSION,
      chromium: chromiumVersion,
      'paged.js': PAGED_VERSION,
      'pdf-lib': PDFLIB_VERSION,
    },
    composed_hash: cm.composed_hash,
    editions,
    font_inventory: fontInventory,
    intentional_blank_pages: [],
    geometry: g,
    self_probe: Object.fromEntries(Object.entries(probes).map(([ed, p]) => [ed, {
      orphans: p.orphans.length,
      empty_pages: p.empty,
      overflow_observed: p.overflow,
      toc_links_resolved: p.tocLinksResolved,
      toc_links_total: p.tocLinksTotal,
      duplex_pages: p.duplexPages,
    }])),
    fix_loop_audit: fixLoopAudit,
    render_directives: rd,
  };

  const rmName = `${jobId}.render-manifest.json`;
  await storage.writeAtomic(join(workDir, rmName), JSON.stringify(renderManifest, null, 2) + '\n');
  await storage.writeAtomic(join(BUS.rendered, rmName), JSON.stringify(renderManifest, null, 2) + '\n');

  const stageArtifacts = [editions['full-colour'].file, editions['ink-saving'].file, rmName];
  const sentinel = await writeSentinel(storage, {
    jobId,
    stage: 'render',
    artifacts: stageArtifacts,
    producer: 'AGENT_04',
    writtenAt: clock.iso(),
    extra: {
      engine: `${RENDERER_ENGINE}@${RENDERER_VERSION}`,
      page_counts: {
        'full-colour': editions['full-colour'].page_count,
        'ink-saving': editions['ink-saving'].page_count,
      },
    },
  });

  const note = `[${RENDERER_ENGINE}@${RENDERER_VERSION}] rendered ${editions['full-colour'].page_count} pp x 2 editions (Paged.js ${PAGED_VERSION}, Chromium ${chromiumVersion}); fix iterations ${fixLoopAudit.length}; fonts ${fontInventory.length}`;
  await logger?.info('render_complete', { job_id: jobId, detail: note });

  return {
    renderManifest,
    sentinel: sentinel.doc,
    editions,
    registeredNames: [...stageArtifacts, `${jobId}.render.complete.json`],
    note,
  };
}

export async function quarantineRenderFailure({ storage, clock, jobId, code, detail, evidence = null, routeUpstream = false }) {
  if (severityOf(code) === 'RETRYABLE' && !routeUpstream) return null;
  const qDir = join(PACKAGE_DIR.AGENT_04, 'quarantine', jobId);
  // Preserve composed-manifest copy in quarantine when available (AGENT_04 §4.2)
  const cmPath = join(BUS.composed, `${jobId}.composed-manifest.json`);
  if (await storage.exists(cmPath)) {
    await storage.writeAtomic(join(qDir, `${jobId}.composed-manifest.json`), await storage.readBytes(cmPath)).catch(() => {});
  }
  const report = {
    job_id: jobId,
    agent: 'AGENT_04',
    code,
    severity: severityOf(code),
    detail,
    evidence,
    ...(routeUpstream ? { route_upstream: true, recompose_required: true } : {}),
    timestamp: clock.iso(),
  };
  await storage.writeAtomic(join(qDir, 'quarantine-report.json'), JSON.stringify(report, null, 2) + '\n');
  return report;
}
