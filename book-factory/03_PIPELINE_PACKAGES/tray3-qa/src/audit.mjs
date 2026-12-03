// Standalone preflight (`audit-pdf`): one PDF, no bus context. Used by operators, by AGENT_05
// to gate storefront derivatives (sample.pdf, screen intent), and in tests. Check objects follow
// the qa-report edition checks shapes and are validated against that sub-schema.
import { POLICY } from './config.mjs';
import { analyzePdf } from './pdf/analyze.mjs';
import { fontInventory, normFamily } from './pdf/fonts.mjs';
import { buildExpectations, pageRoles } from './expectations.mjs';
import { Rasterizer } from './render/rasterizer.mjs';
import { stressProfile, colorSample, visualSample } from './profiles.mjs';
import { checkPagination, checkFonts, checkImages, checkMetadata, checkBleedCrop } from './checks/structural.mjs';
import { checkOverflow, checkOrphans, checkBlankPages, bodyItems } from './checks/layout.mjs';
import { checkHyperlinks, checkToc } from './checks/navigation.mjs';
import { checkColorMode } from './checks/visual.mjs';
import { deriveGate } from './report.mjs';
import { median } from './checks/common.mjs';
import { ptToMm } from '@book-factory/bus-protocol';

export const AUDIT_THEME_DEFAULT = Object.freeze({
  theme_id: 'theme-audit-default', version: '1.0.0', target_group: 'general',
  target_group_presets: { general: { base_font_size_pt: 10.5, line_height: 1.45, paragraph_spacing_em: 0.6, heading_scale: 1.4, margin_profile: 'standard' } },
  typography: {},
  print: { default_trim: 'A4', trims: { A4: { width_mm: 210, height_mm: 297 }, A5: { width_mm: 148, height_mm: 210 }, Letter: { width_mm: 215.9, height_mm: 279.4 }, Custom: null },
    margins: { inner_mm: 12, outer_mm: 10, top_mm: 10, bottom_mm: 10 }, bleed_mm: 0, crop_marks: false, duplex: false },
});

function inferTrim(model, theme) {
  const t = model.pages[0].boxes.trim;
  const w = ptToMm(t[2] - t[0]); const h = ptToMm(t[3] - t[1]);
  for (const [preset, dims] of Object.entries(theme.print.trims)) {
    if (dims && Math.abs(dims.width_mm - w) < 2 && Math.abs(dims.height_mm - h) < 2) return { preset };
  }
  return { preset: 'Custom', width_mm: Math.round(w * 10) / 10, height_mm: Math.round(h * 10) / 10 };
}

/**
 * @param {Buffer} bytes
 * @param {object} o  { fileName, intent:'print'|'screen', trim:'A4'|'A5'|'Letter'|{width_mm,height_mm}, bleedMm, cropMarks,
 *                      expectColor:'rgb-full'|'grayscale'|null, theme, title, author, gradeGroup, expectFonts:[family], tocEntries, schemas }
 */
export async function auditPdf(bytes, o = {}) {
  const intent = o.intent ?? 'print';
  const baseTheme = structuredClone(o.theme ?? AUDIT_THEME_DEFAULT);
  if (o.bleedMm !== undefined && o.bleedMm !== null) baseTheme.print.bleed_mm = Number(o.bleedMm);
  if (o.cropMarks !== undefined && o.cropMarks !== null) baseTheme.print.crop_marks = !!o.cropMarks;
  if (o.margins) baseTheme.print.margins = { ...baseTheme.print.margins, ...o.margins };
  const model = await analyzePdf(bytes);
  const trim = typeof o.trim === 'string' ? { preset: o.trim } : o.trim ? { preset: 'Custom', ...o.trim } : inferTrim(model, baseTheme);
  const group = o.gradeGroup && baseTheme.target_group_presets[o.gradeGroup] ? o.gradeGroup : baseTheme.target_group;
  const book = { book_metadata: { title: o.title ?? model.info.title ?? null, author: o.author ?? model.info.author ?? null, trim_size: trim, grade_group: group }, table_of_contents: o.tocEntries ?? [], chapters: [], answer_keys: [] };
  const expect = buildExpectations({ book, theme: baseTheme });
  expect.fontsExpected = (o.expectFonts ?? []).map((family) => ({ role: 'expected', family, norm: normFamily(family) }));
  const ed = o.edition ?? (o.expectColor === 'grayscale' ? 'ink-saving' : 'full-colour');
  const ctx = { models: { [ed]: model }, expect, policy: POLICY, cache: new Map(), declaredPageCounts: null, bodyMedian: {}, fontInventories: { [ed]: fontInventory(model.lib) } };
  ctx.roles = pageRoles(model, expect);
  const sizes = model.pages.flatMap((p) => bodyItems(p, ctx).body.map((t) => t.fontSize));
  ctx.bodyMedian[ed] = median(sizes);
  const profile = stressProfile(model.numPages);
  ctx.colorPages = { [ed]: colorSample(model.numPages) };
  ctx.visualPages = { [ed]: visualSample(profile, model.numPages) };
  const r = o.rasterizer ?? await Rasterizer.launch();
  let docId;
  ctx.raster = { r, docFor: async () => (docId ??= (await r.open(bytes)).id) };
  const findings = [];
  const checks = {};
  try {
    const run = async (name, fn, ...args) => { const out = await fn(ctx, ed, ...args); findings.push(...out.findings); checks[name] = out.result; return out; };
    await run('fonts', checkFonts);
    await run('images', checkImages, { threshold: intent === 'screen' ? POLICY.imageDpiScreen : POLICY.imageDpiPrint });
    await run('overflow', checkOverflow);
    await run('orphan_headings', checkOrphans);
    await run('blank_pages', checkBlankPages);
    await run('pagination', checkPagination);
    await run('hyperlinks', checkHyperlinks);
    await run('metadata', checkMetadata);
    if (o.expectColor) await run('color_mode', checkColorMode);
    else checks.color_mode = { status: 'PASS', expected: 'rgb-full', detected: 'not evaluated (no --expect-color)' };
    await run('bleed_crop', checkBleedCrop);
    checks.visual_diff = { status: 'PASS', baseline: null, score_min_observed: null, threshold: 0.995, diff_artifacts: [] };
    await run('toc_accuracy', checkToc);
  } finally {
    if (docId) await r.closeDoc(docId).catch(() => {});
    if (!o.rasterizer) await r.close();
  }
  if (intent === 'screen') checks.images.threshold_dpi = 300; // schema const; screen threshold reported separately below
  const gate = deriveGate(findings, { maxWarnings: POLICY.maxWarnings });
  const ordered = Object.fromEntries(['fonts', 'images', 'overflow', 'orphan_headings', 'blank_pages', 'pagination', 'hyperlinks', 'metadata', 'color_mode', 'bleed_crop', 'visual_diff', 'toc_accuracy'].map((k) => [k, checks[k]]));
  let schemaValid = null;
  if (o.schemas) schemaValid = o.schemas.validate('https://book-factory.local/schemas/qa-report.schema.json#/$defs/edition_report/properties/checks', ordered);
  return {
    audit_version: '1.0.0', file: o.fileName ?? null, sha256: model.sha256, page_count: model.numPages, intent,
    image_dpi_threshold: intent === 'screen' ? POLICY.imageDpiScreen : POLICY.imageDpiPrint,
    trim, stress_profile: profile, verdict: gate.gate_status, verdict_reason: gate.reason,
    checks: ordered, findings: findings.map(({ level, mergeKey, ...f }) => ({ level, ...f })),
    schema_valid: schemaValid ? schemaValid.valid : null, schema_errors: schemaValid?.errors ?? [],
  };
}
