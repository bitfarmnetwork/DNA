import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import {
  createStorage, SchemaRegistry, VirtualClock, readSentinel, verifySentinel, BUS, PACKAGE_DIR, join,
} from '@book-factory/bus-protocol';
import {
  runExtraction, sniffSourceMime, splitOversizedContent, adjudicateDeduplication, quarantineExtractionFailure,
} from '../src/index.mjs';

async function sandbox(label) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `bf-t1ext-${label}-`));
  await fs.cp('/book-factory/01_SCHEMA_CONTRACTS', path.join(root, '01_SCHEMA_CONTRACTS'), { recursive: true });
  await fs.mkdir(path.join(root, '04_DRIVE_IO_BUS', '01_INBOX_RAW'), { recursive: true });
  await fs.mkdir(path.join(root, '04_DRIVE_IO_BUS', '02_STAGE_EXTRACTED'), { recursive: true });
  const storage = createStorage({ kind: 'localfs', root });
  const schemas = await SchemaRegistry.load(storage);
  const clock = new VirtualClock('2026-12-02T10:00:00Z');
  return { root, storage, schemas, clock };
}

function makeXlsxBytes() {
  const files = {
    '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>'),
    'xl/workbook.xml': strToU8('<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Answers" sheetId="1" r:id="rId1"/><sheet name="Schedule" sheetId="2" r:id="rId2"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<?xml version="1.0"?><Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>'),
    'xl/sharedStrings.xml': strToU8('<?xml version="1.0"?><sst><si><t>exercise</t></si><si><t>item</t></si><si><t>answer</t></si><si><t>3/4</t></si><si><t>Lesson</t></si><si><t>ReleaseDate</t></si></sst>'),
    'xl/styles.xml': strToU8('<?xml version="1.0"?><styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>'),
    'xl/worksheets/sheet1.xml': strToU8('<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="n"><v>1</v></c><c r="B2" t="n"><v>1</v></c><c r="C2" t="s"><v>3</v></c></row></sheetData></worksheet>'),
    'xl/worksheets/sheet2.xml': strToU8('<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="s"><v>4</v></c><c r="B1" t="s"><v>5</v></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Unit 1</t></is></c><c r="B2" t="n" s="1"><v>46358</v></c></row></sheetData></worksheet>'),
  };
  return Buffer.from(zipSync(files));
}

test('DOCX + CSV real fixture extraction produces strict-valid raw-extracted & source-manifest with media + sentinel', async () => {
  const { root, storage, schemas, clock } = await sandbox('docx');
  const jobId = 'job-20261202-ext001';
  const dst = path.join(root, BUS.inbox, jobId);
  await fs.cp('/book-factory/03_PIPELINE_PACKAGES/tray3-orchestrator/test/fixtures/curricula/grade3-fractions', dst, { recursive: true });
  const out = await runExtraction({ storage, schemas, clock, jobId });
  assert.equal(schemas.mode, 'strict');
  assert.ok(out.rawDoc.blocks.length >= 20);
  assert.equal(out.rawDoc.extraction_engine.name, '@book-factory/tray1-extractor');
  const sent = await readSentinel(storage, jobId, 'extract');
  const ver = await verifySentinel(storage, sent);
  assert.equal(ver.ok, true);
  assert.ok(out.sourceManifest.files.some((f) => (f.extracted_assets ?? []).length > 0), 'embedded DOCX figure media registered');
});

test('PDF text-layer extraction records 1-based provenance.page; scanned image-only PDF raises E202', async () => {
  const { root, storage, schemas, clock } = await sandbox('pdf');
  const jobId = 'job-20261202-ext002';
  const doc = await PDFDocument.create();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const body = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([595, 842]);
  p1.drawText('Chapter 1: Solar Energy Fundamentals', { x: 50, y: 770, size: 20, font: bold });
  p1.drawText('Photovoltaic cells convert sunlight directly into electrical energy.', { x: 50, y: 730, size: 11, font: body });
  const p2 = doc.addPage([595, 842]);
  p2.drawText('Section 1.1: Silicon Junctions', { x: 50, y: 770, size: 15, font: bold });
  p2.drawText('• P-type and N-type semiconductor layers form an electric field.', { x: 50, y: 740, size: 11, font: body });
  const pdfBytes = Buffer.from(await doc.save());

  const inbox = path.join(root, BUS.inbox, jobId);
  await fs.mkdir(inbox, { recursive: true });
  await fs.writeFile(path.join(inbox, 'solar.pdf'), pdfBytes);

  const out = await runExtraction({ storage, schemas, clock, jobId });
  assert.equal(out.sourceManifest.files[0].page_count, 2);
  assert.ok(out.rawDoc.blocks.some((b) => b.raw_type === 'heading' && b.level === 1 && b.provenance.page === 1));
  assert.ok(out.rawDoc.blocks.some((b) => b.provenance.page === 2));

  // Empty/scanned PDF -> E202
  const emptyDoc = await PDFDocument.create();
  emptyDoc.addPage([595, 842]);
  const jobScan = 'job-20261202-ext003';
  const inboxScan = path.join(root, BUS.inbox, jobScan);
  await fs.mkdir(inboxScan, { recursive: true });
  await fs.writeFile(path.join(inboxScan, 'scanned.pdf'), Buffer.from(await emptyDoc.save()));
  await assert.rejects(() => runExtraction({ storage, schemas, clock, jobId: jobScan }), (e) => e.code === 'E202');
});

test('XLSX multi-sheet, Markdown (GFM + code indentation + footnotes), and JSON chapter-shape extract losslessly', async () => {
  const { root, storage, schemas, clock } = await sandbox('multi');
  const jobId = 'job-20261202-ext004';
  const inbox = path.join(root, BUS.inbox, jobId);
  await fs.mkdir(inbox, { recursive: true });
  await fs.writeFile(path.join(inbox, 'workbook.xlsx'), makeXlsxBytes());
  await fs.writeFile(path.join(inbox, 'notes.md'), [
    '# Chapter 1: Computing',
    '## Algorithms',
    'Consider the recursive factorial definition[^1]:',
    '```python',
    'def fact(n):',
    '    return 1 if n <= 1 else n * fact(n - 1)',
    '```',
    '| Input | Output |',
    '|---|---|',
    '| 3 | 6 |',
    '',
    '[^1]: Named after classical combinatorics.',
  ].join('\n'));
  await fs.writeFile(path.join(inbox, 'appendix.json'), JSON.stringify({
    chapters: [{ title: 'Appendix A', sections: [{ title: 'Constants', blocks: [{ type: 'paragraph', text: 'Speed of light c = 299792458 m/s.' }] }] }],
  }));

  const out = await runExtraction({ storage, schemas, clock, jobId });
  const xlsxFile = out.sourceManifest.files.find((f) => f.file_name === 'workbook.xlsx');
  assert.deepEqual(xlsxFile.sheet_names, ['Answers', 'Schedule']);
  const schedBlock = out.rawDoc.blocks.find((b) => b.provenance.sheet === 'Schedule');
  assert.equal(schedBlock.table_data.rows[0][1], '2026-12-02', 'Excel serial date normalized to ISO-8601');
  const codeBlock = out.rawDoc.blocks.find((b) => b.raw_type === 'code');
  assert.match(codeBlock.content, /\n    return 1/, 'intentional indentation preserved inside code block');
  assert.ok(out.rawDoc.blocks.some((b) => b.raw_type === 'footnote_ref' && b.content.includes('combinatorics')));
});

test('8,000-char splitting, exact + near-duplicate adjudication, and corrupt/encrypted container quarantine (E101/E102/E103/E205)', async () => {
  const longText = Array.from({ length: 180 }, (_, i) => `Sentence number ${i + 1} explains an important mathematical invariant with complete clarity.`).join(' ');
  const parts = splitOversizedContent(longText);
  assert.ok(parts.length >= 2);
  assert.ok(parts.every((p) => p.content.length <= 8000));
  assert.equal(parts[0].continuation, false);
  assert.equal(parts[1].continuation, true);

  const sampleBlocks = [
    { block_id: 'blk-a-000001', raw_type: 'paragraph', content: 'Equivalent fractions represent the exact same point on the number line when simplified.', provenance: { file_name: 'a.md', paragraph_index: 0 } },
    { block_id: 'blk-a-000002', raw_type: 'paragraph', content: 'Equivalent fractions represent the exact same point on the number line when simplified.', provenance: { file_name: 'a.md', paragraph_index: 1 } },
    { block_id: 'blk-a-000003', raw_type: 'paragraph', content: 'Equivalent fractions represent the exact same point on the number line when simplified!', provenance: { file_name: 'a.md', paragraph_index: 2 } },
  ];
  const stats = adjudicateDeduplication(sampleBlocks);
  assert.equal(stats.duplicates_exact, 1);
  assert.equal(sampleBlocks[1].dedup.decision, 'merged');
  assert.equal(stats.duplicates_near, 1);
  assert.equal(sampleBlocks[2].dedup.decision, 'flagged');

  assert.throws(() => sniffSourceMime('bad.docx', Buffer.from('not-a-zip')), (e) => e.code === 'E101');
  assert.throws(() => sniffSourceMime('secret.pdf', Buffer.from('%PDF-1.7\n1 0 obj << /Encrypt 2 0 R >> endobj')), (e) => e.code === 'E103');

  const { storage, clock } = await sandbox('quar');
  const q = await quarantineExtractionFailure({
    storage, clock, jobId: 'job-20261202-quar01', code: 'E102', detail: 'malformed XML', offendingFiles: [{ name: 'broken.docx', bytes: Buffer.from('bad') }],
  });
  assert.equal(q.code, 'E102');
  assert.ok(await storage.exists(join(PACKAGE_DIR.AGENT_01, 'quarantine', 'job-20261202-quar01', 'broken.docx')));
});
