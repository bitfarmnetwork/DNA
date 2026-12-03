// AGENT_06 policy. Values marked [directive] are fixed by AGENT_06_DIRECTIVE.md /
// qa-report.schema.json and must not be tuned without a governance amendment.
export const QA_AGENT = 'AGENT_06';
export const QA_VERSION = '1.0.0';

export const POLICY = Object.freeze({
  imageDpiPrint: 300,                 // [directive] QAC-003, schema const threshold_dpi
  imageDpiScreen: 150,                // screen-intent artifacts (storefront sample.pdf) — Master Prompt tier
  visualThreshold: 0.995,             // [directive] QAC-009, schema const
  visualDpi: 150,                     // [directive] §3.3 render sampled pages at 150 DPI
  colorSampleMin: 20,                 // [directive] §3.2 sample >= 20 pages (or all)
  colorDpi: 72,
  chromaTolerance: 2,                 // [directive] §3.2 channel variance <= 2/255
  fullColourMinChroma: 12,            // full-colour must visibly retain RGB somewhere
  maxWarnings: 3,                     // [directive] §3.5 PASS requires warnings <= 3
  stressProfiles: { shortBelow: 16, longAbove: 300 }, // [directive] §3.4
  sampleEvery: { standard: 5, long_book: 10 },        // [directive] §3.4
  longBookSpotChapters: 10,           // [directive] §3.4 first/last/10 random chapters
  trimTolerancePt: 1.0,               // ~0.35 mm: absorbs Chromium's 96-dpi page-size rounding (0.32 pt observed)
  bleedTolerancePt: 1.0,
  overflowTolerancePt: 1.5,           // stroke half-widths and glyph side-bearings
  minEvaluatedImagePx: 8,             // ignore 1x1 spacer/solid-colour images for DPI evaluation
  pageBounds: { min: 4, max: 2000 },  // cover + title + copyright/TOC + >= 1 body page
  estimateWarnRatio: { low: 0.5, high: 2.0 },
  pendingSourceBlocks: false,         // AGENT_05 policy hook for PENDING_SOURCE answer keys (QAC-013, extension)
  pixelmatch: { threshold: 0.1, includeAA: false },
  headingSizeRatio: 1.15,
});

export const QAC = Object.freeze({
  PAGE_COUNT: 'QAC-001',
  FONTS: 'QAC-002',
  IMAGE_DPI: 'QAC-003',
  OVERFLOW: 'QAC-004',
  ORPHAN: 'QAC-005',
  BLANK: 'QAC-006',
  LINKS: 'QAC-007',
  METADATA: 'QAC-008',
  VISUAL: 'QAC-009',
  COLOR: 'QAC-010',
  BLEED: 'QAC-011',
  TOC: 'QAC-012',
  PENDING_SOURCE: 'QAC-013',
});
