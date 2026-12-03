// Deterministic version control (AGENT_05 §3.5, ARCHITECTURE §7) and build idempotency.
//
//   build_fingerprint = SHA-256( canonical_json({
//       fingerprint_version, raw_dataset: dataset_hash,
//       theme_pack: { theme_id, version, theme_hash, tree_hash },
//       css_overrides: sha256(canonical overrides) | null,
//       template_version: { theme_version, layout_hash, pipeline_release } }) )
//
// The REQUEST fingerprint uses operator-supplied overrides only (what was asked for); the BUILD
// fingerprint additionally folds in remediation overrides applied by QA feedback loops (what was
// actually built). Re-uploads dedupe on the request fingerprint.
import { sha256Hex, sha256Canonical, datasetHash, ORCH, join } from '@book-factory/bus-protocol';

export const FINGERPRINT_VERSION = '1.0.0';

export async function inboxDataset(storage, folderPath) {
  const files = [];
  for (const e of await storage.list(folderPath)) {
    if (e.isDir || e.name.endsWith('.partial')) continue;
    const bytes = await storage.readBytes(e.path);
    files.push({ file_name: e.name, sha256: sha256Hex(bytes), size: bytes.length, path: e.path });
  }
  return { dataset_hash: files.length ? datasetHash(files) : null, files };
}

export function fingerprint({ datasetHash: dh, theme, cssOverrides = null, pipelineRelease }) {
  const components = {
    fingerprint_version: FINGERPRINT_VERSION,
    raw_dataset: dh,
    theme_pack: theme ? { theme_id: theme.themeId, version: theme.version, theme_hash: theme.themeHash, tree_hash: theme.treeHash } : null,
    css_overrides: cssOverrides && Object.keys(cssOverrides).length ? sha256Canonical(cssOverrides) : null,
    template_version: theme ? { theme_version: theme.version, layout_hash: theme.layoutHash, pipeline_release: pipelineRelease } : { pipeline_release: pipelineRelease },
  };
  return { fingerprint: sha256Canonical(components), components };
}

export class BuildRegistry {
  constructor(storage) { this.storage = storage; }
  path(fp) { return join(ORCH.builds, `${fp}.build.json`); }

  async get(fp) { return (await this.storage.exists(this.path(fp))) ? this.storage.readJson(this.path(fp)) : null; }

  async put(record) {
    await this.storage.writeAtomic(this.path(record.request_fingerprint), JSON.stringify(record, null, 2) + '\n');
    return record;
  }

  async all() {
    const out = [];
    for (const e of await this.storage.list(ORCH.builds)) if (!e.isDir && e.name.endsWith('.build.json')) out.push(await this.storage.readJson(e.path));
    return out;
  }
}
