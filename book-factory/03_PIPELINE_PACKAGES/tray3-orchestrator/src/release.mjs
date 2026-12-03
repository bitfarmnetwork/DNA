// Outbox delivery (AGENT_05 §3.6, 07_OUTBOX_PUBLISHED stage contract).
//
// Bundle profile "governance-v1+storefront" (default, per the Tray 3 Master Prompt):
//   9 governed artifacts  {job}.full-colour.pdf, .ink-saving.pdf, .qa-report.json, .validated-book.json,
//                         .raw-extracted.json, .source-manifest.json, .composed-manifest.json,
//                         .render-manifest.json, .release.json
//   + storefront          {job}.sample.pdf (AGENT_06 screen-intent audit gated), {job}.book-metadata.json
// Profile "governance-v1-strict" emits exactly the nine governed artifacts.
// Every source artifact is re-verified against its stage sentinel; every written file is re-read
// and hashed; the publish sentinel is written LAST.
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFString } from 'pdf-lib';
import { ARTIFACTS, BUS, STAGE_FOLDER, readSentinel, sha256Hex, join, BusError, isoSeconds, basename } from '@book-factory/bus-protocol';
import { sealOutboxRelease, verifyOutboxRelease } from './publish.mjs';

export const GOVERNED = (id) => ([
  [`${id}.full-colour.pdf`, ARTIFACTS.pdf(id, 'full-colour'), 'render'],
  [`${id}.ink-saving.pdf`, ARTIFACTS.pdf(id, 'ink-saving'), 'render'],
  [`${id}.qa-report.json`, ARTIFACTS.qaReport(id), 'qa'],
  [`${id}.validated-book.json`, ARTIFACTS.validatedBook(id), 'validate'],
  [`${id}.raw-extracted.json`, ARTIFACTS.rawExtracted(id), 'extract'],
  [`${id}.source-manifest.json`, ARTIFACTS.sourceManifest(id), 'extract'],
  [`${id}.composed-manifest.json`, ARTIFACTS.composedManifest(id), 'compose'],
  [`${id}.render-manifest.json`, ARTIFACTS.renderManifest(id), 'render'],
]);

function nameKey(obj) {
  if (!obj) return null;
  if (obj instanceof PDFString) return obj.decodeText();
  const s = obj.asString ? obj.asString() : String(obj);
  return s.replace(/^\//, '').replace(/^\((.*)\)$/, '$1');
}

// Page-subset a PDF preserving vectors/fonts; rebuild named destinations for kept targets and
// drop internal links whose targets fall outside the sample.
export async function buildSamplePdf(srcBytes, pageNumbers, { title, author, keywords, date }) {
  const src = await PDFDocument.load(srcBytes, { updateMetadata: false });
  const out = await PDFDocument.create({ updateMetadata: false });
  const idx = pageNumbers.map((n) => n - 1);
  const copied = await out.copyPages(src, idx);
  copied.forEach((p) => out.addPage(p));
  const refMap = new Map(idx.map((i, k) => [src.getPage(i).ref.toString(), out.getPage(k).ref]));
  const kept = new Set();
  const srcDests = src.catalog.lookup(PDFName.of('Dests'));
  if (srcDests instanceof PDFDict) {
    const dests = out.context.obj({});
    for (const [name, val] of srcDests.entries()) {
      const arr = src.context.lookup(val);
      const target = arr instanceof PDFArray ? arr.get(0) : null;
      const newRef = target ? refMap.get(target.toString()) : null;
      if (!newRef) continue;
      const rest = [];
      for (let i = 1; i < arr.size(); i++) rest.push(arr.get(i));
      dests.set(name, out.context.obj([newRef, ...rest]));
      kept.add(nameKey(name));
    }
    out.catalog.set(PDFName.of('Dests'), out.context.register(dests));
  }
  let dropped = 0;
  for (const page of out.getPages()) {
    const annots = page.node.lookup(PDFName.of('Annots'));
    if (!(annots instanceof PDFArray)) continue;
    const keep = [];
    for (let i = 0; i < annots.size(); i++) {
      const a = out.context.lookup(annots.get(i));
      const dest = a instanceof PDFDict ? a.get(PDFName.of('Dest')) : null;
      if (dest && !(dest instanceof PDFArray) && !kept.has(nameKey(dest))) { dropped++; continue; }
      keep.push(annots.get(i));
    }
    page.node.set(PDFName.of('Annots'), out.context.obj(keep));
  }
  out.setTitle(`${title} — Sample`);
  if (author) out.setAuthor(author);
  out.setSubject('Storefront preview sample (page subset of the QA-approved full-colour edition)');
  out.setKeywords(Array.isArray(keywords) ? keywords : String(keywords).split(/\s*,\s*/));
  out.setProducer('Book Factory AGENT_05 release assembler (pdf-lib)');
  out.setCreator('Book Factory pipeline');
  out.setCreationDate(new Date(date));
  out.setModificationDate(new Date(date));
  return { bytes: Buffer.from(await out.save({ useObjectStreams: false })), droppedLinks: dropped, keptDestinations: kept.size };
}

export function samplePages(pageCount, roles, { fraction, min_body_pages: minB, max_body_pages: maxB }) {
  const front = Math.max(roles.cover, ...roles.tocPages, 1);
  const n = Math.max(minB, Math.min(maxB, Math.round(fraction * pageCount)));
  const pages = [];
  for (let p = 1; p <= Math.min(pageCount, front + n); p++) pages.push(p);
  return pages;
}

export async function assembleRelease({ storage, jobId, manifest, clock, config, schemas, theme = null, fingerprints, audit, analyze, syncHook = null }) {
  const profile = config.policy.release.bundle_profile;
  const outDir = ARTIFACTS.outboxDir(jobId);
  const approvedAt = clock.iso();
  // 1. Re-verify every governed source against its stage sentinel.
  const sentinels = {};
  const files = [];
  for (const [name, src, stage] of GOVERNED(jobId)) {
    sentinels[stage] ??= await readSentinel(storage, jobId, stage);
    const s = sentinels[stage];
    const rel = src.slice(STAGE_FOLDER[stage].length + 1);
    if (!s || !s.artifacts.includes(rel)) throw new BusError('E805', `${name} not listed in the ${stage} sentinel`);
    if (!(await storage.exists(src))) throw new BusError('E805', `${name} missing from ${STAGE_FOLDER[stage]}`);
    const bytes = await storage.readBytes(src);
    const sha = sha256Hex(bytes);
    if (s.sha256[rel] !== sha) throw new BusError('E802', `${name} sha256 ${sha.slice(0, 12)} differs from ${stage} sentinel ${String(s.sha256[rel]).slice(0, 12)}`);
    files.push({ name, bytes, sha256: sha, governed: true, stage });
  }
  const book = JSON.parse(files.find((f) => f.name.endsWith('.validated-book.json')).bytes.toString('utf8'));
  const report = JSON.parse(files.find((f) => f.name.endsWith('.qa-report.json')).bytes.toString('utf8'));
  if (report.summary.gate_status !== 'PASS' || report.signoff.release_approved !== true) throw new BusError('E805', `QA gate is ${report.summary.gate_status}; publication requires PASS + release_approved`);
  const meta = book.book_metadata;
  const fc = files.find((f) => f.name.endsWith('.full-colour.pdf'));
  const ink = files.find((f) => f.name.endsWith('.ink-saving.pdf'));
  const ed = Object.fromEntries(report.editions.map((e) => [e.edition_id, e]));

  // 2. Storefront derivatives.
  const derivatives = {};
  if (profile === 'governance-v1+storefront') {
    const model = await analyze(fc.bytes);
    const pages = samplePages(model.numPages, model.roles, config.policy.release.sample);
    const sample = await buildSamplePdf(fc.bytes, pages, { title: meta.title, author: meta.author, keywords: `${meta.sku}, ${jobId}, sample`, date: approvedAt });
    const sampleAudit = await audit(sample.bytes, { fileName: `${jobId}.sample.pdf`, intent: 'screen', theme, gradeGroup: meta.grade_group, trim: meta.trim_size.preset === 'Custom' ? { width_mm: meta.trim_size.width_mm, height_mm: meta.trim_size.height_mm } : meta.trim_size.preset, title: `${meta.title} — Sample` });
    if (sampleAudit.verdict === 'FAIL_MANUAL' || sampleAudit.verdict === 'FAIL_RETRYABLE') {
      throw new BusError('E805', `sample.pdf failed AGENT_06 screen-intent audit: ${sampleAudit.findings.filter((x) => x.level === 'blocker').map((x) => `${x.code} ${x.detail}`).join('; ')}`);
    }
    const sampleSha = sha256Hex(sample.bytes);
    files.push({ name: `${jobId}.sample.pdf`, bytes: sample.bytes, sha256: sampleSha, governed: false });
    derivatives.sample = { file: `${jobId}.sample.pdf`, sha256: sampleSha, bytes: sample.bytes.length, page_count: pages.length, pages_included: pages, dropped_out_of_sample_links: sample.droppedLinks,
      audit: { verdict: sampleAudit.verdict, intent: 'screen', image_dpi_threshold: sampleAudit.image_dpi_threshold, checks: Object.fromEntries(Object.entries(sampleAudit.checks).map(([k, v]) => [k, v.status])) } };
    const sku = meta.sku;
    const r2 = (edition) => `${config.policy.release.r2_key_prefix}/${sku}/${jobId}/${edition}.pdf`;
    const bookMeta = {
      metadata_version: '1.0.0', job_id: jobId, sku, isbn: meta.isbn ?? null, title: meta.title, subtitle: meta.subtitle ?? null, localized_title: meta.localized_title,
      author: meta.author ?? null, publisher: meta.publisher ?? null, language: meta.language, target_age: meta.target_age, grade_group: meta.grade_group,
      trim: { preset: meta.trim_size.preset, ...(meta.trim_size.preset === 'Custom' ? { width_mm: meta.trim_size.width_mm, height_mm: meta.trim_size.height_mm } : {}) },
      page_count: ed['full-colour'].page_count,
      editions: ['full-colour', 'ink-saving'].map((e) => ({ edition: e, file: `${jobId}.${e}.pdf`, sha256: ed[e].pdf_sha256, bytes: (e === 'full-colour' ? fc : ink).bytes.length, page_count: ed[e].page_count, color_mode: e === 'full-colour' ? 'rgb-full' : 'grayscale' })),
      sample: derivatives.sample,
      toc: book.table_of_contents.map((t) => ({ level: t.level, title: t.title })),
      theme: { theme_pack_id: manifest.versions.theme_pack_id, theme_pack_version: manifest.versions.theme_pack_version, theme_hash: manifest.versions.theme_hash },
      lineage: { dataset_hash: manifest.versions.dataset_hash, composed_hash: manifest.versions.composed_hash, rendered_hash: manifest.versions.rendered_hash, request_fingerprint: fingerprints.request, build_fingerprint: fingerprints.build },
      qa: { gate_status: report.summary.gate_status, checked_at: report.checked_at, report_sha256: sha256Hex(files.find((f) => f.name.endsWith('.qa-report.json')).bytes), stress_profile: report.stress_profile, warnings: report.summary.total_warnings },
      published_at: approvedAt,
      storefront: {
        r2: { objects: { 'full-colour': r2('full-colour'), 'ink-saving': r2('ink-saving'), sample: r2('sample'), metadata: `${config.policy.release.r2_key_prefix}/${sku}/${jobId}/book-metadata.json` } },
        d1: { table: 'books', row: { sku, job_id: jobId, title: meta.title, author: meta.author ?? null, language: meta.language, grade_group: meta.grade_group, trim: meta.trim_size.preset,
          page_count: ed['full-colour'].page_count, full_colour_key: r2('full-colour'), ink_saving_key: r2('ink-saving'), sample_key: r2('sample'), sha256_full_colour: ed['full-colour'].pdf_sha256, published_at: approvedAt } },
      },
    };
    const bm = Buffer.from(JSON.stringify(bookMeta, null, 2) + '\n');
    files.push({ name: `${jobId}.book-metadata.json`, bytes: bm, sha256: sha256Hex(bm), governed: false });
    derivatives.book_metadata = { file: `${jobId}.book-metadata.json`, sha256: sha256Hex(bm) };
  }

  // 3. Release record (9th governed artifact).
  // GOV-AMEND-001: force 'verification' channel whenever upstream reference test doubles produced the build.
  const rawDoc = JSON.parse(files.find((f) => f.name.endsWith('.raw-extracted.json')).bytes.toString('utf8'));
  const isVerification = Boolean(rawDoc?.extraction_engine?.name?.includes('TEST DOUBLE'));
  const effectiveChannel = isVerification ? 'verification' : config.policy.release.channel;
  const release = {
    release_version: '1.0.0', job_id: jobId, release_channel: effectiveChannel, bundle_profile: profile,
    schema_mode: schemas.mode, schema_compat_patches: schemas.compatApplied,
    book: { title: meta.title, subtitle: meta.subtitle ?? null, author: meta.author ?? null, publisher: meta.publisher ?? null, sku: meta.sku, isbn: meta.isbn ?? null, language: meta.language, grade_group: meta.grade_group, trim: meta.trim_size },
    editions: Object.fromEntries(['full-colour', 'ink-saving'].map((e) => [e, { file: `${jobId}.${e}.pdf`, sha256: ed[e].pdf_sha256, page_count: ed[e].page_count }])),
    qa_gate: { report: `${jobId}.qa-report.json`, report_sha256: sha256Hex(files.find((f) => f.name.endsWith('.qa-report.json')).bytes), gate_status: report.summary.gate_status, checked_at: report.checked_at,
      release_approved: report.signoff.release_approved, approved_by: report.signoff.approved_by, approved_at: report.signoff.approved_at, stress_profile: report.stress_profile, total_warnings: report.summary.total_warnings },
    approval_timestamp: report.signoff.approved_at,
    versions: manifest.versions,
    fingerprints: { request: fingerprints.request, build: fingerprints.build, components: fingerprints.components },
    artifacts: files.map((f) => ({ name: f.name, sha256: f.sha256, bytes: f.bytes.length, governed: f.governed })),
    storefront_derivatives: derivatives,
    revision: { supersedes_job_id: fingerprints.supersedes ?? null, dataset_reference: manifest.versions.dataset_hash },
    published_by: 'AGENT_05', published_at: approvedAt,
  };
  const relBytes = Buffer.from(JSON.stringify(release, null, 2) + '\n');
  files.push({ name: `${jobId}.release.json`, bytes: relBytes, sha256: sha256Hex(relBytes), governed: true });

  // 4. Promote every file atomically, re-read and verify.
  const written = [];
  for (const f of files) {
    const res = await storage.writeAtomic(join(outDir, f.name), f.bytes);
    const back = sha256Hex(await storage.readBytes(join(outDir, f.name)));
    if (back !== f.sha256) throw new BusError('E805', `outbox verification failed for ${f.name}`);
    written.push({ ...f, id: res.id, rel: `${jobId}/${f.name}` });
  }
  const governedCount = written.filter((f) => f.governed).length;
  if (governedCount !== 9) throw new BusError('E805', `release bundle has ${governedCount} governed artifacts (expected 9)`);
  // 5. Atomic release seal via publish.mjs: verify all outbox artifact digests against release.json,
  //    write S-01 per-job bundle seal, and write/sync {job_id}.publish.complete.json strictly LAST.
  const sentinel = await sealOutboxRelease({
    storage,
    jobId,
    written,
    releaseSha256: sha256Hex(relBytes),
    profile,
    governedCount,
    writtenAt: clock.iso(),
    syncHook,
  });
  return { release, written, sentinel: sentinel.doc, outDir, approvedAt, publishSeal: sentinel };
}

export { isoSeconds, basename, BUS, sealOutboxRelease, verifyOutboxRelease };
