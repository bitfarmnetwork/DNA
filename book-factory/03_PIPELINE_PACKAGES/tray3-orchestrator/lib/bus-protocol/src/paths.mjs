// Canonical root-relative paths and naming conventions (ARCHITECTURE.md §3–4,
// PHASE0 manifest "Naming": {job_id}.{artifact}.json, sentinels {job_id}.{stage}.complete.json).

export const GOVERNANCE = Object.freeze({
  dir: '00_GOVERNANCE',
  architecture: '00_GOVERNANCE/ARCHITECTURE.md',
  stateMachine: '00_GOVERNANCE/STATE_MACHINE.json',
  directives: '00_GOVERNANCE/directives',
});
export const SCHEMA_DIR = '01_SCHEMA_CONTRACTS';
export const THEME_PACKS_DIR = '02_THEME_PACKS';
export const PACKAGES_DIR = '03_PIPELINE_PACKAGES';

export const BUS = Object.freeze({
  root: '04_DRIVE_IO_BUS',
  inbox: '04_DRIVE_IO_BUS/01_INBOX_RAW',
  extracted: '04_DRIVE_IO_BUS/02_STAGE_EXTRACTED',
  validated: '04_DRIVE_IO_BUS/03_STAGE_VALIDATED',
  composed: '04_DRIVE_IO_BUS/04_STAGE_COMPOSED',
  rendered: '04_DRIVE_IO_BUS/05_STAGE_RENDERED',
  qa: '04_DRIVE_IO_BUS/06_STAGE_QA_REPORTS',
  outbox: '04_DRIVE_IO_BUS/07_OUTBOX_PUBLISHED',
});

// job-manifest drive.bus keys -> bus folder
export const BUS_KEYS = Object.freeze({
  inbox_raw: BUS.inbox,
  stage_extracted: BUS.extracted,
  stage_validated: BUS.validated,
  stage_composed: BUS.composed,
  stage_rendered: BUS.rendered,
  stage_qa_reports: BUS.qa,
  outbox_published: BUS.outbox,
});

export const STAGES = Object.freeze(['extract', 'validate', 'compose', 'render', 'qa', 'publish']);
export const WORKER_STAGES = Object.freeze(['extract', 'validate', 'compose', 'render', 'qa']);

export const STAGE_AGENT = Object.freeze({
  extract: 'AGENT_01', validate: 'AGENT_02', compose: 'AGENT_03', render: 'AGENT_04', qa: 'AGENT_06', publish: 'AGENT_05',
});
export const AGENT_STAGE = Object.freeze(Object.fromEntries(Object.entries(STAGE_AGENT).map(([s, a]) => [a, s])));

export const STAGE_FOLDER = Object.freeze({
  extract: BUS.extracted, validate: BUS.validated, compose: BUS.composed, render: BUS.rendered, qa: BUS.qa, publish: BUS.outbox,
});

export const PACKAGE_DIR = Object.freeze({
  AGENT_01: `${PACKAGES_DIR}/tray1-extractor`,
  AGENT_02: `${PACKAGES_DIR}/tray1-editorial`,
  AGENT_03: `${PACKAGES_DIR}/tray2-designer`,
  AGENT_04: `${PACKAGES_DIR}/tray2-renderer`,
  AGENT_05: `${PACKAGES_DIR}/tray3-orchestrator`,
  AGENT_06: `${PACKAGES_DIR}/tray3-qa`,
});

export const ORCH = Object.freeze({
  jobs: `${PACKAGE_DIR.AGENT_05}/jobs`,
  logs: `${PACKAGE_DIR.AGENT_05}/logs`,
  quarantine: `${PACKAGE_DIR.AGENT_05}/quarantine`,
  builds: `${PACKAGE_DIR.AGENT_05}/builds`,
  intake: `${PACKAGE_DIR.AGENT_05}/intake`,
  remediation: `${PACKAGE_DIR.AGENT_05}/remediation`,
});

export const JOB_ID_RE = /^job-[0-9]{8}-[a-z0-9]{6}$/;

export const sentinelName = (jobId, stage) => `${jobId}.${stage}.complete.json`;
export const sentinelPath = (jobId, stage) => `${STAGE_FOLDER[stage]}/${sentinelName(jobId, stage)}`;
export const manifestPath = (jobId) => `${ORCH.jobs}/${jobId}.job-manifest.json`;
export const manifestMutexPath = (jobId) => `${ORCH.jobs}/${jobId}.job-manifest.json.mutex`;

export const ARTIFACTS = Object.freeze({
  rawExtracted: (id) => `${BUS.extracted}/${id}.raw-extracted.json`,
  sourceManifest: (id) => `${BUS.extracted}/${id}.source-manifest.json`,
  validatedBook: (id) => `${BUS.validated}/${id}.validated-book.json`,
  composedDir: (id) => `${BUS.composed}/${id}`,
  composedManifest: (id) => `${BUS.composed}/${id}.composed-manifest.json`,
  pdf: (id, edition) => `${BUS.rendered}/${id}.${edition}.pdf`,
  renderManifest: (id) => `${BUS.rendered}/${id}.render-manifest.json`,
  qaReport: (id) => `${BUS.qa}/${id}.qa-report.json`,
  visualDiffs: (id) => `${BUS.qa}/${id}.visual-diffs`,
  outboxDir: (id) => `${BUS.outbox}/${id}`,
  release: (id) => `${BUS.outbox}/${id}/${id}.release.json`,
});

export const EDITIONS = Object.freeze(['full-colour', 'ink-saving']);

export const basename = (p) => String(p).split('/').pop();
export const dirname = (p) => String(p).split('/').slice(0, -1).join('/');
export const join = (...parts) => parts.filter(Boolean).join('/').replace(/\/{2,}/g, '/');
