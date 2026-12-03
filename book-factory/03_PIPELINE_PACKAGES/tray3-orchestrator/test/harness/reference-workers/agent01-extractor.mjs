// REFERENCE TEST DOUBLE — AGENT_01 Data Architect & Extraction Engineer (lossless block extraction).
// Supports DOCX (word/document.xml body order, styles, tables, embedded media), Markdown (marked
// lexer), CSV (header + rows -> table), JSON block arrays; ingest-hints.json registered as auxiliary.
import { unzipSync, strFromU8 } from 'fflate';
import { marked } from 'marked';
import { BUS, SCHEMA_IDS, BusError, datasetHash, sha256Hex, join } from '@book-factory/bus-protocol';
import { IntakeRegistry, sniffMime } from '../../../src/intake.mjs';
import { runStage, normText, HARNESS_VERSION } from './common.mjs';

const xmlText = (s) => s.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
const stemOf = (name) => name.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || 'src';

function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

function docxBlocks(file, bytes, push, assets) {
  let zip;
  try { zip = unzipSync(new Uint8Array(bytes)); } catch (e) { throw new BusError('E101', `${file.file_name}: unreadable OOXML container`); }
  const docXml = zip['word/document.xml'] ? strFromU8(zip['word/document.xml']) : null;
  if (!docXml) throw new BusError('E102', `${file.file_name}: word/document.xml missing`);
  const rels = {};
  const relXml = zip['word/_rels/document.xml.rels'] ? strFromU8(zip['word/_rels/document.xml.rels']) : '';
  for (const m of relXml.matchAll(/<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) rels[m[1]] = m[2];
  const body = /<w:body>([\s\S]*)<\/w:body>/.exec(docXml)?.[1] ?? '';
  let para = 0;
  for (const m of body.matchAll(/<w:tbl>([\s\S]*?)<\/w:tbl>|<w:p\b[^>]*>([\s\S]*?)<\/w:p>|<w:p\b[^>]*\/>/g)) {
    if (m[1] !== undefined) {
      const rows = [...m[1].matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)].map((r) => [...r[1].matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g)].map((c) => normText(xmlText(c[1].replace(/<\/w:p>/g, ' ')))));
      if (rows.length) push({ raw_type: 'table', content: rows.map((r) => r.join(' | ')).join('\n'), table_data: { headers: rows[0], rows: rows.slice(1).length ? rows.slice(1) : [rows[0]] } }, { paragraph_index: para++ });
      continue;
    }
    const inner = m[2] ?? '';
    const style = /<w:pStyle w:val="([^"]+)"/.exec(inner)?.[1] ?? 'Normal';
    const blip = /<a:blip\b[^>]*r:embed="([^"]+)"/.exec(inner)?.[1];
    if (blip && rels[blip]) {
      const target = rels[blip].replace(/^\.?\/?/, '');
      const media = zip[`word/${target}`];
      if (media) {
        const name = `${stemOf(file.file_name)}-${target.split('/').pop()}`.replace(/[^A-Za-z0-9._-]/g, '_');
        assets.push({ asset_path: `assets/${name}`, derived_from: `word/${target}`, bytes: Buffer.from(media), mime_type: sniffMime(name, Buffer.from(media)).mime });
        push({ raw_type: 'image', content: null }, { paragraph_index: para++ }, { asset: `assets/${name}` });
        continue;
      }
    }
    if (/<w:br w:type="page"\/>/.test(inner) && !xmlText(inner).trim()) { push({ raw_type: 'page_break', content: null }, { paragraph_index: para++ }); continue; }
    const text = normText(xmlText(inner));
    if (!text) { para++; continue; }
    const h = /^Heading([1-6])$/.exec(style);
    if (h) push({ raw_type: 'heading', level: Number(h[1]), content: text }, { paragraph_index: para++ });
    else if (style === 'ListParagraph') push({ raw_type: 'list_item', content: text }, { paragraph_index: para++ });
    else if (style === 'Quote' || style === 'IntenseQuote') push({ raw_type: 'quote', content: text }, { paragraph_index: para++ });
    else if (style === 'Caption') push({ raw_type: 'caption', content: text }, { paragraph_index: para++ });
    else push({ raw_type: 'paragraph', content: text }, { paragraph_index: para++ });
  }
  const pages = (strFromU8(zip['docProps/app.xml'] ?? new Uint8Array()).match(/<Pages>(\d+)<\/Pages>/) ?? [])[1];
  return { page_count: pages ? Number(pages) : null };
}

function markdownBlocks(text, push) {
  let i = 0;
  for (const t of marked.lexer(normText(text))) {
    if (t.type === 'heading') push({ raw_type: 'heading', level: t.depth, content: normText(t.text) }, { paragraph_index: i++ });
    else if (t.type === 'paragraph') push({ raw_type: 'paragraph', content: normText(t.text) }, { paragraph_index: i++ });
    else if (t.type === 'list') for (const it of t.items) push({ raw_type: 'list_item', content: normText(it.text) }, { paragraph_index: i++ });
    else if (t.type === 'blockquote') push({ raw_type: 'quote', content: normText(t.text) }, { paragraph_index: i++ });
    else if (t.type === 'code') push({ raw_type: 'code', content: t.text }, { paragraph_index: i++ });
    else if (t.type === 'table') push({ raw_type: 'table', content: [t.header.map((h) => h.text).join(' | '), ...t.rows.map((r) => r.map((c) => c.text).join(' | '))].join('\n'), table_data: { headers: t.header.map((h) => normText(h.text)), rows: t.rows.map((r) => r.map((c) => normText(c.text))) } }, { paragraph_index: i++ });
    else if (t.type === 'hr') push({ raw_type: 'page_break', content: null }, { paragraph_index: i++ });
  }
}

export function agent01(ctx) {
  return {
    agent: 'AGENT_01', mode: 'in-process (REFERENCE TEST DOUBLE)',
    run: ({ jobId, onLeaseAcquired }) => runStage(ctx, { agent: 'AGENT_01', stage: 'extract', jobId, onLeaseAcquired, fn: async (c) => {
      const ref = await new IntakeRegistry(c.storage).folderForJob(jobId);
      const folder = ref?.inbox_path ?? join(BUS.inbox, jobId);
      const entries = (await c.storage.list(folder)).filter((e) => !e.isDir && !e.name.endsWith('.partial'));
      const now = c.clock.iso();
      const sourceFiles = [];
      const blocks = [];
      const assetsOut = [];
      for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
        const before = sha256Hex(await c.storage.readBytes(e.path));
        const bytes = await c.storage.readBytes(e.path);
        if (sha256Hex(bytes) !== before) throw new BusError('E303', `${e.name} changed while reading`);
        const sniff = sniffMime(e.name, bytes);
        const role = e.name === 'ingest-hints.json' ? 'auxiliary' : sniff.accepted ? 'primary' : 'asset';
        const sf = { file_id: await c.storage.fileId(e.path), file_name: e.name, mime_type: sniff.mime, size_bytes: bytes.length, sha256: before, drive_path: `${folder.replace(/^04_DRIVE_IO_BUS\//, '')}/${e.name}`, ingested_at: now, role };
        const stem = stemOf(e.name);
        let seq = 0;
        const assets = [];
        const push = (b, prov, extra = {}) => {
          const block = { block_id: `blk-${stem}-${String(++seq).padStart(6, '0')}`, raw_type: b.raw_type, content: b.content ?? null, provenance: { file_id: sf.file_id, file_name: e.name, page: null, sheet: b.sheet ?? null, paragraph_index: prov.paragraph_index, char_start: null, char_end: null }, confidence: 1 };
          if (b.raw_type === 'heading') block.level = b.level;
          if (b.table_data) block.table_data = b.table_data;
          // Contract gap: image blocks have no asset field; the locator travels in `content`.
          if (extra.asset) block.content = extra.asset;
          blocks.push({ ...block, _asset: extra.asset ?? null });
        };
        if (role === 'primary') {
          if (sniff.mime.includes('wordprocessingml')) Object.assign(sf, docxBlocks(sf, bytes, push, assets));
          else if (sniff.mime === 'text/markdown') markdownBlocks(bytes.toString('utf8'), push);
          else if (sniff.mime === 'text/csv') {
            const rows = parseCsv(bytes.toString('utf8'));
            sf.sheet_names = [stem];
            if (rows.length) push({ raw_type: 'table', sheet: stem, content: rows.map((r) => r.join(' | ')).join('\n'), table_data: { headers: rows[0], rows: rows.length > 1 ? rows.slice(1) : [rows[0]] } }, { paragraph_index: 0 });
          } else if (sniff.mime === 'application/json') {
            const doc = JSON.parse(bytes.toString('utf8'));
            if (!Array.isArray(doc)) throw new BusError('E205', `${e.name}: unsupported JSON shape (expected block array)`);
            doc.forEach((b, i) => push({ raw_type: b.type ?? 'paragraph', level: b.level, content: normText(b.text ?? '') }, { paragraph_index: i }));
          } else if (sniff.mime === 'application/pdf') throw new BusError('E202', `${e.name}: PDF extraction not implemented in the reference double`);
        }
        if (assets.length) sf.extracted_assets = assets.map(({ bytes: b, ...a }) => ({ ...a, sha256: sha256Hex(b), size_bytes: b.length }));
        assetsOut.push(...assets);
        sourceFiles.push(sf);
      }
      if (!blocks.length) throw new BusError('E201', 'empty extraction (no blocks produced)');
      // exact-duplicate adjudication (never silently dropped)
      const seen = new Map();
      for (const b of blocks) {
        if (!b.content || b.raw_type === 'heading') continue;
        const k = sha256Hex(b.content);
        if (seen.has(k)) { b.dedup = { is_duplicate_of: seen.get(k), similarity_score: 1, decision: 'merged' }; b.flags = [...(b.flags ?? []), 'suspected_duplicate']; } else seen.set(k, b.block_id);
      }
      const counts = Object.fromEntries(['heading', 'paragraph', 'list_item', 'table', 'image', 'caption', 'footnote_ref', 'quote', 'code', 'page_break', 'other'].map((t) => [t, blocks.filter((b) => b.raw_type === t).length]));
      const clean = blocks.map(({ _asset, ...b }) => b);
      const raw = { schema_version: '1.0.0', job_id: jobId, produced_by: 'AGENT_01', produced_at: now, extraction_engine: { name: 'bf-reference-extractor (TEST DOUBLE)', version: HARNESS_VERSION },
        source_files: sourceFiles, blocks: clean,
        extraction_summary: { total_blocks: clean.length, counts, duplicates_exact: clean.filter((b) => b.dedup?.decision === 'merged').length, duplicates_near: 0, warnings: [] } };
      const dsh = datasetHash(sourceFiles);
      const sm = { manifest_version: '1.0.0', job_id: jobId, generated_by: 'AGENT_01', generated_at: now, files: sourceFiles,
        integrity: { algorithm: 'sha256', canonicalization: 'lexicographic by file_name', dataset_hash: dsh, dataset_hash_formula: 'sha256("\\n".join(sorted(f"{file_name}:{sha256}" for each entry in files)))' } };
      c.orchestrator.schemas.assert('rawExtracted', raw, 'raw-extracted');
      c.orchestrator.schemas.assert('sourceManifest', sm, 'source-manifest');
      const names = [`${jobId}.raw-extracted.json`, `${jobId}.source-manifest.json`];
      // Governance gap: the 02_STAGE_EXTRACTED contract names no location for extracted media bytes;
      // the reference double stores them under {job_id}.assets/ and lists them in the sentinel.
      for (const a of assetsOut) { await c.storage.writeAtomic(join(BUS.extracted, `${jobId}.assets`, a.asset_path.slice('assets/'.length)), a.bytes); names.push(`${jobId}.assets/${a.asset_path.slice('assets/'.length)}`); }
      await c.storage.writeAtomic(join(BUS.extracted, names[0]), JSON.stringify(raw, null, 2) + '\n');
      await c.storage.writeAtomic(join(BUS.extracted, names[1]), JSON.stringify(sm, null, 2) + '\n');
      return { artifacts: names, register: names.slice(0, 2), schemaRefs: { [names[0]]: SCHEMA_IDS.rawExtracted, [names[1]]: SCHEMA_IDS.sourceManifest }, versions: { dataset_hash: dsh },
        note: `${clean.length} blocks from ${sourceFiles.length} file(s) (${Object.entries(counts).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(' ')}); dataset_hash ${dsh.slice(0, 12)}…` };
    } }),
  };
}
