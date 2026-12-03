// The preflight battery: both editions, every check, every time (re-QA = full re-measurement).
import { BusError } from '@book-factory/bus-protocol';
import { POLICY } from './config.mjs';
import { analyzePdf, buildLines } from './pdf/analyze.mjs';
import { fontInventory } from './pdf/fonts.mjs';
import { pageRoles, norm } from './expectations.mjs';
import { Rasterizer } from './render/rasterizer.mjs';
import { stressProfile, visualSample, colorSample, spotCheckChapters } from './profiles.mjs';
import { checkPagination, checkFonts, checkImages, checkMetadata, checkBleedCrop } from './checks/structural.mjs';
import { checkOverflow, checkOrphans, checkBlankPages, bodyItems } from './checks/layout.mjs';
import { checkHyperlinks, checkToc, locateHeadings } from './checks/navigation.mjs';
import { checkColorMode, checkVisualDiff } from './checks/visual.mjs';
import { median } from './checks/common.mjs';

export const EDITION_ORDER = ['full-colour', 'ink-saving'];

function bodyMedianFontSize(model, ctx) {
  const sizes = [];
  for (const p of model.pages) {
    if (p.index === ctx.roles.cover || ctx.roles.tocPages.has(p.index)) continue;
    for (const it of bodyItems(p, ctx).body) for (let i = 0; i < Math.min(it.str.length, 40); i++) sizes.push(Math.round(it.fontSize * 10) / 10);
  }
  return median(sizes);
}

function chapterStarts(ctx, ed) {
  const loc = locateHeadings(ctx, ed);
  const out = [];
  let from = 0;
  for (const e of ctx.expect.tocEntries.filter((x) => x.level === 1)) {
    const hits = (loc.get(norm(e.title)) ?? []).filter((h) => h.page >= from).sort((a, b) => a.page - b.page);
    if (hits[0]) { out.push({ title: e.title, page: hits[0].page, lineIndex: hits[0].lineIndex }); from = hits[0].page; }
  }
  return out;
}

/**
 * @param {object} o
 * @param {string} o.jobId
 * @param {{[edition:string]:{bytes:Buffer,fileName:string}}} o.editions
 * @param {object} o.expect           buildExpectations(...)
 * @param {object} [o.declaredPageCounts]
 * @param {object} [o.baselines]      BaselineStore
 * @param {object} [o.baselineKey]    {themeId, themeVersion, datasetHash, themeFolder}
 */
export async function runBattery({ jobId, editions, expect, declaredPageCounts = null, baselines = null, baselineKey = null, policy = POLICY, log = null, rasterizer = null }) {
  const timings = {};
  const t = (k, t0) => { timings[k] = (timings[k] ?? 0) + (Date.now() - t0); };
  const models = {};
  for (const ed of EDITION_ORDER) {
    const t0 = Date.now();
    try { models[ed] = await analyzePdf(editions[ed].bytes); }
    catch (err) { throw new BusError('E902', `${editions[ed].fileName} unparseable: ${err.message}`, { cause: err, evidence: editions[ed].fileName }); }
    t(`analyze:${ed}`, t0);
  }
  const base = { models, expect, policy, cache: new Map(), declaredPageCounts, baselines, bodyMedian: {}, snapshots: {}, diffOut: new Map(), diffIndex: [], spotChecks: {}, visualPages: {}, colorPages: {}, fontInventories: {} };
  const profile = stressProfile(models['full-colour'].numPages, policy.stressProfiles);
  const ctxByEd = {};
  for (const ed of EDITION_ORDER) {
    const ctx = Object.create(base);
    ctx.roles = pageRoles(models[ed], expect);
    base.bodyMedian[ed] = bodyMedianFontSize(models[ed], ctx);
    base.snapshots[ed] = new Map();
    base.fontInventories[ed] = fontInventory(models[ed].lib);
    const starts = chapterStarts(ctx, ed);
    const spot = profile === 'long_book' ? spotCheckChapters(starts, `${jobId}:${ed}`) : [];
    base.spotChecks[ed] = spot.map((c) => ({ ...c, ok: c.lineIndex === 0 }));
    const keyPages = [ctx.roles.cover, [...ctx.roles.tocPages][0], starts[0]?.page].filter(Boolean);
    base.visualPages[ed] = visualSample(profile, models[ed].numPages, { keyPages, spot });
    base.colorPages[ed] = colorSample(models[ed].numPages, policy.colorSampleMin);
    ctxByEd[ed] = ctx;
  }
  const ownRaster = !rasterizer;
  const r = rasterizer ?? await Rasterizer.launch();
  const docIds = {};
  base.raster = { r, docFor: async (ed) => (docIds[ed] ??= (await r.open(editions[ed].bytes)).id) };
  base.baseline = baselines && baselineKey ? await baselines.lookup(baselineKey) : null;

  const results = {};
  const findings = [];
  const extras = {};
  try {
    for (const ed of EDITION_ORDER) {
      const ctx = ctxByEd[ed];
      const run = async (name, fn) => { const t0 = Date.now(); const out = await fn(ctx, ed); t(`${name}`, t0); findings.push(...out.findings); if (out.extra) extras[`${name}:${ed}`] = out.extra; return out.result; };
      results[ed] = {
        fonts: await run('fonts', checkFonts),
        images: await run('images', checkImages),
        overflow: await run('overflow', checkOverflow),
        orphan_headings: await run('orphan_headings', checkOrphans),
        blank_pages: await run('blank_pages', checkBlankPages),
        pagination: await run('pagination', checkPagination),
        hyperlinks: await run('hyperlinks', checkHyperlinks),
        metadata: await run('metadata', checkMetadata),
        color_mode: await run('color_mode', checkColorMode),
        bleed_crop: await run('bleed_crop', checkBleedCrop),
        visual_diff: await run('visual_diff', checkVisualDiff),
        toc_accuracy: await run('toc_accuracy', checkToc),
      };
    }
  } finally {
    for (const id of Object.values(docIds)) await r.closeDoc(id).catch(() => {});
    if (ownRaster) await r.close();
  }
  return {
    stressProfile: profile,
    results,
    findings,
    models,
    extras,
    timings,
    roles: Object.fromEntries(EDITION_ORDER.map((ed) => [ed, { cover: ctxByEd[ed].roles.cover, tocPages: [...ctxByEd[ed].roles.tocPages] }])),
    sampled: { visual: base.visualPages, color: base.colorPages, spotChecks: base.spotChecks },
    bodyMedian: base.bodyMedian,
    diffOut: base.diffOut,
    diffIndex: base.diffIndex,
    snapshots: base.snapshots,
    baseline: base.baseline,
    rasterVersions: r.versions,
  };
}

export { buildLines };
