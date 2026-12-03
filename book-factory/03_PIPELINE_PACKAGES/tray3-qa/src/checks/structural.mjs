// QAC-001 pagination, QAC-002 fonts, QAC-003 image DPI, QAC-008 metadata, QAC-011 bleed/crop/trim.
import { ptToMm } from '@book-factory/bus-protocol';
import { QAC, POLICY } from '../config.mjs';
import { fontInventory } from '../pdf/fonts.mjs';
import { norm } from '../expectations.mjs';
import { PASS, FAIL, WARN, finding, statusOf, otherEdition, r1, r2, pageList } from './common.mjs';

export function checkPagination(ctx, ed) {
  const m = ctx.models[ed];
  const other = ctx.models[otherEdition(ed)];
  const actual = m.numPages;
  const declared = ctx.declaredPageCounts?.[ed] ?? null;
  const expected = Number.isInteger(ctx.expect.estimatedPages?.[ed]) ? ctx.expect.estimatedPages[ed] : null;
  const f = [];
  if (declared !== null && declared !== actual) {
    f.push(finding(QAC.PAGE_COUNT, ed, 'blocker', `PDF has ${actual} pages but the render manifest/sentinel declares ${declared}`,
      { evidence: `actual=${actual} declared=${declared}`, reroute: 'AGENT_04', hint: 'Re-render; render manifest page_count must equal the delivered PDF.' }));
  }
  if (other && other.numPages !== actual && ed === 'full-colour') {
    f.push(finding(QAC.PAGE_COUNT, null, 'blocker', `Edition page counts differ: full-colour=${actual}, ink-saving=${other.numPages}`,
      { evidence: `full-colour=${actual} ink-saving=${other.numPages}`, reroute: 'AGENT_03', hint: 'Layout-affecting rules leaked into an edition stylesheet (E704); editions may differ in colour only.' }));
  }
  const { min, max } = ctx.policy.pageBounds;
  if (actual < min || actual > max) {
    f.push(finding(QAC.PAGE_COUNT, ed, 'blocker', `Page count ${actual} outside policy bounds [${min}, ${max}]`, { evidence: `pages=${actual}` }));
  }
  for (const sc of ctx.spotChecks?.[ed] ?? []) {
    if (!sc.ok) f.push(finding(QAC.PAGE_COUNT, ed, 'blocker', `Pagination spot check: chapter "${sc.title}" does not open a new page (found mid-page on p.${sc.page})`,
      { evidence: `page=${sc.page} line_index=${sc.lineIndex}`, reroute: 'AGENT_04', hint: 'Honour break-before: page on .chapter; re-run Paged.js pagination.' }));
  }
  if (expected !== null && expected > 0 && (actual < expected * ctx.policy.estimateWarnRatio.low || actual > expected * ctx.policy.estimateWarnRatio.high)) {
    f.push(finding(QAC.PAGE_COUNT, ed, 'warning', `Page count ${actual} deviates strongly from composed estimate ${expected}`, { evidence: `delta=${actual - expected}` }));
  }
  return { result: { status: statusOf(f), actual_page_count: actual, expected_page_count: expected, delta: expected === null ? 0 : actual - expected }, findings: f };
}

export function checkFonts(ctx, ed) {
  const m = ctx.models[ed];
  const inv = ctx.fontInventories?.[ed] ?? fontInventory(m.lib);
  const expected = ctx.expect.fontsExpected;
  const embedded = inv.filter((x) => x.embedded);
  const notEmbedded = inv.filter((x) => !x.embedded);
  const matched = expected.filter((e) => embedded.some((x) => x.family.startsWith(e.norm)));
  const missingFamilies = expected.filter((e) => !matched.includes(e));
  const substitutes = embedded.filter((x) => !expected.some((e) => x.family.startsWith(e.norm))).map((x) => x.baseFont);
  const missing = [...missingFamilies.map((e) => e.family), ...notEmbedded.map((x) => `${x.baseFont} (not embedded)`)];
  const f = [];
  if (missingFamilies.length) {
    const inBundle = missingFamilies.filter((e) => ctx.expect.bundleFontFamilies.has(e.norm));
    const inTheme = missingFamilies.filter((e) => ctx.expect.themeFontFamilies.has(e.norm));
    const reroute = inBundle.length === missingFamilies.length ? 'AGENT_04' : inTheme.length === missingFamilies.length ? 'AGENT_03' : null;
    const hint = reroute === 'AGENT_04' ? 'Font files are in the composed bundle but were not embedded; fix @font-face loading and wait for document.fonts.ready.'
      : reroute === 'AGENT_03' ? 'Theme Pack supplies the font files; copy them into the bundle assets/ and declare bundle-local @font-face.'
        : 'Theme Pack does not supply these embed:true font files (drive_file_id null). Theme author must upload licensed font files.';
    f.push(finding(QAC.FONTS, ed, 'blocker', `${missingFamilies.length} embed:true theme font famil${missingFamilies.length > 1 ? 'ies' : 'y'} not embedded: ${missingFamilies.map((e) => `${e.family} (${e.role})`).join(', ')}`,
      { evidence: `embedded=[${embedded.map((x) => x.baseFont).join(', ')}]${substitutes.length ? ` substitutes=[${substitutes.join(', ')}]` : ''}`, reroute, hint }));
  }
  if (notEmbedded.length) {
    f.push(finding(QAC.FONTS, ed, 'blocker', `${notEmbedded.length} font(s) referenced without an embedded font program: ${notEmbedded.map((x) => x.baseFont).join(', ')}`,
      { evidence: notEmbedded.map((x) => `${x.baseFont} [${x.subtype}] pages ${pageList(x.pages, 6)}`).join('; '), reroute: 'AGENT_04', hint: 'Embed every font program (subset acceptable); never rely on viewer-substituted standard fonts.' }));
  }
  return {
    result: { status: statusOf(f), embedded_count: matched.length, expected_count: expected.length, missing, subset_only: embedded.length > 0 && embedded.every((x) => x.subset) },
    findings: f,
  };
}

export function checkImages(ctx, ed, { threshold = POLICY.imageDpiPrint } = {}) {
  const m = ctx.models[ed];
  const minPx = ctx.policy.minEvaluatedImagePx;
  const placements = m.pages.flatMap((p) => p.images.map((im) => ({ ...im, page: p.index })));
  const evaluated = placements.filter((im) => im.pxW >= minPx && im.pxH >= minPx && Number.isFinite(im.dpi));
  const seen = new Set();
  const violations = [];
  for (const im of evaluated) {
    if (im.dpi >= threshold) continue;
    const key = `${im.page}:${im.objId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    violations.push({ page: im.page, detail: `${im.pxW}x${im.pxH}px image drawn at ${r1(ptToMm(im.drawnWpt))}x${r1(ptToMm(im.drawnHpt))} mm = ${r1(im.dpi)} DPI (< ${threshold})` });
  }
  const f = [];
  if (violations.length) {
    const worst = evaluated.reduce((a, b) => (b.dpi < a.dpi ? b : a));
    const maxWmm = r1((worst.pxW / threshold) * 25.4);
    f.push(finding(QAC.IMAGE_DPI, ed, 'blocker', `${violations.length} raster placement(s) below ${threshold} DPI at print size (min ${r1(worst.dpi)} DPI)`,
      { evidence: violations.slice(0, 6).map((v) => `p.${v.page}: ${v.detail}`).join('; '), reroute: 'AGENT_03', hint: `Constrain figure print width (worst asset: <= ${maxWmm} mm at ${threshold} DPI) or supply a higher-resolution asset.` }));
  }
  return {
    result: { status: statusOf(f), total_images: evaluated.length, threshold_dpi: 300, min_dpi_observed: evaluated.length ? r1(Math.min(...evaluated.map((im) => im.dpi))) : null, violations },
    findings: f,
    screen: { threshold, evaluated: evaluated.length },
  };
}

export function checkMetadata(ctx, ed) {
  const m = ctx.models[ed];
  const title = (m.info.title ?? '').trim();
  const author = (m.info.author ?? '').trim();
  const f = [];
  const missing = [!title && 'Title', !author && 'Author'].filter(Boolean);
  if (missing.length) {
    const upstreamHas = missing.every((k) => (k === 'Title' ? ctx.expect.bookTitle : ctx.expect.author));
    f.push(finding(QAC.METADATA, ed, 'blocker', `PDF Info dictionary missing ${missing.join(' + ')}`,
      { evidence: `Title=${JSON.stringify(m.info.title)} Author=${JSON.stringify(m.info.author)}`,
        reroute: upstreamHas ? 'AGENT_04' : 'AGENT_02',
        hint: upstreamHas ? 'Set PDF metadata Title/Author from validated-book book_metadata during render post-processing.' : 'book_metadata lacks author; supply author via sources or ingest hints and re-validate.' }));
  }
  if (title && ctx.expect.bookTitle && norm(title) !== norm(ctx.expect.bookTitle) && !norm(title).startsWith(norm(ctx.expect.bookTitle))) {
    f.push(finding(QAC.METADATA, ed, 'warning', `PDF Title "${title}" differs from book title "${ctx.expect.bookTitle}"`, { evidence: `pdf_title=${title}` }));
  }
  return { result: { status: statusOf(f), title_present: !!title, author_present: !!author, pdf_version: m.version, producer: m.info.producer ?? null }, findings: f };
}

function cropMarkStrokes(page) {
  const t = page.boxes.trim;
  const near = 20 * 72 / 25.4;
  return page.paths.filter((p) => {
    if (p.invisible || p.kind === 'fill' || p.kind === 'shading') return false;
    const [x0, y0, x1, y1] = p.raw;
    const outside = x1 <= t[0] + 0.5 || x0 >= t[2] - 0.5 || y1 <= t[1] + 0.5 || y0 >= t[3] - 0.5;
    const thin = Math.min(x1 - x0, y1 - y0) <= 2.5;
    const cx = (x0 + x1) / 2; const cy = (y0 + y1) / 2;
    const d = Math.min(...[[t[0], t[1]], [t[2], t[1]], [t[0], t[3]], [t[2], t[3]]].map(([x, y]) => Math.hypot(cx - x, cy - y)));
    return outside && thin && d <= near;
  });
}

export function checkBleedCrop(ctx, ed) {
  const m = ctx.models[ed];
  const g = ctx.expect.geometry;
  const tol = ctx.policy.trimTolerancePt;
  const f = [];
  const trimBad = []; let noTrim = 0; let minBleed = Infinity; let maxBleed = -Infinity; let marksPages = 0;
  for (const p of m.pages) {
    const t = p.boxes.trim;
    const w = t[2] - t[0]; const h = t[3] - t[1];
    if (Math.abs(w - g.trimPt.width) > tol || Math.abs(h - g.trimPt.height) > tol) trimBad.push({ page: p.index, w, h });
    if (!p.boxes.hasTrim) noTrim++;
    const ref = p.boxes.hasBleed ? p.boxes.bleed : p.boxes.media;
    const sides = [t[0] - ref[0], t[1] - ref[1], ref[2] - t[2], ref[3] - t[3]];
    minBleed = Math.min(minBleed, ...sides); maxBleed = Math.max(maxBleed, ...sides);
    if (cropMarkStrokes(p).length >= 4) marksPages++;
  }
  const measuredMm = Math.max(0, ptToMm(minBleed));
  const marks = marksPages > 0;
  const expectTrim = `${r1(g.trimMm.width)}x${r1(g.trimMm.height)} mm (${g.trimPreset})`;
  if (trimBad.length) {
    const sample = trimBad[0];
    const literal = /^\s*[0-9.]+mm\s+[0-9.]+mm\s*$/.test(ctx.expect.composedPageSize ?? '');
    const composedWrong = ctx.expect.composedPageSize !== null && (!literal || ctx.expect.composedPageSize.replace(/\s+/g, ' ') !== `${g.trimMm.width}mm ${g.trimMm.height}mm`);
    const mediaWithBleed = noTrim && Math.abs(sample.w - (g.trimPt.width + 2 * g.bleedPt)) <= tol && Math.abs(sample.h - (g.trimPt.height + 2 * g.bleedPt)) <= tol;
    f.push(finding(QAC.BLEED, ed, 'blocker',
      mediaWithBleed ? `Page boxes include ${g.bleedMm} mm bleed but no TrimBox is declared (effective trim ${r1(ptToMm(sample.w))}x${r1(ptToMm(sample.h))} mm, expected ${expectTrim})`
        : `Trim size ${r1(ptToMm(sample.w))}x${r1(ptToMm(sample.h))} mm on ${trimBad.length} page(s) ≠ expected ${expectTrim}`,
      { evidence: `pages ${pageList(trimBad.map((x) => x.page))}; composed @page size: ${ctx.expect.composedPageSize ?? 'n/a'}`,
        reroute: composedWrong && !mediaWithBleed ? 'AGENT_03' : 'AGENT_04',
        hint: composedWrong && !mediaWithBleed ? 'Paged.js cannot resolve var() in @page; write literal trim dimensions into the composed paged.css @page size.'
          : 'Declare TrimBox = trim and BleedBox = trim + bleed on every page during PDF post-processing.' }));
  }
  if (g.bleedMm > 0 && Math.abs(measuredMm - g.bleedMm) * 72 / 25.4 > ctx.policy.bleedTolerancePt) {
    f.push(finding(QAC.BLEED, ed, 'blocker', `Bleed ${r2(measuredMm)} mm ≠ theme bleed_mm ${g.bleedMm} mm${noTrim ? ' (no TrimBox/BleedBox declared)' : ''}`,
      { evidence: `min side bleed ${r2(ptToMm(minBleed))} mm, max ${r2(ptToMm(maxBleed))} mm; pages without TrimBox: ${noTrim}`, reroute: 'AGENT_04', hint: 'Extend page boxes by theme bleed_mm (Paged.js @page bleed) and declare TrimBox/BleedBox.' }));
  }
  if (g.cropMarks !== marks) {
    f.push(finding(QAC.BLEED, ed, 'blocker', g.cropMarks ? 'Crop marks required by theme.print.crop_marks but none detected outside the trim box' : `Crop marks present on ${marksPages} page(s) but theme.print.crop_marks = false`,
      { evidence: `pages_with_marks=${marksPages}`, reroute: 'AGENT_04', hint: g.cropMarks ? 'Render crop marks via @page marks: crop (outside trim).' : 'Remove marks layer CSS (marks: none).' }));
  }
  return { result: { status: statusOf(f), bleed_mm: r2(measuredMm), crop_marks: marks }, findings: f };
}

export { PASS, FAIL, WARN };
