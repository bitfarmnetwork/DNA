// Text normalization, magic-byte MIME sniffing, deterministic 8,000-char block splitting,
// and exact + near-duplicate adjudication per AGENT_01_DIRECTIVE §3.1, §3.3, §3.4, §3.6.
import { BusError, sha256Hex } from '@book-factory/bus-protocol';
import { unzipSync } from 'fflate';

export const ENGINE_NAME = '@book-factory/tray1-extractor';
export const ENGINE_VERSION = '1.0.0';
export const MAX_BLOCK_CHARS = 8000;

export const stemOf = (name) =>
  String(name).replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]/g, '_').replace(/^[^A-Za-z0-9]+/, 's').slice(0, 60) || 'src';

/**
 * Normalize UTF-8 text losslessly per AGENT_01 §3.3.
 * Preserves leading indentation when preserveIndent = true (fenced/indented code blocks).
 */
export function normText(input, { preserveIndent = false } = {}) {
  const base = String(input ?? '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n');
  return preserveIndent ? base.replace(/^\n+|\n+$/g, '') : base.trim();
}

/**
 * Sniff MIME type from magic bytes (extension is advisory only for plain-text formats).
 * Raises E103 on password-protected/encrypted containers and E101 on corrupt binary containers.
 */
export function sniffSourceMime(fileName, bytes) {
  const lower = fileName.toLowerCase();
  const head = bytes.subarray(0, 16);

  // OLE2 Compound File Binary Format — used by encrypted Office Open XML packages!
  if (
    head.length >= 8 &&
    head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0 &&
    head[4] === 0xa1 && head[5] === 0xb1 && head[6] === 0x1a && head[7] === 0xe1
  ) {
    const latin = bytes.toString('latin1');
    if (latin.includes('EncryptedPackage') || latin.includes('E\x00n\x00c\x00r\x00y\x00p\x00t\x00e\x00d')) {
      throw new BusError('E103', `${fileName}: password-protected / encrypted Office container`);
    }
    return { mime: 'application/x-ole-storage', accepted: false };
  }

  // PDF (%PDF-)
  if (head.subarray(0, 5).toString('latin1') === '%PDF-') {
    const latin = bytes.toString('latin1');
    if (/\/Encrypt\b/.test(latin)) {
      throw new BusError('E103', `${fileName}: password-protected / encrypted PDF`);
    }
    return { mime: 'application/pdf', accepted: true };
  }

  // PKZIP / OOXML (50 4B 03 04)
  if (head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) {
    let entries;
    try {
      entries = unzipSync(new Uint8Array(bytes));
    } catch (err) {
      throw new BusError('E101', `${fileName}: corrupt ZIP/OOXML container (${err.message})`);
    }
    if (entries['EncryptionInfo'] || entries['EncryptedPackage']) {
      throw new BusError('E103', `${fileName}: password-protected OOXML container`);
    }
    if (entries['word/document.xml']) {
      return { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', accepted: true, entries };
    }
    if (entries['xl/workbook.xml']) {
      return { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', accepted: true, entries };
    }
    if (lower.endsWith('.docx') || lower.endsWith('.xlsx')) {
      throw new BusError('E102', `${fileName}: OOXML container missing required document/workbook XML`);
    }
    return { mime: 'application/zip', accepted: false };
  }

  // Corrupt OOXML / PDF disguised with Office/PDF extension
  if (lower.endsWith('.docx') || lower.endsWith('.xlsx') || lower.endsWith('.pdf')) {
    throw new BusError('E101', `${fileName}: unreadable or corrupt ${lower.split('.').pop().toUpperCase()} container (invalid magic bytes)`);
  }

  // Raster / vector media assets
  if (head.length >= 4 && head[0] === 0x89 && head.subarray(1, 4).toString('latin1') === 'PNG') {
    return { mime: 'image/png', accepted: false };
  }
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    return { mime: 'image/jpeg', accepted: false };
  }
  if (head.subarray(0, 4).toString('latin1') === 'GIF8') {
    return { mime: 'image/gif', accepted: false };
  }
  if (head.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP') {
    return { mime: 'image/webp', accepted: false };
  }

  const isText = !bytes.subarray(0, 4096).includes(0);
  if (isText) {
    const sample = bytes.subarray(0, 512).toString('utf8').trimStart();
    if (sample.startsWith('<svg') || (sample.startsWith('<?xml') && bytes.toString('utf8').includes('<svg'))) {
      return { mime: 'image/svg+xml', accepted: false };
    }
    if (lower.endsWith('.json')) return { mime: 'application/json', accepted: true };
    if (lower.endsWith('.csv')) return { mime: 'text/csv', accepted: true };
    if (lower.endsWith('.md') || lower.endsWith('.markdown')) return { mime: 'text/markdown', accepted: true };
  }
  return { mime: 'application/octet-stream', accepted: false };
}

/**
 * Split any block exceeding 8,000 characters at sentence boundaries (AGENT_01 §3.4).
 * Returns [{ content, continuation: boolean }].
 */
export function splitOversizedContent(content, maxChars = MAX_BLOCK_CHARS) {
  if (content === null || content === undefined || content.length <= maxChars) {
    return [{ content, continuation: false }];
  }
  const chunks = [];
  let remaining = content;
  let first = true;
  while (remaining.length > maxChars) {
    const window = remaining.slice(0, maxChars);
    // Prefer sentence boundary (. ! ? followed by space/newline) in the second half of the window.
    let cut = -1;
    for (const m of window.matchAll(/[.!?](?=\s)/g)) {
      if (m.index + 1 >= Math.floor(maxChars * 0.4)) cut = m.index + 1;
    }
    if (cut < 0) {
      const nl = window.lastIndexOf('\n');
      const sp = window.lastIndexOf(' ');
      cut = nl >= Math.floor(maxChars * 0.4) ? nl : sp >= Math.floor(maxChars * 0.4) ? sp : maxChars;
    }
    chunks.push({ content: remaining.slice(0, cut).trimEnd(), continuation: !first });
    remaining = remaining.slice(cut).trimStart();
    first = false;
  }
  if (remaining.length > 0) chunks.push({ content: remaining, continuation: !first });
  return chunks;
}

function trigrams(s) {
  const clean = s.toLowerCase().replace(/\s+/g, ' ').trim();
  const set = new Set();
  if (clean.length < 3) { if (clean) set.add(clean); return set; }
  for (let i = 0; i <= clean.length - 3; i++) set.add(clean.slice(i, i + 3));
  return set;
}

function diceSimilarity(aSet, bSet) {
  if (!aSet.size || !bSet.size) return 0;
  let common = 0;
  const [small, large] = aSet.size <= bSet.size ? [aSet, bSet] : [bSet, aSet];
  for (const g of small) if (large.has(g)) common++;
  return (2 * common) / (aSet.size + bSet.size);
}

/**
 * Adjudicate exact and near-duplicates across the extracted block stream (AGENT_01 §3.6).
 * - Exact normalized sha256 match -> decision: "merged", similarity_score: 1.0
 * - Near-duplicate (>= 0.98 intra-file, >= 0.995 cross-file) -> decision: "flagged", flag "suspected_duplicate"
 * - Otherwise -> decision: "kept"
 * Zero blocks are ever dropped.
 */
export function adjudicateDeduplication(blocks) {
  const exactSeen = new Map(); // sha256 -> block_id
  const indexed = []; // [{ block_id, file_name, len, grams }]
  let exactCount = 0;
  let nearCount = 0;

  for (const b of blocks) {
    if (!b.content || b.raw_type === 'heading' || b.raw_type === 'page_break' || b.raw_type === 'image') {
      b.dedup = { is_duplicate_of: null, similarity_score: null, decision: 'kept' };
      continue;
    }
    const normKey = b.content.replace(/\s+/g, ' ').trim();
    const digest = sha256Hex(normKey);
    if (exactSeen.has(digest)) {
      b.dedup = { is_duplicate_of: exactSeen.get(digest), similarity_score: 1, decision: 'merged' };
      b.flags = [...new Set([...(b.flags ?? []), 'suspected_duplicate'])];
      exactCount++;
      continue;
    }

    // Near-duplicate check on substantive text blocks (>= 40 chars so short prompts like "1/2 + 1/4" stay distinct)
    let nearMatch = null;
    if (normKey.length >= 40) {
      const grams = trigrams(normKey);
      for (const prev of indexed) {
        const ratio = Math.min(normKey.length, prev.len) / Math.max(normKey.length, prev.len);
        if (ratio < 0.94) continue;
        const threshold = prev.file_name === b.provenance.file_name ? 0.98 : 0.995;
        const sim = diceSimilarity(grams, prev.grams);
        if (sim >= threshold) {
          nearMatch = { id: prev.block_id, sim: Math.round(sim * 10000) / 10000 };
          break;
        }
      }
      indexed.push({ block_id: b.block_id, file_name: b.provenance.file_name, len: normKey.length, grams });
    }

    exactSeen.set(digest, b.block_id);
    if (nearMatch) {
      b.dedup = { is_duplicate_of: nearMatch.id, similarity_score: nearMatch.sim, decision: 'flagged' };
      b.flags = [...new Set([...(b.flags ?? []), 'suspected_duplicate'])];
      nearCount++;
    } else {
      b.dedup = { is_duplicate_of: null, similarity_score: null, decision: 'kept' };
    }
  }
  return { duplicates_exact: exactCount, duplicates_near: nearCount };
}
