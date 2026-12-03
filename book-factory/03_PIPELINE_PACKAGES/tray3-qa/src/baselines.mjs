// Golden / lineage baseline store for visual regression.
//  1. Theme Pack golden set: {theme_folder}/baselines/baseline.json (applies when its dataset_hash matches)
//  2. Lineage baselines:     03_PIPELINE_PACKAGES/tray3-qa/baselines/{theme_id}@{version}-lineage-{dataset12}/
// Baselines are captured only from PASS reports (`tray3-qa baseline capture`).
import { join, PACKAGE_DIR } from '@book-factory/bus-protocol';

export const BASELINE_ROOT = `${PACKAGE_DIR.AGENT_06}/baselines`;
const pad = (n) => String(n).padStart(4, '0');

export class BaselineStore {
  constructor({ storage, root = BASELINE_ROOT }) { this.storage = storage; this.root = root; }

  static lineageId({ themeId, themeVersion, datasetHash }) { return `${themeId}@${themeVersion}-lineage-${String(datasetHash).slice(0, 12)}`; }

  async lookup({ themeId, themeVersion, datasetHash, themeFolder = null }) {
    if (themeFolder) {
      const golden = join(themeFolder, 'baselines', 'baseline.json');
      if (await this.storage.exists(golden)) {
        const meta = await this.storage.readJson(golden);
        if (!meta.dataset_hash || meta.dataset_hash === datasetHash) return { id: `${themeId}@${themeVersion}-golden`, dir: join(themeFolder, 'baselines'), meta };
      }
    }
    if (!datasetHash) return null;
    const id = BaselineStore.lineageId({ themeId, themeVersion, datasetHash });
    const metaPath = join(this.root, id, 'baseline.json');
    if (!(await this.storage.exists(metaPath))) return null;
    return { id, dir: join(this.root, id), meta: await this.storage.readJson(metaPath) };
  }

  async pageImage(baseline, edition, page) {
    const p = join(baseline.dir, edition, `p${pad(page)}.png`);
    return (await this.storage.exists(p)) ? this.storage.readBytes(p) : null;
  }

  async capture({ jobId, themeId, themeVersion, datasetHash, snapshots, pageCounts, report, capturedAt }) {
    if (report?.summary?.gate_status !== 'PASS') throw new Error('baselines may only be captured from a PASS qa-report');
    const id = BaselineStore.lineageId({ themeId, themeVersion, datasetHash });
    const dir = join(this.root, id);
    const pages = {};
    for (const [edition, map] of Object.entries(snapshots)) {
      pages[edition] = [];
      for (const [page, png] of map) { await this.storage.writeAtomic(join(dir, edition, `p${pad(page)}.png`), png); pages[edition].push(page); }
    }
    const meta = { baseline_version: '1.0.0', id, theme_id: themeId, theme_version: themeVersion, dataset_hash: datasetHash, source_job_id: jobId,
      source_report_checked_at: report.checked_at, page_counts: pageCounts, pages, dpi: 150, captured_at: capturedAt };
    await this.storage.writeAtomic(join(dir, 'baseline.json'), JSON.stringify(meta, null, 2) + '\n');
    return { id, dir, meta };
  }
}
