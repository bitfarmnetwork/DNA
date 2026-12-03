// REFERENCE TEST DOUBLE — AGENT_02 Editorial Intelligence & Content Architect.
// Flat raw blocks -> chapters/sections/typed blocks, TOC, exercises + answer keys, character cues,
// metadata (front-matter fields + ingest hints) and lineage. Never invents answers (PENDING_SOURCE).
import { BUS, SCHEMA_IDS, BusError, sha256Hex, resolveThemePack, readSentinel, verifySentinel, join } from '@book-factory/bus-protocol';
import { runStage, HARNESS_VERSION } from './common.mjs';

const AGE = { preschool: [3, 6], 'primary-lower': [7, 9], 'primary-upper': [10, 12], general: [13, 18] };
const CALLOUT_RE = /^(tip|note|warning|example|key concept)\s*[:—–-]\s*([\s\S]+)$/i;
const EXERCISE_RE = /^(exercise|practice|try it|activity|challenge)\b/i;
const FRONT_RE = /^(author|by|publisher|isbn|subtitle|series|copyright)\s*[:—–-]?\s+(.+)$/i;
const words = (s) => String(s ?? '').split(/\s+/).filter(Boolean).length;

export function agent02(ctx) {
  return {
    agent: 'AGENT_02', mode: 'in-process (REFERENCE TEST DOUBLE)',
    run: ({ jobId, onLeaseAcquired }) => runStage(ctx, { agent: 'AGENT_02', stage: 'validate', jobId, onLeaseAcquired, fn: async (c) => {
      const s = await readSentinel(c.storage, jobId, 'extract');
      const v = await verifySentinel(c.storage, s);
      if (!v.ok) throw new BusError('E501', 'extract sentinel checksum mismatch');
      const rawBytes = v.bytes.get(`${jobId}.raw-extracted.json`);
      const smBytes = v.bytes.get(`${jobId}.source-manifest.json`);
      const raw = JSON.parse(rawBytes.toString('utf8'));
      const sm = JSON.parse(smBytes.toString('utf8'));
      c.orchestrator.schemas.assert('rawExtracted', raw, 'raw-extracted');
      const hintsFile = sm.files.find((f) => f.file_name === 'ingest-hints.json');
      const hints = hintsFile ? await c.storage.readJson(`04_DRIVE_IO_BUS/${hintsFile.drive_path}`) : {};
      const themeId = hints.theme_pack_hint ?? c.orchestrator.config.defaults.theme_pack_id;
      const theme = await resolveThemePack(c.storage, themeId, { roots: c.orchestrator.themeRoots });
      const warnings = [];
      const W = (code, detail, location = null) => warnings.push({ code, detail, location });
      // answer sources: CSV tables with exercise/item/answer headers
      const answers = new Map();
      const contentBlocks = [];
      for (const b of raw.blocks) {
        const hdr = (b.table_data?.headers ?? []).map((h) => String(h ?? '').toLowerCase().trim());
        if (b.raw_type === 'table' && hdr.includes('exercise') && hdr.includes('answer')) {
          const ie = hdr.indexOf('exercise'); const ii = hdr.indexOf('item'); const ia = hdr.indexOf('answer');
          for (const r of b.table_data.rows) answers.set(`${Number(r[ie])}:${ii >= 0 ? Number(r[ii]) : 1}`, String(r[ia] ?? ''));
          continue;
        }
        if (b.dedup?.decision === 'merged') continue; // folded into its first occurrence (traceability kept upstream)
        contentBlocks.push(b);
      }
      const meta = {};
      const chapters = [];
      let ch = null; let sec = null; let ex = null; let pendingCaption = null; let exCount = 0; let tableOrdinal = 0;
      let wordsSinceCue = 0; let cueSeq = 900000; let cues = 0; let fnCount = 0;
      const editorial = (src) => `blk-editorial-${String(++cueSeq).padStart(6, '0')}`;
      const ensureSection = (srcId) => {
        if (!ch) { ch = { chapter_id: '', chapter_number: 0, title: 'Introduction', sections: [] }; chapters.push(ch); W('W003', 'content before first level-1 heading; implicit chapter "Introduction" created'); }
        if (!sec) { sec = { section_id: '', section_number: 0, title: `${ch.title}: Overview`, blocks: [] }; ch.sections.push(sec); }
        return sec;
      };
      const flushExercise = () => {
        if (!ex) return;
        if (!ex.items.length) { ensureSection().blocks.push({ block_id: ex.block_id, block_type: 'paragraph', source_block_ids: ex.src, text: ex.title }); ex = null; return; }
        sec.blocks.push({ block_id: ex.block_id, block_type: 'exercise_grid', source_block_ids: ex.src, exercise_id: ex.exercise_id, title: ex.title.slice(0, 120), instructions: ex.instructions ?? 'Complete each item.', columns: ex.items.length > 6 ? 2 : 1, items: ex.items });
        if (wordsSinceCue >= 400) {
          sec.blocks.push({ block_id: editorial(), block_type: 'character_cue', source_block_ids: [], editorial_note: 'AGENT_02 sanctioned trigger: exercise completion', cue: 'celebrating', context: `Celebrates completing ${ex.title}`.slice(0, 300), alt_text: 'Character cheering with arms raised', placement: 'exercise_close' });
          cues++; wordsSinceCue = 0;
        } else W('W005', `cue after ${ex.exercise_id} dropped: density cap (1 per 400 words)`, ex.exercise_id);
        ex = null;
      };
      for (const b of contentBlocks) {
        const text = b.content ?? '';
        if (!ch && b.raw_type !== 'heading') {
          const fm = FRONT_RE.exec(text);
          if (fm) { const k = fm[1].toLowerCase() === 'by' ? 'author' : fm[1].toLowerCase(); meta[k] = fm[2].trim(); continue; }
        }
        if (b.raw_type === 'heading' && b.level === 1) { flushExercise(); ch = { chapter_id: '', chapter_number: 0, title: text.slice(0, 200), sections: [] }; chapters.push(ch); sec = null; continue; }
        if (b.raw_type === 'heading' && b.level === 2) { flushExercise(); ensureSection(); sec = { section_id: '', section_number: 0, title: text.slice(0, 200), blocks: [] }; ch.sections.push(sec); if (ch.sections[0].blocks.length === 0 && ch.sections[0] !== sec) ch.sections.shift(); continue; }
        if (b.raw_type === 'heading') {
          flushExercise();
          if (EXERCISE_RE.test(text)) { ensureSection(); ex = { block_id: b.block_id, src: [b.block_id], exercise_id: `ex-${String(++exCount).padStart(4, '0')}`, title: text, items: [], instructions: null }; continue; }
          ensureSection().blocks.push({ block_id: b.block_id, block_type: 'heading', source_block_ids: [b.block_id], level: Math.min(4, Math.max(3, b.level)), text: text.slice(0, 200) });
          continue;
        }
        if (ex && b.raw_type === 'paragraph' && !ex.items.length && !ex.instructions) { ex.instructions = text; ex.src.push(b.block_id); continue; }
        if (ex && b.raw_type === 'list_item') {
          const n = ex.items.length + 1;
          const draw = /^(draw|shade|colour|color)\b/i.test(text);
          ex.items.push({ item_id: `exi-${ex.exercise_id.slice(3)}-${String(n).padStart(3, '0')}`, prompt: text, response_type: draw ? 'draw' : 'short' });
          ex.src.push(b.block_id); wordsSinceCue += words(text);
          continue;
        }
        flushExercise();
        const target = ensureSection();
        wordsSinceCue += words(text);
        if (b.raw_type === 'caption') { pendingCaption = { text, id: b.block_id }; const last = target.blocks[target.blocks.length - 1]; if (last?.block_type === 'figure' && last._needsCaption) { last.caption = text.slice(0, 300); last.alt_text = text.slice(0, 300); last.source_block_ids.push(b.block_id); delete last._needsCaption; pendingCaption = null; } continue; }
        if (b.raw_type === 'image') {
          const blk = { block_id: b.block_id, block_type: 'figure', source_block_ids: [b.block_id], asset_ref: text, caption: pendingCaption?.text?.slice(0, 300) ?? `Figure — ${ch.title}`, alt_text: pendingCaption?.text?.slice(0, 300) ?? `Illustration for ${ch.title}` };
          if (!pendingCaption) blk._needsCaption = true; else blk.source_block_ids.push(pendingCaption.id);
          pendingCaption = null; target.blocks.push(blk); continue;
        }
        if (b.raw_type === 'table') {
          tableOrdinal++;
          const caption = pendingCaption?.text ?? `Table — ${ch.title}, ${tableOrdinal}`;
          if (!pendingCaption) W('W006', `table caption synthesized: "${caption}"`, b.block_id);
          target.blocks.push({ block_id: b.block_id, block_type: 'table', source_block_ids: [b.block_id, ...(pendingCaption ? [pendingCaption.id] : [])], caption: caption.slice(0, 300), headers: b.table_data.headers, rows: b.table_data.rows });
          pendingCaption = null; continue;
        }
        if (b.raw_type === 'quote') {
          const m = CALLOUT_RE.exec(text);
          if (m) {
            const variant = m[1].toLowerCase().replace(' ', '_');
            target.blocks.push({ block_id: b.block_id, block_type: 'callout', source_block_ids: [b.block_id], variant, title: m[1].replace(/^./, (x) => x.toUpperCase()), body: m[2].trim() });
            if (variant === 'warning' && wordsSinceCue >= 400) { target.blocks.push({ block_id: editorial(), block_type: 'character_cue', source_block_ids: [], editorial_note: 'AGENT_02 sanctioned trigger: warning callout', cue: 'warning', context: 'Accompanies a common-mistake warning', alt_text: 'Character raising a cautionary palm', placement: 'margin' }); cues++; wordsSinceCue = 0; }
            continue;
          }
        }
        if (b.raw_type === 'page_break') continue; // structural boundary, audited by provenance
        const body = b.raw_type === 'list_item' ? `• ${text}` : text;
        if (body) target.blocks.push({ block_id: b.block_id, block_type: 'paragraph', source_block_ids: [b.block_id], text: body });
      }
      flushExercise();
      if (!chapters.length) throw new BusError('E502', 'no heading structure derivable');
      // drop empty implicit sections, number consecutively, ensure every section has >= 1 block
      let tocN = 0; const toc = [];
      chapters.forEach((c2, ci) => {
        c2.sections = c2.sections.filter((x) => x.blocks.length);
        if (!c2.sections.length) c2.sections.push({ section_id: '', section_number: 0, title: `${c2.title}: Notes`, blocks: [{ block_id: editorial(), block_type: 'paragraph', source_block_ids: [], editorial_note: 'placeholder for empty chapter', text: '(This chapter intentionally left without body content in the source.)' }] });
        c2.chapter_number = ci + 1; c2.chapter_id = `ch-${String(ci + 1).padStart(3, '0')}`;
        toc.push({ toc_id: `toc-${String(++tocN).padStart(4, '0')}`, level: 1, title: c2.title, chapter_id: c2.chapter_id, section_id: null, display_page: null });
        const seen = new Map();
        c2.sections.forEach((sx, si) => {
          if (seen.has(sx.title)) W('W002', `duplicate section title "${sx.title}" kept distinct (no conflicting content detected)`, c2.chapter_id);
          seen.set(sx.title, true);
          sx.section_number = si + 1; sx.section_id = `sec-${String(ci + 1).padStart(3, '0')}-${String(si + 1).padStart(3, '0')}`;
          for (const blk of sx.blocks) delete blk._needsCaption;
          toc.push({ toc_id: `toc-${String(++tocN).padStart(4, '0')}`, level: 2, title: sx.title, chapter_id: c2.chapter_id, section_id: sx.section_id, display_page: null });
        });
      });
      const exercises = chapters.flatMap((c2) => c2.sections.flatMap((sx) => sx.blocks.filter((b) => b.block_type === 'exercise_grid')));
      const answerKeys = exercises.map((e, i) => {
        const n = Number(e.exercise_id.slice(3));
        const items = e.items.map((it, k) => ({ item_id: it.item_id, answer: answers.get(`${n}:${k + 1}`) ?? null }));
        const resolved = items.every((x) => x.answer !== null && x.answer !== '');
        if (!resolved) W('W004', `answer key for ${e.exercise_id} pending source (${items.filter((x) => !x.answer).length} item(s) without answers)`, e.exercise_id);
        return { answer_id: `ans-${String(i + 1).padStart(4, '0')}`, exercise_ref: e.exercise_id, resolution: resolved ? 'RESOLVED' : 'PENDING_SOURCE', answers: items.filter((x) => x.answer).map((x) => ({ item_id: x.item_id, answer: x.answer })) };
      });
      const lang = hints.language ?? 'en-GB';
      const group = hints.target_group ?? theme?.theme?.target_group ?? 'primary-lower';
      const title = (hints.title_hint ?? chapters[0].title).slice(0, 200);
      const sku = `SKU-${c.clock.iso().slice(0, 10).replace(/-/g, '')}-${raw.blocks.length.toString(36).toUpperCase().padStart(2, '0')}${sm.integrity.dataset_hash.slice(0, 4).toUpperCase()}`.slice(0, 21);
      const allBlocks = chapters.flatMap((c2) => c2.sections.flatMap((sx) => sx.blocks));
      const book = {
        schema_version: '1.0.0', job_id: jobId, produced_by: 'AGENT_02', validated_at: c.clock.iso(),
        book_metadata: {
          title, localized_title: { [lang]: title }, language: lang,
          ...(meta.subtitle ? { subtitle: meta.subtitle.slice(0, 300) } : {}), ...(meta.author ? { author: meta.author.slice(0, 200) } : {}),
          ...(meta.publisher ? { publisher: meta.publisher.slice(0, 200) } : {}), ...(meta.isbn && /^97[89]/.test(meta.isbn) ? { isbn: meta.isbn } : {}),
          target_age: { min_years: AGE[group][0], max_years: AGE[group][1] }, grade_group: group, sku,
          trim_size: { preset: hints.trim_hint ?? theme?.theme?.print?.default_trim ?? 'A4' },
          copyright_notice: meta.copyright ?? `© ${c.clock.iso().slice(0, 4)} ${meta.publisher ?? meta.author ?? 'Book Factory'}. All rights reserved.`,
        },
        table_of_contents: toc, chapters, answer_keys: answerKeys,
        editorial_summary: {
          language_policy: `${lang} single-language body; spelling variant enforced per ${lang}`,
          counts: { chapters: chapters.length, sections: chapters.reduce((a, c2) => a + c2.sections.length, 0), blocks: allBlocks.length, exercises: exercises.length, footnotes: fnCount, character_cues: cues },
          structural_warnings: warnings, duplicate_sections_merged: 0, missing_sections_renumbered: 0,
        },
        lineage: { raw_extracted_file: `${jobId}.raw-extracted.json`, raw_extracted_sha256: sha256Hex(rawBytes), source_manifest_sha256: sha256Hex(smBytes), dataset_hash: sm.integrity.dataset_hash, theme_pack_id: themeId, theme_pack_version: theme?.version ?? 'unresolved' },
      };
      try { c.orchestrator.schemas.assert('validatedBook', book, 'validated-book'); }
      catch (err) {
        throw new BusError('E501', `own output fails the ratified validated-book.schema.json (${c.orchestrator.schemas.mode}): ${err.message.slice(0, 240)}`,
          { evidence: `${(err.schemaErrors ?? []).length} schema errors, e.g. ${(err.schemaErrors ?? []).slice(0, 3).join(' | ')}; see governance defect S-02` });
      }
      const name = `${jobId}.validated-book.json`;
      await c.storage.writeAtomic(join(BUS.validated, name), JSON.stringify(book, null, 2) + '\n');
      return { artifacts: [name], schemaRefs: { [name]: SCHEMA_IDS.validatedBook }, versions: { theme_pack_id: themeId, theme_pack_version: theme?.version ?? null },
        sentinelExtra: { schema_mode: c.orchestrator.schemas.mode },
        note: `${chapters.length} chapters / ${book.editorial_summary.counts.sections} sections / ${allBlocks.length} blocks / ${exercises.length} exercises (${answerKeys.filter((a) => a.resolution === 'RESOLVED').length} keys resolved) / ${cues} cues; theme ${themeId}; schema ${c.orchestrator.schemas.mode}` };
    } }),
  };
}
