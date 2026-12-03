// @book-factory/tray3-qa — AGENT_06 QA, Validation & Print Compliance Engineer.
export { POLICY, QAC, QA_AGENT, QA_VERSION } from './config.mjs';
export { analyzePdf, loadPdf, resolveDestPage, PDFJS_VERSION } from './pdf/analyze.mjs';
export { fontInventory, normFamily } from './pdf/fonts.mjs';
export { buildExpectations, contentBox, pageRoles, norm } from './expectations.mjs';
export { Rasterizer, chromaStats, inkInPdfRect } from './render/rasterizer.mjs';
export { stressProfile, visualSample, colorSample, evenlySpaced } from './profiles.mjs';
export { BaselineStore, BASELINE_ROOT } from './baselines.mjs';
export { runBattery, EDITION_ORDER } from './battery.mjs';
export { buildReport, deriveGate, mergeFindings } from './report.mjs';
export { runQaGate, loadQaInputs, quarantineQa, QA_PATHS, NotReadyError } from './runner.mjs';
export { runQaJob } from './worker.mjs';
export { auditPdf, AUDIT_THEME_DEFAULT } from './audit.mjs';
