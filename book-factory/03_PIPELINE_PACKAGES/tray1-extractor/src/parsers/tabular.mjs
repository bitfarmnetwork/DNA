// CSV and OOXML SpreadsheetML (.xlsx) lossless extractors per AGENT_01_DIRECTIVE §3.2:
// - Header-row heuristic (non-numeric distinct header labels vs data rows)
// - ISO-8601 date normalization while keeping numerals verbatim
// - Multi-sheet XLSX support with xl/sharedStrings.xml + xl/styles.xml date numFmtId detection
import { strFromU8 } from 'fflate';
import { assertWellFormedXml, decodeXmlEntities } from './docx.mjs';
import { normText, stemOf } from '../normalize.mjs';

const ISO_SLASH_DATE_RE = /^(\d{4})\/(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])$/;

/**
 * Normalize unambiguous calendar date strings to ISO-8601 YYYY-MM-DD while keeping numerals verbatim.
 */
export function normalizeCellValue(val) {
  const s = normText(val);
  const m = ISO_SLASH_DATE_RE.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return s;
}

export function parseCsvRows(text) {
  // Detect delimiter from first non-empty line (comma default; semicolon/tab fallback if no commas)
  const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) ?? '';
  const delim = !firstLine.includes(',') && firstLine.includes('\t') ? '\t' : !firstLine.includes(',') && firstLine.includes(';') ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delim) {
      row.push(normalizeCellValue(cell));
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(normalizeCellValue(cell));
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) {
    row.push(normalizeCellValue(cell));
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x !== ''));
}

export function splitHeadersAndRows(rows) {
  if (!rows.length) return null;
  const width = Math.max(...rows.map((r) => r.length));
  const padded = rows.map((r) => [...r, ...Array(width - r.length).fill('')]);
  if (padded.length === 1) {
    return { headers: padded[0], dataRows: [padded[0]] };
  }
  const first = padded[0];
  const allTextLabels = first.every((c) => c === '' || !/^-?\d+(\.\d+)?$/.test(c));
  if (allTextLabels) {
    return { headers: first, dataRows: padded.slice(1) };
  }
  return {
    headers: Array.from({ length: width }, (_, i) => `Column ${i + 1}`),
    dataRows: padded,
  };
}

export function extractCsv(fileMeta, text, pushBlock) {
  const sheet = stemOf(fileMeta.file_name);
  const parsed = splitHeadersAndRows(parseCsvRows(text));
  if (parsed) {
    pushBlock({
      raw_type: 'table',
      sheet,
      content: [parsed.headers.join(' | '), ...parsed.dataRows.map((r) => r.join(' | '))].join('\n'),
      table_data: { headers: parsed.headers, rows: parsed.dataRows },
    }, { sheet, paragraph_index: 0 });
  }
  return { sheet_names: [sheet] };
}

function colRefToIndex(ref) {
  const letters = /^[A-Z]+/i.exec(ref)?.[0]?.toUpperCase() ?? 'A';
  let idx = 0;
  for (let i = 0; i < letters.length; i++) idx = idx * 26 + (letters.charCodeAt(i) - 64);
  return idx - 1;
}

function excelSerialToIsoDate(serial) {
  // Excel 1900 date system (including Lotus 1-2-3 leap-year offset for serial >= 60)
  const days = Math.floor(serial);
  const adj = days >= 60 ? days - 1 : days;
  const epoch = Date.UTC(1899, 11, 31);
  const dt = new Date(epoch + adj * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

function parseExcelDateStyles(stylesXml) {
  const dateStyleIndices = new Set();
  if (!stylesXml) return dateStyleIndices;
  const customDateFmts = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
  for (const m of stylesXml.matchAll(/<numFmt\b([^>]*)\/?>/g)) {
    const id = Number(/\bnumFmtId="(\d+)"/.exec(m[1])?.[1]);
    const code = (/\bformatCode="([^"]+)"/.exec(m[1])?.[1] ?? '').replace(/\[[^\]]*\]/g, '').toLowerCase();
    if (!Number.isNaN(id) && /[ymd]/.test(code) && !/[#0]/.test(code)) customDateFmts.add(id);
  }
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml)?.[1] ?? '';
  let xfIdx = 0;
  for (const m of xfs.matchAll(/<xf\b([^>]*)(?:\/>|>[\s\S]*?<\/xf>)/g)) {
    const numFmtId = Number(/\bnumFmtId="(\d+)"/.exec(m[1])?.[1] ?? 0);
    if (customDateFmts.has(numFmtId)) dateStyleIndices.add(xfIdx);
    xfIdx++;
  }
  return dateStyleIndices;
}

export function extractXlsx(fileMeta, entries, pushBlock) {
  const wbXml = strFromU8(entries['xl/workbook.xml']);
  assertWellFormedXml(wbXml, 'xl/workbook.xml', fileMeta.file_name);

  const rels = {};
  if (entries['xl/_rels/workbook.xml.rels']) {
    const relXml = strFromU8(entries['xl/_rels/workbook.xml.rels']);
    assertWellFormedXml(relXml, 'xl/_rels/workbook.xml.rels', fileMeta.file_name);
    for (const m of relXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      const id = /\bId="([^"]+)"/.exec(m[1])?.[1];
      const target = /\bTarget="([^"]+)"/.exec(m[1])?.[1];
      if (id && target) rels[id] = target.replace(/^\//, '').replace(/^xl\//, '');
    }
  }

  const sharedStrings = [];
  if (entries['xl/sharedStrings.xml']) {
    const ssXml = strFromU8(entries['xl/sharedStrings.xml']);
    assertWellFormedXml(ssXml, 'xl/sharedStrings.xml', fileMeta.file_name);
    for (const m of ssXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
      const texts = [...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => decodeXmlEntities(t[1]));
      sharedStrings.push(texts.join(''));
    }
  }

  const stylesXml = entries['xl/styles.xml'] ? strFromU8(entries['xl/styles.xml']) : '';
  const dateStyles = parseExcelDateStyles(stylesXml);

  const sheetNames = [];
  let blockOrd = 0;
  for (const m of wbXml.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = decodeXmlEntities(/\bname="([^"]+)"/.exec(m[1])?.[1] ?? `Sheet${sheetNames.length + 1}`);
    const rId = /\br:id="([^"]+)"/.exec(m[1])?.[1];
    sheetNames.push(name);
    const relTarget = rId && rels[rId] ? `xl/${rels[rId]}` : `xl/worksheets/sheet${sheetNames.length}.xml`;
    const sheetBytes = entries[relTarget];
    if (!sheetBytes) continue;
    const sheetXml = strFromU8(sheetBytes);
    assertWellFormedXml(sheetXml, relTarget, fileMeta.file_name);

    const rows = [];
    for (const rm of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const rowCells = [];
      let nextCol = 0;
      for (const cm of rm[1].matchAll(/<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = cm[1];
        const inner = cm[2] ?? '';
        const ref = /\br="([A-Z]+\d+)"/i.exec(attrs)?.[1];
        const colIdx = ref ? colRefToIndex(ref) : nextCol;
        while (rowCells.length < colIdx) rowCells.push('');
        const cellType = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? 'n';
        const styleIdx = Number(/\bs="(\d+)"/.exec(attrs)?.[1] ?? -1);
        let val = '';
        if (cellType === 'inlineStr') {
          val = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => decodeXmlEntities(t[1])).join('');
        } else {
          const rawVal = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? '';
          if (cellType === 's') val = sharedStrings[Number(rawVal)] ?? '';
          else if (cellType === 'b') val = rawVal === '1' ? 'TRUE' : 'FALSE';
          else if (cellType === 'n' && rawVal !== '' && dateStyles.has(styleIdx) && !Number.isNaN(Number(rawVal))) {
            val = excelSerialToIsoDate(Number(rawVal));
          } else {
            val = decodeXmlEntities(rawVal);
          }
        }
        rowCells[colIdx] = normalizeCellValue(val);
        nextCol = colIdx + 1;
      }
      if (rowCells.some((c) => c !== '')) rows.push(rowCells);
    }

    const parsed = splitHeadersAndRows(rows);
    if (parsed) {
      pushBlock({
        raw_type: 'table',
        sheet: name,
        content: [parsed.headers.join(' | '), ...parsed.dataRows.map((r) => r.join(' | '))].join('\n'),
        table_data: { headers: parsed.headers, rows: parsed.dataRows },
      }, { sheet: name, paragraph_index: blockOrd++ });
    }
  }
  return { sheet_names: sheetNames };
}
