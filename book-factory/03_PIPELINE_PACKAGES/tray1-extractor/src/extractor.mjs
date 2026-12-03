// Core AGENT_01 extraction pipeline (lossless ingestion, provenance, dedup, schema validation, atomic promotion).
import {
  BUS, ORCH, PACKAGE_DIR, SCHEMA_IDS, BusError, datasetHash, deleteOwnArtifacts, sha256Hex, writeSentinel, join, severityOf,
} from '@book-factory/bus-protocol';
import {
  ENGINE_NAME, ENGINE_VERSION, adjudicateDeduplication, sniffSourceMime, splitOversizedContent, stemOf,
} from './normalize.mjs';
import { extractDocx } from './parsers/docx.mjs';
import { extractPdf } from './parsers/pdf.mjs';
import { extractCsv, extractXlsx } from './parsers/tabular.mjs';
import { extractJson, extractMarkdown } from './parsers/structured.mjs';

const RAW_BLOCK_TYPES = [
  'heading', 'paragraph', 'list_item', 'table', 'image', 'caption', 'footnote_ref', 'quote', 'code', 'page_break', 'other',
];

export async function resolveInboxFolder(storage, jobId) {
  const indexPath = join(ORCH.intake, 'index.json');
  if (await storage.exists(indexPath)) {
    const idx = await storage.readJson(indexPath);
    if (idx?.jobs?.[jobId]?.inbox_path) return idx.jobs[jobId].inbox_path;
  }
  return join(BUS.inbox, jobId);
}

/**
 * Execute lossless extraction for one sealed inbox folder and promote artifacts + sentinel to 02_STAGE_EXTRACTED.
 */
export async function runExtraction({ storage, schemas, clock, jobId, logger = null }) {
  const folder = await resolveInboxFolder(storage, jobId);
  if (!(await storage.exists(folder))) {
    throw new BusError('E201', `inbox folder ${folder} not found`);
  }
  const entries = (await storage.list(folder))
    .filter((e) => !e.isDir && !e.name.endsWith('.partial'))
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  if (!entries.length) {
    throw new BusError('E201', `inbox folder ${folder} contains no files`);
  }

  // Idempotent re-run: delete only {jobId}.* namespace inside 02_STAGE_EXTRACTED
  await deleteOwnArtifacts(storage, BUS.extracted, jobId);

  const now = clock.iso();
  const sourceFiles = [];
  const blocks = [];
  const assetsOut = [];
  const warnings = [];
  const initialDigests = new Map();

  for (const entry of entries) {
    const firstRead = await storage.readBytes(entry.path);
    const shaBefore = sha256Hex(firstRead);
    const bytes = await storage.readBytes(entry.path);
    const shaAfter = sha256Hex(bytes);
    if (shaBefore !== shaAfter) {
      throw new BusError('E303', `${entry.name}: SHA-256 changed between pre-read and post-read verification`);
    }
    initialDigests.set(entry.path, shaBefore);

    let sniff;
    try {
      sniff = sniffSourceMime(entry.name, bytes);
    } catch (err) {
      if (err instanceof BusError) {
        err.offendingFiles = [{ name: entry.name, bytes }];
      }
      throw err;
    }

    const role = entry.name === 'ingest-hints.json' ? 'auxiliary' : sniff.accepted ? 'primary' : 'asset';
    const sf = {
      file_id: await storage.fileId(entry.path),
      file_name: entry.name,
      mime_type: sniff.mime,
      size_bytes: bytes.length,
      sha256: shaBefore,
      drive_path: `${folder.replace(/^04_DRIVE_IO_BUS\//, '')}/${entry.name}`,
      ingested_at: now,
      role,
    };

    const stem = stemOf(entry.name);
    let seq = 0;
    const fileAssets = [];

    const pushBlock = (b, prov = {}) => {
      const segments = splitOversizedContent(b.content ?? null);
      for (const seg of segments) {
        const block = {
          block_id: `blk-${stem}-${String(++seq).padStart(6, '0')}`,
          raw_type: b.raw_type,
          content: seg.content,
          provenance: {
            file_id: sf.file_id,
            file_name: entry.name,
            page: prov.page ?? null,
            sheet: prov.sheet ?? b.sheet ?? null,
            paragraph_index: prov.paragraph_index ?? 0,
            char_start: prov.char_start ?? null,
            char_end: prov.char_end ?? null,
          },
          confidence: b.confidence ?? 1,
        };
        if (b.raw_type === 'heading') block.level = b.level ?? 1;
        if (b.table_data) block.table_data = b.table_data;
        const flags = [...(b.flags ?? []), ...(seg.continuation ? ['continuation'] : [])];
        if (flags.length) block.flags = [...new Set(flags)];
        blocks.push(block);
      }
    };

    try {
      if (role === 'primary') {
        if (sniff.mime.includes('wordprocessingml')) {
          Object.assign(sf, extractDocx(sf, sniff.entries, pushBlock, fileAssets));
        } else if (sniff.mime.includes('spreadsheetml')) {
          Object.assign(sf, extractXlsx(sf, sniff.entries, pushBlock));
        } else if (sniff.mime === 'application/pdf') {
          Object.assign(sf, await extractPdf(sf, bytes, pushBlock, warnings));
        } else if (sniff.mime === 'text/csv') {
          Object.assign(sf, extractCsv(sf, bytes.toString('utf8'), pushBlock));
        } else if (sniff.mime === 'text/markdown') {
          extractMarkdown(bytes.toString('utf8'), pushBlock);
        } else if (sniff.mime === 'application/json') {
          extractJson(sf, bytes.toString('utf8'), pushBlock);
        }
      } else if (role === 'asset' && sniff.mime.startsWith('image/')) {
        // Standalone image asset placed alongside Markdown/JSON in inbox
        const assetName = entry.name.replace(/[^A-Za-z0-9._-]/g, '_');
        fileAssets.push({
          asset_path: `assets/${assetName}`,
          derived_from: entry.name,
          bytes,
          mime_type: sniff.mime,
        });
      }
    } catch (err) {
      if (err instanceof BusError) {
        err.offendingFiles = [{ name: entry.name, bytes }];
      }
      throw err;
    }

    if (fileAssets.length) {
      sf.extracted_assets = fileAssets.map(({ bytes: b, ...meta }) => ({
        ...meta,
        sha256: sha256Hex(b),
        size_bytes: b.length,
      }));
      assetsOut.push(...fileAssets);
    }
    sourceFiles.push(sf);
  }

  if (blocks.length === 0) {
    throw new BusError('E201', `empty extraction: 0 blocks produced from ${sourceFiles.length} file(s)`);
  }

  const dedupStats = adjudicateDeduplication(blocks);
  const counts = Object.fromEntries(RAW_BLOCK_TYPES.map((t) => [t, blocks.filter((b) => b.raw_type === t).length]));

  const rawDoc = {
    schema_version: '1.0.0',
    job_id: jobId,
    produced_by: 'AGENT_01',
    produced_at: now,
    extraction_engine: { name: ENGINE_NAME, version: ENGINE_VERSION },
    source_files: sourceFiles,
    blocks,
    extraction_summary: {
      total_blocks: blocks.length,
      counts,
      duplicates_exact: dedupStats.duplicates_exact,
      duplicates_near: dedupStats.duplicates_near,
      warnings,
    },
  };

  const dsh = datasetHash(sourceFiles);
  const sourceManifest = {
    manifest_version: '1.0.0',
    job_id: jobId,
    generated_by: 'AGENT_01',
    generated_at: now,
    files: sourceFiles,
    integrity: {
      algorithm: 'sha256',
      canonicalization: 'lexicographic by file_name',
      dataset_hash: dsh,
      dataset_hash_formula: 'sha256("\\n".join(sorted(f"{file_name}:{sha256}" for each entry in files)))',
    },
  };

  schemas.assert('rawExtracted', rawDoc, 'raw-extracted.json');
  schemas.assert('sourceManifest', sourceManifest, 'source-manifest.json');

  // Scratch audit snapshot in AGENT_01 work/{jobId}/
  await storage.writeAtomic(join(PACKAGE_DIR.AGENT_01, 'work', jobId, 'extraction-summary.json'), JSON.stringify(rawDoc.extraction_summary, null, 2) + '\n');

  // Promote all stage artifacts via .partial -> rename
  const rawName = `${jobId}.raw-extracted.json`;
  const smName = `${jobId}.source-manifest.json`;
  const stageArtifacts = [rawName, smName];

  for (const a of assetsOut) {
    const relAsset = `${jobId}.assets/${a.asset_path.slice('assets/'.length)}`;
    await storage.writeAtomic(join(BUS.extracted, relAsset), a.bytes);
    stageArtifacts.push(relAsset);
  }
  await storage.writeAtomic(join(BUS.extracted, rawName), JSON.stringify(rawDoc, null, 2) + '\n');
  await storage.writeAtomic(join(BUS.extracted, smName), JSON.stringify(sourceManifest, null, 2) + '\n');

  // Verify inbox byte-identity before writing sentinel (AGENT_01 DoD §5)
  for (const [p, expectedSha] of initialDigests.entries()) {
    const checkSha = sha256Hex(await storage.readBytes(p));
    if (checkSha !== expectedSha) {
      throw new BusError('E303', `inbox immutability breach detected on ${p}`);
    }
  }

  // Write completion sentinel LAST
  const sentinel = await writeSentinel(storage, {
    jobId,
    stage: 'extract',
    artifacts: stageArtifacts,
    producer: 'AGENT_01',
    writtenAt: clock.iso(),
    extra: { engine: `${ENGINE_NAME}@${ENGINE_VERSION}`, dataset_hash: dsh },
  });

  await logger?.info('extract_complete', {
    job_id: jobId,
    detail: `${blocks.length} blocks extracted from ${sourceFiles.length} file(s); dataset_hash=${dsh.slice(0, 12)}…`,
  });

  return {
    rawDoc,
    sourceManifest,
    sentinel: sentinel.doc,
    datasetHash: dsh,
    registeredNames: [rawName, smName, `${jobId}.extract.complete.json`],
    schemaRefs: { [rawName]: SCHEMA_IDS.rawExtracted, [smName]: SCHEMA_IDS.sourceManifest },
    note: `[${ENGINE_NAME}@${ENGINE_VERSION}] ${blocks.length} blocks from ${sourceFiles.length} file(s) (${Object.entries(counts).filter(([, v]) => v > 0).map(([k, v]) => `${k}:${v}`).join(' ')}); dataset_hash ${dsh.slice(0, 12)}…`,
  };
}

export async function quarantineExtractionFailure({ storage, clock, jobId, code, detail, evidence = null, offendingFiles = [] }) {
  if (severityOf(code) === 'RETRYABLE') return null;
  const qDir = join(PACKAGE_DIR.AGENT_01, 'quarantine', jobId);
  const copied = [];
  for (const f of offendingFiles) {
    const dst = join(qDir, f.name);
    await storage.writeAtomic(dst, f.bytes);
    copied.push(f.name);
  }
  const report = {
    job_id: jobId,
    agent: 'AGENT_01',
    code,
    severity: severityOf(code),
    detail,
    evidence,
    copied_inputs: copied,
    timestamp: clock.iso(),
  };
  await storage.writeAtomic(join(qDir, 'quarantine-report.json'), JSON.stringify(report, null, 2) + '\n');
  return report;
}
