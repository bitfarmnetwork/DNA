// AGENT_06 gate run over the IO bus.
//  1. Verify 05_STAGE_RENDERED sentinel sha256 for both PDFs + render manifest (E901 -> quarantine, FATAL_SYSTEM)
//  2. Load ground truth: compose + validate sentinels (verified), theme pack via validated-book lineage
//  3. Execute the full battery on both editions (never incremental)
//  4. Validate the report against qa-report.schema.json
//  5. Delete own {job_id}.* outputs, promote visual diffs + report via .partial -> rename, sentinel LAST
import {
  BUS, ARTIFACTS, PACKAGE_DIR, THEME_PACKS_DIR, BusError, readSentinel, verifySentinel, deleteOwnArtifacts,
  writeSentinel, resolveThemePack, join, basename, sha256Hex, severityOf,
} from '@book-factory/bus-protocol';
import { POLICY, QA_VERSION, QAC } from './config.mjs';
import { buildExpectations } from './expectations.mjs';
import { runBattery, EDITION_ORDER } from './battery.mjs';
import { buildReport } from './report.mjs';
import { BaselineStore } from './baselines.mjs';
import { finding } from './checks/common.mjs';
import { PDFJS_VERSION } from './pdf/analyze.mjs';

export const QA_PATHS = Object.freeze({
  work: (id) => `${PACKAGE_DIR.AGENT_06}/work/${id}`,
  log: (id) => `${PACKAGE_DIR.AGENT_06}/logs/${id}.log`,
  quarantine: (id) => `${PACKAGE_DIR.AGENT_06}/quarantine/${id}`,
});

export class NotReadyError extends Error { constructor(m) { super(m); this.name = 'NotReadyError'; } }

const pad = (n) => String(n).padStart(4, '0');

export async function quarantineQa(storage, jobId, { code, detail, evidence = null, inputs = [], clock }) {
  const dir = QA_PATHS.quarantine(jobId);
  const preserved = [];
  for (const p of inputs) {
    if (await storage.exists(p)) { await storage.copy(p, join(dir, basename(p))); preserved.push(basename(p)); }
  }
  const doc = { job_id: jobId, agent: 'AGENT_06', code, severity: severityOf(code), detail, evidence, preserved_inputs: preserved, timestamp: clock.iso() };
  await storage.writeAtomic(join(dir, 'quarantine-report.json'), JSON.stringify(doc, null, 2) + '\n');
  return doc;
}

function styleBlocks(html) {
  return [...String(html ?? '').matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
}

export async function loadQaInputs({ storage, jobId, themeRoots = [THEME_PACKS_DIR], schemas = null }) {
  const render = await readSentinel(storage, jobId, 'render');
  if (!render) throw new NotReadyError(`render sentinel absent for ${jobId}`);
  const rv = await verifySentinel(storage, render);
  if (!rv.ok) {
    throw new BusError('E901', `render stage integrity failure${rv.missing.length ? `; missing ${rv.missing.join(', ')}` : ''}${rv.mismatched.length ? `; sha256 mismatch ${rv.mismatched.map((x) => x.name).join(', ')}` : ''}`,
      { evidence: JSON.stringify({ missing: rv.missing, mismatched: rv.mismatched }) });
  }
  const pdfs = {};
  for (const ed of EDITION_ORDER) {
    const name = `${jobId}.${ed}.pdf`;
    if (!rv.bytes.has(name)) throw new BusError('E901', `render sentinel does not list ${name}`);
    pdfs[ed] = { fileName: name, bytes: rv.bytes.get(name), path: ARTIFACTS.pdf(jobId, ed) };
  }
  const rmName = `${jobId}.render-manifest.json`;
  const renderManifest = rv.bytes.has(rmName) ? JSON.parse(rv.bytes.get(rmName).toString('utf8')) : null;

  let composedManifest = null; let composedHtml = null; let composedCss = []; let bundleFiles = [];
  const compose = await readSentinel(storage, jobId, 'compose');
  if (compose) {
    const cv = await verifySentinel(storage, compose);
    if (!cv.ok) throw new BusError('E901', `composed bundle integrity failure (${[...cv.missing, ...cv.mismatched.map((x) => x.name)].join(', ')})`);
    const cm = cv.bytes.get(`${jobId}.composed-manifest.json`);
    composedManifest = cm ? JSON.parse(cm.toString('utf8')) : null;
    composedHtml = cv.bytes.get(`${jobId}/book.html`)?.toString('utf8') ?? null;
    composedCss = [cv.bytes.get(`${jobId}/paged.css`)?.toString('utf8') ?? '', ...styleBlocks(composedHtml)];
    bundleFiles = compose.artifacts ?? [];
  }
  const validate = await readSentinel(storage, jobId, 'validate');
  if (!validate) throw new BusError('E902', `cannot execute battery: validate sentinel absent (TOC ground truth unavailable)`);
  const vv = await verifySentinel(storage, validate);
  if (!vv.ok) throw new BusError('E901', `validated-book integrity failure`);
  const book = JSON.parse(vv.bytes.get(`${jobId}.validated-book.json`).toString('utf8'));
  if (schemas) schemas.assert('validatedBook', book, 'validated-book');
  const theme = await resolveThemePack(storage, book.lineage.theme_pack_id, { roots: themeRoots, schemas });
  if (!theme) throw new BusError('E902', `cannot execute battery: theme pack ${book.lineage.theme_pack_id} not resolvable in ${themeRoots.join(', ')}`);
  const declared = {};
  for (const ed of EDITION_ORDER) {
    const v = render.page_counts?.[ed] ?? renderManifest?.editions?.[ed]?.page_count;
    declared[ed] = Number.isInteger(v) ? v : null;
  }
  return { render, renderManifest, compose, composedManifest, composedHtml, composedCss, bundleFiles, book, theme, pdfs, declaredPageCounts: declared };
}

export async function runQaGate({ storage, jobId, clock, schemas, logger = null, themeRoots = [THEME_PACKS_DIR], policy = POLICY, rasterizer = null }) {
  const t0 = Date.now();
  await logger?.info('qa_start', { job_id: jobId, qa_version: QA_VERSION, pdfjs: PDFJS_VERSION });
  let inputs;
  try {
    inputs = await loadQaInputs({ storage, jobId, themeRoots, schemas });
  } catch (err) {
    if (err instanceof BusError) {
      const q = await quarantineQa(storage, jobId, { code: err.code, detail: err.detail, evidence: err.evidence, clock,
        inputs: [ARTIFACTS.pdf(jobId, 'full-colour'), ARTIFACTS.pdf(jobId, 'ink-saving'), ARTIFACTS.renderManifest(jobId), `${BUS.rendered}/${jobId}.render.complete.json`] });
      await logger?.error('qa_quarantine', { job_id: jobId, code: err.code, detail: err.detail, preserved: q.preserved_inputs });
    }
    throw err;
  }
  const { book, theme } = inputs;
  const expect = buildExpectations({
    book, theme: theme.theme, composedHtml: inputs.composedHtml, composedCss: inputs.composedCss,
    bundleFiles: inputs.bundleFiles, themeFiles: theme.files.map((f) => f.path), renderManifest: inputs.renderManifest, composedManifest: inputs.composedManifest,
  });
  const baselines = new BaselineStore({ storage });
  const baselineKey = { themeId: theme.themeId, themeVersion: theme.version, datasetHash: book.lineage.dataset_hash, themeFolder: theme.folder };
  let battery;
  try {
    battery = await runBattery({ jobId, editions: inputs.pdfs, expect, declaredPageCounts: inputs.declaredPageCounts, baselines, baselineKey, policy, rasterizer });
  } catch (err) {
    if (err instanceof BusError && err.code === 'E902') {
      await quarantineQa(storage, jobId, { code: err.code, detail: err.detail, evidence: err.evidence, clock, inputs: Object.values(inputs.pdfs).map((p) => p.path) });
    }
    await logger?.error('qa_battery_error', { job_id: jobId, code: err.code ?? 'E903', detail: err.message });
    throw err;
  }
  const findings = [...battery.findings];
  if (policy.pendingSourceBlocks) {
    const pending = book.answer_keys.filter((a) => a.resolution === 'PENDING_SOURCE');
    if (pending.length) findings.push(finding(QAC.PENDING_SOURCE, null, 'blocker', `${pending.length} answer key(s) PENDING_SOURCE flagged as release blockers by AGENT_05 policy`, { evidence: pending.map((a) => a.exercise_ref).join(', ') }));
  }
  const checkedAt = clock.iso();
  const editions = EDITION_ORDER.map((ed) => ({
    edition_id: ed, pdf_file_name: inputs.pdfs[ed].fileName, pdf_sha256: battery.models[ed].sha256, page_count: battery.models[ed].numPages, checks: battery.results[ed],
  }));
  const { report, gate } = buildReport({ jobId, checkedAt, stressProfile: battery.stressProfile, editions, findings, policy: { maxWarnings: policy.maxWarnings } });
  schemas.assert('qaReport', report, `${jobId}.qa-report.json`);

  // ---- promotion: own artifacts only, report + diffs first, sentinel last ----
  await deleteOwnArtifacts(storage, BUS.qa, jobId);
  const diffDirName = `${jobId}.visual-diffs`;
  const artifacts = [];
  for (const [name, png] of [...battery.diffOut.entries()].sort()) {
    await storage.writeAtomic(join(BUS.qa, diffDirName, name), png);
    artifacts.push(`${diffDirName}/${name}`);
  }
  const ext = battery.extras;
  const index = [
    `# ${jobId} visual regression & comparison index (AGENT_06 tray3-qa ${QA_VERSION})`,
    `checked_at\t${checkedAt}`,
    `stress_profile\t${battery.stressProfile}`,
    `baseline\t${battery.baseline?.id ?? 'absent (score-only; snapshots archived as candidate baseline)'}`,
    `threshold\t${policy.visualThreshold}\tdpi\t${policy.visualDpi}`,
    ...EDITION_ORDER.map((ed) => `sampled_pages\t${ed}\t${battery.sampled.visual[ed].join(',')}`),
    ...EDITION_ORDER.map((ed) => `color_sample\t${ed}\t${battery.sampled.color[ed].join(',')}`),
    ...EDITION_ORDER.flatMap((ed) => (battery.sampled.spotChecks[ed] ?? []).map((s) => `pagination_spot_check\t${ed}\tp${s.page}\t${s.ok ? 'OK' : 'FAIL'}\t${s.title}`)),
    ...EDITION_ORDER.map((ed) => `external_links\t${ed}\t${(ext[`hyperlinks:${ed}`]?.externalUrls ?? []).join(' ') || '-'}`),
    '# edition\tpage\tresult',
    ...battery.diffIndex,
    '',
  ].join('\n');
  await storage.writeAtomic(join(BUS.qa, diffDirName, 'index.txt'), index);
  artifacts.push(`${diffDirName}/index.txt`);
  const reportBytes = JSON.stringify(report, null, 2) + '\n';
  await storage.writeAtomic(ARTIFACTS.qaReport(jobId), reportBytes);
  artifacts.unshift(`${jobId}.qa-report.json`);
  const sentinel = await writeSentinel(storage, {
    jobId, stage: 'qa', artifacts, producer: 'AGENT_06', writtenAt: clock.iso(),
    extra: { gate_status: report.summary.gate_status, report_sha256: sha256Hex(reportBytes), qa_version: QA_VERSION },
  });

  // ---- scratch evidence (work/) for baseline capture + audit trail ----
  const work = QA_PATHS.work(jobId);
  for (const [ed, map] of Object.entries(battery.snapshots)) for (const [n, png] of map) await storage.writeAtomic(join(work, 'snapshots', ed, `p${pad(n)}.png`), png);
  const evidence = {
    job_id: jobId, checked_at: checkedAt, qa_version: QA_VERSION, tool_versions: { pdfjs: PDFJS_VERSION, chromium: battery.rasterVersions?.chromium, node: process.version },
    theme: { id: theme.themeId, version: theme.version, folder: theme.folder, theme_hash: theme.themeHash },
    expected_geometry: expect.geometry, fonts_expected: expect.fontsExpected, roles: battery.roles, body_median_pt: battery.bodyMedian,
    sampled: battery.sampled, timings_ms: battery.timings, gate_reason: gate.reason,
    color_stats: Object.fromEntries(EDITION_ORDER.map((ed) => [ed, (ext[`color_mode:${ed}`]?.stats ?? []).map((s) => ({ page: s.page, max: s.maxChroma }))])),
    links: Object.fromEntries(EDITION_ORDER.map((ed) => [ed, { internal: ext[`hyperlinks:${ed}`]?.internal, external: ext[`hyperlinks:${ed}`]?.external }])),
  };
  await storage.writeAtomic(join(work, 'battery-evidence.json'), JSON.stringify(evidence, null, 2) + '\n');
  await logger?.info('qa_complete', { job_id: jobId, gate_status: report.summary.gate_status, blockers: report.summary.total_blockers, warnings: report.summary.total_warnings,
    stress_profile: battery.stressProfile, duration_ms: Date.now() - t0, timings_ms: battery.timings, tool_versions: evidence.tool_versions });
  return { report, gate, battery, artifacts, sentinel: sentinel.doc, reportSha256: sha256Hex(reportBytes) };
}
