// Core AGENT_02 editorial structuring, language/section consistency, footnotes, exercises & cues.
import {
  BUS, PACKAGE_DIR, SCHEMA_IDS, THEME_PACKS_DIR, BusError, deleteOwnArtifacts, readSentinel, resolveThemePack,
  severityOf, sha256Hex, verifySentinel, writeSentinel, join,
} from '@book-factory/bus-protocol';

export const EDITORIAL_ENGINE = '@book-factory/tray1-editorial';
export const EDITORIAL_VERSION = '1.0.0';

const AGE_MAP = {
  preschool: [3, 6],
  'primary-lower': [7, 9],
  'primary-upper': [10, 12],
  general: [13, 18],
};

const CALLOUT_RE = /^(tip|note|warning|example|key concept)\s*[:—–-]\s*([\s\S]+)$/i;
const EXERCISE_RE = /^(exercise|practice|try it|activity|challenge|quiz|workout)\b/i;
const FRONT_RE = /^(author|by|publisher|isbn|subtitle|series|copyright)\s*[:—–-]?\s+(.+)$/i;
const FN_DEF_RE = /^\[\^([^\]]+)\]:\s*([\s\S]+)$/;
const INLINE_FN_RE = /\[\^([^\]]+)\]/g;
const CHOICE_SPLIT_RE = /\s*(?:^|\n|\s{2,})([A-D])[).]\s+/g;

// US -> UK spelling pairs for en-GB enforcement (and inverse for en-US)
const US_TO_UK = [
  [/\bcolors\b/gi, 'colours'], [/\bcolor\b/gi, 'colour'], [/\bcolored\b/gi, 'coloured'], [/\bcoloring\b/gi, 'colouring'],
  [/\bcenters\b/gi, 'centres'], [/\bcenter\b/gi, 'centre'], [/\bcentered\b/gi, 'centred'],
  [/\bmeters\b/gi, 'metres'], [/\bmeter\b/gi, 'metre'], [/\bkilometers\b/gi, 'kilometres'], [/\bcentimeters\b/gi, 'centimetres'],
  [/\bliters\b/gi, 'litres'], [/\bliter\b/gi, 'litre'],
  [/\borganize\b/gi, 'organise'], [/\borganized\b/gi, 'organised'], [/\borganizing\b/gi, 'organising'],
  [/\brecognize\b/gi, 'recognise'], [/\brecognized\b/gi, 'recognised'],
  [/\banalyze\b/gi, 'analyse'], [/\banalyzed\b/gi, 'analysed'],
  [/\bsummarize\b/gi, 'summarise'], [/\blabeled\b/gi, 'labelled'], [/\bmodeling\b/gi, 'modelling'],
];

function matchCase(replacement, original) {
  if (original === original.toUpperCase()) return replacement.toUpperCase();
  if (original[0] === original[0].toUpperCase()) return replacement[0].toUpperCase() + replacement.slice(1);
  return replacement;
}

export function enforceLanguageVariant(text, language) {
  if (!text || !language.startsWith('en')) return { text, replacements: 0 };
  let out = text;
  let replacements = 0;
  if (language === 'en-GB') {
    for (const [usRe, ukWord] of US_TO_UK) {
      out = out.replace(usRe, (m) => { replacements++; return matchCase(ukWord, m); });
    }
  } else if (language === 'en-US') {
    for (const [, ukWord] of US_TO_UK) {
      const ukRe = new RegExp(`\\b${ukWord}\\b`, 'gi');
      // Derive US base from US_TO_UK source pattern
      const usWord = US_TO_UK.find(([, w]) => w === ukWord)[0].source.replace(/^\\b|\\b$/g, '');
      out = out.replace(ukRe, (m) => { replacements++; return matchCase(usWord, m); });
    }
  }
  return { text: out, replacements };
}

export function checkLanguageMixture(text, language) {
  const letters = [...String(text ?? '')].filter((ch) => /\p{L}/u.test(ch));
  if (letters.length < 40) return;
  if (language.startsWith('en') || language.startsWith('fr') || language.startsWith('de') || language.startsWith('es') || language.startsWith('ms')) {
    const nonLatin = letters.filter((ch) => !/\p{Script=Latin}|\p{Script=Common}|\p{Script=Inherited}/u.test(ch)).length;
    if (nonLatin / letters.length > 0.35) {
      throw new BusError('E505', `irreconcilable language/script mixture (${Math.round((nonLatin / letters.length) * 100)}% non-Latin characters in ${language} manuscript)`);
    }
  }
}

const wordCount = (s) => String(s ?? '').split(/\s+/).filter(Boolean).length;

function classifyExerciseItem(promptText, itemId) {
  const choices = [];
  let lastIdx = 0;
  const matches = [...promptText.matchAll(/\b([A-D])[).]\s+([^A-D]+?)(?=\s+[A-D][).]\s+|$)/g)];
  if (matches.length >= 2) {
    const stem = promptText.slice(0, matches[0].index).trim() || promptText;
    for (const m of matches) choices.push(`${m[1]}) ${m[2].trim()}`);
    lastIdx = matches.length;
    if (lastIdx >= 2 && choices.length <= 8) {
      return { item_id: itemId, prompt: stem, response_type: 'choice', options: choices };
    }
  }
  if (/^(draw|shade|colour|color|sketch|illustrate|diagram)\b/i.test(promptText)) {
    return { item_id: itemId, prompt: promptText, response_type: 'draw' };
  }
  if (/^(explain|describe|justify|write a paragraph|discuss)\b/i.test(promptText)) {
    return { item_id: itemId, prompt: promptText, response_type: 'long' };
  }
  if (/^(calculate|compute|evaluate|how many|find the value)\b/i.test(promptText)) {
    return { item_id: itemId, prompt: promptText, response_type: 'number' };
  }
  return { item_id: itemId, prompt: promptText, response_type: 'short' };
}

/**
 * Transform 02_STAGE_EXTRACTED outputs into 03_STAGE_VALIDATED/{jobId}.validated-book.json + sentinel.
 */
export async function runEditorial({
  storage, schemas, clock, jobId, themeRoots = [THEME_PACKS_DIR], defaultThemeId = 'theme-template-neutral', logger = null,
}) {
  const extractSentinel = await readSentinel(storage, jobId, 'extract');
  if (!extractSentinel) throw new BusError('E501', `missing extract sentinel for ${jobId}`);
  const ver = await verifySentinel(storage, extractSentinel);
  if (!ver.ok) {
    throw new BusError('E501', `extract sentinel checksum mismatch (${[...ver.missing, ...ver.mismatched.map((x) => x.name)].join(', ')})`);
  }

  const rawBytes = ver.bytes.get(`${jobId}.raw-extracted.json`);
  const smBytes = ver.bytes.get(`${jobId}.source-manifest.json`);
  if (!rawBytes || !smBytes) throw new BusError('E501', 'missing raw-extracted.json or source-manifest.json in verified stage');

  const raw = JSON.parse(rawBytes.toString('utf8'));
  const sm = JSON.parse(smBytes.toString('utf8'));
  try {
    schemas.assert('rawExtracted', raw, 'raw-extracted.json');
    schemas.assert('sourceManifest', sm, 'source-manifest.json');
  } catch (err) {
    throw new BusError('E501', `upstream raw-extracted schema validation failed: ${err.message}`);
  }

  await deleteOwnArtifacts(storage, BUS.validated, jobId);

  const hintsFile = sm.files.find((f) => f.file_name === 'ingest-hints.json');
  const hints = hintsFile ? await storage.readJson(`04_DRIVE_IO_BUS/${hintsFile.drive_path}`) : {};
  const lang = hints.language ?? 'en-GB';
  const themeId = hints.theme_pack_hint ?? defaultThemeId;
  const theme = await resolveThemePack(storage, themeId, { roots: themeRoots });
  const allowedCues = new Set(Object.keys(theme?.theme?.character_library ?? {
    happy: 1, thinking: 1, celebrating: 1, explaining: 1, warning: 1, badge_star: 1,
  }));

  const registeredAssets = new Set();
  for (const f of sm.files) {
    for (const a of f.extracted_assets ?? []) registeredAssets.add(a.asset_path);
  }

  const warnings = [];
  const W = (code, detail, location = null) => warnings.push({ code, detail, location });

  // Collect answer tables (CSV/XLSX) and footnote definitions first; filter exact-merged duplicates
  const answersMap = new Map(); // "exNum:itemNum" -> answer string
  const rawFootnotes = new Map(); // raw key -> { text, block_id }
  const stream = [];

  for (const b of raw.blocks) {
    if (b.dedup?.decision === 'merged') continue;
    if (b.raw_type === 'footnote_ref' && b.content) {
      const m = FN_DEF_RE.exec(b.content.trim());
      if (m) rawFootnotes.set(m[1].trim(), { text: m[2].trim(), block_id: b.block_id });
      else rawFootnotes.set(String(rawFootnotes.size + 1), { text: b.content.trim(), block_id: b.block_id });
      continue;
    }
    const hdr = (b.table_data?.headers ?? []).map((h) => String(h ?? '').toLowerCase().trim());
    if (b.raw_type === 'table' && hdr.includes('exercise') && hdr.includes('answer')) {
      const ie = hdr.indexOf('exercise');
      const ii = hdr.indexOf('item');
      const ia = hdr.indexOf('answer');
      for (const r of b.table_data.rows) {
        const exNum = Number(String(r[ie] ?? '').replace(/\D+/g, ''));
        const itNum = ii >= 0 ? Number(String(r[ii] ?? '').replace(/\D+/g, '')) : 1;
        if (exNum > 0 && itNum > 0) answersMap.set(`${exNum}:${itNum}`, String(r[ia] ?? '').trim());
      }
      continue;
    }
    stream.push(b);
  }

  // Language mixture check across full body text
  checkLanguageMixture(stream.map((b) => b.content ?? '').join('\n'), lang);

  // Heading tier normalization (§3.1): if no level-1 headings exist, promote topmost heading tier or derive from page_break
  const headingBlocks = stream.filter((b) => b.raw_type === 'heading');
  let levelShift = 0;
  if (headingBlocks.length > 0) {
    const minLevel = Math.min(...headingBlocks.map((b) => b.level ?? 1));
    if (minLevel > 1) {
      levelShift = minLevel - 1;
      W('W003', `no level-1 headings in source; promoted topmost heading tier (H${minLevel} -> chapter H1)`);
    }
  } else if (stream.some((b) => b.raw_type === 'page_break') && stream.some((b) => (b.content ?? '').trim())) {
    // Derive chapters from explicit page_break boundaries when no headings exist
    W('W003', 'no headings in source; derived chapters from explicit page_break boundaries');
    let autoCh = 1;
    const derived = [{ block_id: 'blk-editorial-900000', raw_type: 'heading', level: 1, content: hints.title_hint ?? 'Part 1' }];
    for (const b of stream) {
      if (b.raw_type === 'page_break') {
        autoCh++;
        derived.push({ block_id: `blk-editorial-${900000 + autoCh}`, raw_type: 'heading', level: 1, content: `Part ${autoCh}` });
      } else {
        derived.push(b);
      }
    }
    stream.length = 0;
    stream.push(...derived);
  }

  const meta = {};
  const chapters = [];
  let ch = null;
  let sec = null;
  let ex = null;
  let pendingCaption = null;
  let exCount = 0;
  let tableOrdinal = 0;
  let wordsSinceCue = 0;
  let editorialSeq = 900100;
  let cueCount = 0;
  let spellingFixes = 0;
  let lastHeadingLevel = 1;

  // Footnote pairing state
  const pairedFootnotes = new Map(); // rawKey -> { fnId, marker, text, srcId, emitted }
  let fnSeq = 0;
  let unresolvedFootnotes = 0;

  const nextEditorialId = () => `blk-editorial-${String(++editorialSeq).padStart(6, '0')}`;
  const normBody = (s, isCode = false) => {
    if (isCode || !s) return s;
    const r = enforceLanguageVariant(s, lang);
    spellingFixes += r.replacements;
    return r.text;
  };

  const maybeInsertCue = (targetSec, cueKey, context, altText, placement, triggerLabel) => {
    if (!allowedCues.has(cueKey)) return;
    if (wordsSinceCue < 400) {
      W('W005', `character_cue (${cueKey}) at ${triggerLabel} dropped: density cap (<= 1 per 400 words)`, targetSec.title);
      return;
    }
    targetSec.blocks.push({
      block_id: nextEditorialId(),
      block_type: 'character_cue',
      source_block_ids: [],
      editorial_note: `AGENT_02 sanctioned trigger: ${triggerLabel}`,
      cue: cueKey,
      context: context.slice(0, 300),
      alt_text: altText.slice(0, 300),
      placement,
    });
    cueCount++;
    wordsSinceCue = 0;
  };

  const ensureSection = () => {
    if (!ch) {
      ch = { chapter_id: '', chapter_number: 0, title: 'Introduction', sections: [] };
      chapters.push(ch);
      W('W003', 'body content appeared before first level-1 heading; created implicit chapter "Introduction"');
    }
    if (!sec) {
      sec = { section_id: '', section_number: 0, title: `${ch.title}: Overview`, blocks: [], _implicit: true };
      ch.sections.push(sec);
    }
    return sec;
  };

  const flushExercise = () => {
    if (!ex) return;
    const targetSec = ensureSection();
    if (!ex.items.length) {
      targetSec.blocks.push({ block_id: ex.block_id, block_type: 'paragraph', source_block_ids: ex.src, text: normBody(ex.title) });
      ex = null;
      return;
    }
    targetSec.blocks.push({
      block_id: ex.block_id,
      block_type: 'exercise_grid',
      source_block_ids: ex.src,
      exercise_id: ex.exercise_id,
      title: normBody(ex.title).slice(0, 120),
      instructions: normBody(ex.instructions ?? 'Complete each item.'),
      columns: ex.items.length > 6 ? 2 : 1,
      items: ex.items,
    });
    maybeInsertCue(targetSec, 'celebrating', `Celebrates completing ${ex.title}`, 'Character cheering with arms raised', 'exercise_close', `exercise ${ex.exercise_id}`);
    ex = null;
  };

  const resolveParagraphFootnotes = (rawText, targetSec) => {
    const refs = [];
    const pendingFootnoteBlocks = [];
    const cleaned = rawText.replace(INLINE_FN_RE, (_, rawKey) => {
      const key = rawKey.trim();
      let entry = pairedFootnotes.get(key);
      if (!entry) {
        const def = rawFootnotes.get(key);
        if (!def) {
          unresolvedFootnotes++;
          const fnNum = ++fnSeq;
          const fnId = `fn-${String(fnNum).padStart(4, '0')}`;
          entry = { fnId, marker: String(fnNum), text: `[Editorial note: footnote ${key} referenced in source without matching body.]`, srcId: null, emitted: false };
          W('W008', `orphan footnote reference [^${key}] repaired with placeholder note`, fnId);
        } else {
          const fnNum = ++fnSeq;
          const fnId = `fn-${String(fnNum).padStart(4, '0')}`;
          entry = { fnId, marker: String(fnNum), text: normBody(def.text), srcId: def.block_id, emitted: false };
        }
        pairedFootnotes.set(key, entry);
      }
      refs.push(entry.fnId);
      if (!entry.emitted) {
        entry.emitted = true;
        pendingFootnoteBlocks.push({
          block_id: entry.srcId ?? nextEditorialId(),
          block_type: 'footnote',
          source_block_ids: entry.srcId ? [entry.srcId] : [],
          ...(entry.srcId ? {} : { editorial_note: 'repaired orphan footnote body' }),
          footnote_id: entry.fnId,
          marker: entry.marker,
          text: entry.text,
        });
      }
      return '';
    }).replace(/\s+([,.;:!?])/g, '$1').trim();

    return { text: cleaned || rawText, refs: [...new Set(refs)], pendingFootnoteBlocks, targetSec };
  };

  for (const b of stream) {
    const rawText = b.content ?? '';

    // Pre-chapter front-matter key-value metadata lines
    if (!ch && b.raw_type !== 'heading') {
      const fm = FRONT_RE.exec(rawText);
      if (fm) {
        const key = fm[1].toLowerCase() === 'by' ? 'author' : fm[1].toLowerCase();
        meta[key] = fm[2].trim();
        continue;
      }
    }

    if (b.raw_type === 'heading') {
      const effLevel = Math.max(1, (b.level ?? 1) - levelShift);
      if (effLevel === 1) {
        flushExercise();
        ch = { chapter_id: '', chapter_number: 0, title: normBody(rawText).slice(0, 200), sections: [] };
        chapters.push(ch);
        sec = null;
        lastHeadingLevel = 1;
        continue;
      }
      if (effLevel === 2) {
        flushExercise();
        ensureSection();
        sec = { section_id: '', section_number: 0, title: normBody(rawText).slice(0, 200), blocks: [] };
        ch.sections.push(sec);
        if (ch.sections[0]._implicit && ch.sections[0].blocks.length === 0 && ch.sections[0] !== sec) {
          ch.sections.shift();
        }
        lastHeadingLevel = 2;
        continue;
      }

      // Level 3..6 headings (or exercise headings)
      flushExercise();
      if (EXERCISE_RE.test(rawText)) {
        ensureSection();
        ex = {
          block_id: b.block_id,
          src: [b.block_id],
          exercise_id: `ex-${String(++exCount).padStart(4, '0')}`,
          title: rawText,
          items: [],
          instructions: null,
        };
        continue;
      }
      let outLevel = Math.min(4, Math.max(3, effLevel));
      if (outLevel > lastHeadingLevel + 1) {
        const flattened = Math.min(4, lastHeadingLevel + 1);
        W('W003', `heading level jump H${lastHeadingLevel}->H${effLevel} flattened to H${flattened}`, b.block_id);
        outLevel = Math.max(3, flattened);
      }
      lastHeadingLevel = outLevel;
      ensureSection().blocks.push({
        block_id: b.block_id,
        block_type: 'heading',
        source_block_ids: [b.block_id],
        level: outLevel,
        text: normBody(rawText).slice(0, 200),
      });
      continue;
    }

    // Inside active exercise accumulation
    if (ex && b.raw_type === 'paragraph' && ex.items.length === 0 && !ex.instructions) {
      ex.instructions = rawText;
      ex.src.push(b.block_id);
      wordsSinceCue += wordCount(rawText);
      continue;
    }
    if (ex && b.raw_type === 'list_item') {
      const n = ex.items.length + 1;
      const itemId = `exi-${ex.exercise_id.slice(3)}-${String(n).padStart(3, '0')}`;
      ex.items.push(classifyExerciseItem(normBody(rawText), itemId));
      ex.src.push(b.block_id);
      wordsSinceCue += wordCount(rawText);
      continue;
    }

    flushExercise();
    const target = ensureSection();
    wordsSinceCue += wordCount(rawText);

    if (b.raw_type === 'caption') {
      const capText = normBody(rawText);
      pendingCaption = { text: capText, id: b.block_id };
      const prev = target.blocks[target.blocks.length - 1];
      if (prev && (prev.block_type === 'figure' || prev.block_type === 'table') && prev._needsCaption) {
        prev.caption = capText.slice(0, 300);
        if (prev.block_type === 'figure') prev.alt_text = capText.slice(0, 300);
        prev.source_block_ids.push(b.block_id);
        delete prev._needsCaption;
        pendingCaption = null;
      }
      continue;
    }

    if (b.raw_type === 'image') {
      const assetRef = rawText.startsWith('assets/') ? rawText : `assets/${rawText.replace(/^.*?\//, '')}`;
      if (registeredAssets.size > 0 && !registeredAssets.has(assetRef)) {
        W('W008', `figure ${b.block_id} references unregistered asset ${assetRef}; converted to editorial note`, b.block_id);
        target.blocks.push({
          block_id: b.block_id,
          block_type: 'paragraph',
          source_block_ids: [b.block_id],
          editorial_note: `unregistered asset ${assetRef}`,
          text: `[Illustration omitted: asset ${assetRef} not present in source manifest.]`,
        });
        continue;
      }
      const fig = {
        block_id: b.block_id,
        block_type: 'figure',
        source_block_ids: [b.block_id, ...(pendingCaption ? [pendingCaption.id] : [])],
        asset_ref: assetRef,
        caption: (pendingCaption?.text ?? `Figure — ${ch.title}`).slice(0, 300),
        alt_text: (pendingCaption?.text ?? `Illustration for ${ch.title}`).slice(0, 300),
      };
      if (!pendingCaption) fig._needsCaption = true;
      pendingCaption = null;
      target.blocks.push(fig);
      continue;
    }

    if (b.raw_type === 'table') {
      tableOrdinal++;
      const caption = pendingCaption?.text ?? `Table — ${ch.title}, ${tableOrdinal}`;
      if (!pendingCaption) W('W006', `table caption synthesized: "${caption}"`, b.block_id);
      target.blocks.push({
        block_id: b.block_id,
        block_type: 'table',
        source_block_ids: [b.block_id, ...(pendingCaption ? [pendingCaption.id] : [])],
        caption: caption.slice(0, 300),
        headers: (b.table_data.headers?.length ? b.table_data.headers : b.table_data.rows[0]).map((h) => normBody(String(h ?? ''))),
        rows: b.table_data.rows.map((r) => r.map((c) => normBody(String(c ?? '')))),
        _needsCaption: !pendingCaption,
      });
      pendingCaption = null;
      continue;
    }

    if (b.raw_type === 'quote') {
      const m = CALLOUT_RE.exec(rawText);
      if (m) {
        const variant = m[1].toLowerCase().replace(/\s+/g, '_');
        const title = m[1].replace(/^./, (x) => x.toUpperCase());
        target.blocks.push({
          block_id: b.block_id,
          block_type: 'callout',
          source_block_ids: [b.block_id],
          variant,
          title: normBody(title).slice(0, 120),
          body: normBody(m[2].trim()),
        });
        if (variant === 'warning') {
          maybeInsertCue(target, 'warning', 'Accompanies a common-mistake warning', 'Character raising a cautionary palm', 'margin', `warning callout ${b.block_id}`);
        } else if (variant === 'key_concept') {
          maybeInsertCue(target, 'explaining', `Introduces key concept in ${target.title}`, 'Character pointing at a concept board', 'inline', `key_concept ${b.block_id}`);
        }
        continue;
      }
    }

    if (b.raw_type === 'page_break') continue;

    const isCode = b.raw_type === 'code';
    const baseText = b.raw_type === 'list_item' ? `• ${normBody(rawText)}` : normBody(rawText, isCode);
    if (!baseText) continue;

    if (!isCode && INLINE_FN_RE.test(baseText)) {
      INLINE_FN_RE.lastIndex = 0;
      const fnRes = resolveParagraphFootnotes(baseText, target);
      target.blocks.push({
        block_id: b.block_id,
        block_type: 'paragraph',
        source_block_ids: [b.block_id],
        text: fnRes.text,
        ...(fnRes.refs.length ? { footnote_refs: fnRes.refs } : {}),
      });
      for (const fnb of fnRes.pendingFootnoteBlocks) target.blocks.push(fnb);
    } else {
      target.blocks.push({
        block_id: b.block_id,
        block_type: 'paragraph',
        source_block_ids: [b.block_id],
        text: baseText,
      });
    }
  }
  flushExercise();

  // Emit any orphan footnote bodies that were never referenced inline so zero footnotes are lost (§3.3)
  for (const [key, def] of rawFootnotes.entries()) {
    if (pairedFootnotes.has(key)) continue;
    unresolvedFootnotes++;
    const target = ensureSection();
    const fnNum = ++fnSeq;
    const fnId = `fn-${String(fnNum).padStart(4, '0')}`;
    target.blocks.push({
      block_id: def.block_id,
      block_type: 'footnote',
      source_block_ids: [def.block_id],
      editorial_note: `unreferenced source footnote [${key}] attached to final section`,
      footnote_id: fnId,
      marker: String(fnNum),
      text: normBody(def.text),
    });
    W('W008', `orphan footnote body [${key}] attached to ${target.title}`, fnId);
  }

  if (unresolvedFootnotes > 5) {
    throw new BusError('E503', `${unresolvedFootnotes} unresolved orphan footnotes exceed editorial repair threshold (5)`);
  }
  if (chapters.length === 0) {
    throw new BusError('E502', 'no heading structure derivable from raw block stream');
  }
  if (spellingFixes > 0) {
    W('W007', `normalised ${spellingFixes} spelling variant(s) to match declared ${lang} policy`);
  }

  // Section numbering gap detection (W001) + duplicate section merging/conflict check (W002 / E504) + TOC construction
  let duplicateSectionsMerged = 0;
  let missingSectionsRenumbered = 0;
  let tocSeq = 0;
  const toc = [];

  chapters.forEach((c2, ci) => {
    delete c2._implicit;
    c2.sections = c2.sections.filter((sx) => sx.blocks.length > 0);
    if (c2.sections.length === 0) {
      c2.sections.push({
        section_id: '',
        section_number: 0,
        title: `${c2.title}: Notes`,
        blocks: [{
          block_id: nextEditorialId(),
          block_type: 'paragraph',
          source_block_ids: [],
          editorial_note: 'placeholder for empty chapter',
          text: '(This chapter intentionally left without body content in the source.)',
        }],
      });
    }

    // Detect explicit section numbering gaps (e.g., "Section 1: ..." then "Section 3: ...")
    let expectedExplicitNum = 1;
    for (const sx of c2.sections) {
      const numMatch = /^(?:section|unit|lesson)\s+(\d+)\b/i.exec(sx.title);
      if (numMatch) {
        const found = Number(numMatch[1]);
        if (found > expectedExplicitNum) {
          missingSectionsRenumbered += found - expectedExplicitNum;
          W('W001', `missing section gap detected before "${sx.title}" (expected ${expectedExplicitNum}, found ${found}); renumbered consecutively`, `ch-${String(ci + 1).padStart(3, '0')}`);
        }
        expectedExplicitNum = found + 1;
      }
    }

    // Merge duplicate section titles within the same chapter (AGENT_02 §3.4) or raise E504 on explicit conflict
    const mergedList = [];
    const byTitle = new Map();
    for (const sx of c2.sections) {
      delete sx._implicit;
      for (const blk of sx.blocks) delete blk._needsCaption;
      const normTitle = sx.title.trim().toLowerCase();
      if (byTitle.has(normTitle)) {
        const primary = byTitle.get(normTitle);
        const primaryText = primary.blocks.map((b) => b.text ?? b.body ?? '').join('\n');
        const dupText = sx.blocks.map((b) => b.text ?? b.body ?? '').join('\n');
        if (/\[CONFLICT\]/i.test(dupText) || /\[CONFLICT\]/i.test(primaryText)) {
          throw new BusError('E504', `conflicting duplicate section "${sx.title}" in chapter "${c2.title}"`);
        }
        if (primaryText === dupText) {
          // Fold source_block_ids into primary blocks
          sx.blocks.forEach((b, idx) => {
            primary.blocks[idx].source_block_ids = [...new Set([...primary.blocks[idx].source_block_ids, ...b.source_block_ids])];
          });
        } else {
          primary.blocks.push(...sx.blocks);
        }
        duplicateSectionsMerged++;
        W('W002', `duplicate section "${sx.title}" merged in chapter "${c2.title}" preserving source_block_ids`, `ch-${String(ci + 1).padStart(3, '0')}`);
      } else {
        byTitle.set(normTitle, sx);
        mergedList.push(sx);
      }
    }
    c2.sections = mergedList;

    c2.chapter_number = ci + 1;
    c2.chapter_id = `ch-${String(ci + 1).padStart(3, '0')}`;
    toc.push({
      toc_id: `toc-${String(++tocSeq).padStart(4, '0')}`,
      level: 1,
      title: c2.title,
      chapter_id: c2.chapter_id,
      section_id: null,
      display_page: null,
    });

    c2.sections.forEach((sx, si) => {
      sx.section_number = si + 1;
      sx.section_id = `sec-${String(ci + 1).padStart(3, '0')}-${String(si + 1).padStart(3, '0')}`;
      toc.push({
        toc_id: `toc-${String(++tocSeq).padStart(4, '0')}`,
        level: 2,
        title: sx.title,
        chapter_id: c2.chapter_id,
        section_id: sx.section_id,
        display_page: null,
      });
    });
  });

  // Exercises & Answer Keys (§3.5 — never invent answers)
  const allExercises = chapters.flatMap((c2) => c2.sections.flatMap((sx) => sx.blocks.filter((b) => b.block_type === 'exercise_grid')));
  const answerKeys = allExercises.map((e, idx) => {
    const exNum = Number(e.exercise_id.slice(3));
    const itemAnswers = e.items.map((it, k) => ({
      item_id: it.item_id,
      answer: answersMap.get(`${exNum}:${k + 1}`) ?? null,
    }));
    const resolved = itemAnswers.every((x) => x.answer !== null && x.answer !== '');
    if (!resolved) {
      W('W004', `answer key for ${e.exercise_id} pending source (${itemAnswers.filter((x) => !x.answer).length} item(s) without source answers)`, e.exercise_id);
    }
    return {
      answer_id: `ans-${String(idx + 1).padStart(4, '0')}`,
      exercise_ref: e.exercise_id,
      resolution: resolved ? 'RESOLVED' : 'PENDING_SOURCE',
      answers: itemAnswers.filter((x) => x.answer !== null && x.answer !== ''),
    };
  });

  const group = AGE_MAP[hints.target_group] ? hints.target_group : (theme?.theme?.target_group ?? 'primary-lower');
  const title = (hints.title_hint ?? chapters[0].title).slice(0, 200);
  const sku = `SKU-${clock.iso().slice(0, 10).replace(/-/g, '')}-${raw.blocks.length.toString(36).toUpperCase().padStart(2, '0')}${sm.integrity.dataset_hash.slice(0, 4).toUpperCase()}`.slice(0, 21);
  const allBlocks = chapters.flatMap((c2) => c2.sections.flatMap((sx) => sx.blocks));
  const footnoteBlockCount = allBlocks.filter((b) => b.block_type === 'footnote').length;

  const book = {
    schema_version: '1.0.1',
    job_id: jobId,
    produced_by: 'AGENT_02',
    validated_at: clock.iso(),
    book_metadata: {
      title,
      localized_title: { [lang]: title },
      language: lang,
      ...(meta.subtitle ? { subtitle: meta.subtitle.slice(0, 300) } : {}),
      ...(meta.author ? { author: meta.author.slice(0, 200) } : {}),
      ...(meta.publisher ? { publisher: meta.publisher.slice(0, 200) } : {}),
      ...(meta.isbn && /^97[89]-?[0-9]{1,5}-?[0-9]{1,7}-?[0-9]{1,7}-?[0-9X]$/.test(meta.isbn) ? { isbn: meta.isbn } : {}),
      target_age: { min_years: AGE_MAP[group][0], max_years: AGE_MAP[group][1] },
      grade_group: group,
      sku,
      trim_size: { preset: hints.trim_hint ?? theme?.theme?.print?.default_trim ?? 'A4' },
      copyright_notice: meta.copyright ?? `© ${clock.iso().slice(0, 4)} ${meta.publisher ?? meta.author ?? 'Book Factory'}. All rights reserved.`,
    },
    table_of_contents: toc,
    chapters,
    answer_keys: answerKeys,
    editorial_summary: {
      language_policy: `${lang} single-language body; spelling variant enforced per ${lang}`,
      counts: {
        chapters: chapters.length,
        sections: chapters.reduce((acc, c2) => acc + c2.sections.length, 0),
        blocks: allBlocks.length,
        exercises: allExercises.length,
        footnotes: footnoteBlockCount,
        character_cues: cueCount,
      },
      structural_warnings: warnings,
      duplicate_sections_merged: duplicateSectionsMerged,
      missing_sections_renumbered: missingSectionsRenumbered,
    },
    lineage: {
      raw_extracted_file: `${jobId}.raw-extracted.json`,
      raw_extracted_sha256: sha256Hex(rawBytes),
      source_manifest_sha256: sha256Hex(smBytes),
      dataset_hash: sm.integrity.dataset_hash,
      theme_pack_id: themeId,
      theme_pack_version: theme?.version ?? '1.0.0',
    },
  };

  try {
    schemas.assert('validatedBook', book, 'validated-book.json');
  } catch (err) {
    throw new BusError(
      'E501',
      `own output fails ratified validated-book.schema.json (${schemas.mode}): ${err.message.slice(0, 240)}`,
      { evidence: `${(err.schemaErrors ?? []).slice(0, 4).join(' | ')}` }
    );
  }

  // Scratch audit in AGENT_02 work/{jobId}/
  await storage.writeAtomic(join(PACKAGE_DIR.AGENT_02, 'work', jobId, 'editorial-summary.json'), JSON.stringify(book.editorial_summary, null, 2) + '\n');

  const outName = `${jobId}.validated-book.json`;
  await storage.writeAtomic(join(BUS.validated, outName), JSON.stringify(book, null, 2) + '\n');

  const sentinel = await writeSentinel(storage, {
    jobId,
    stage: 'validate',
    artifacts: [outName],
    producer: 'AGENT_02',
    writtenAt: clock.iso(),
    extra: { engine: `${EDITORIAL_ENGINE}@${EDITORIAL_VERSION}`, schema_mode: schemas.mode, theme_pack_id: themeId },
  });

  const note = `[${EDITORIAL_ENGINE}@${EDITORIAL_VERSION}] ${chapters.length} chapters / ${book.editorial_summary.counts.sections} sections / ${allBlocks.length} blocks / ${allExercises.length} exercises (${answerKeys.filter((a) => a.resolution === 'RESOLVED').length} keys resolved) / ${footnoteBlockCount} footnotes / ${cueCount} cues; theme ${themeId}; schema ${schemas.mode}`;
  await logger?.info('validate_complete', { job_id: jobId, detail: note });

  return {
    book,
    sentinel: sentinel.doc,
    themeId,
    themeVersion: theme?.version ?? null,
    registeredNames: [outName, `${jobId}.validate.complete.json`],
    schemaRefs: { [outName]: SCHEMA_IDS.validatedBook },
    note,
  };
}

export async function quarantineEditorialFailure({ storage, clock, jobId, code, detail, evidence = null }) {
  if (severityOf(code) === 'RETRYABLE') return null;
  const report = {
    job_id: jobId,
    agent: 'AGENT_02',
    code,
    severity: severityOf(code),
    detail,
    evidence,
    raw_extracted_reference: `04_DRIVE_IO_BUS/02_STAGE_EXTRACTED/${jobId}.raw-extracted.json`,
    timestamp: clock.iso(),
  };
  await storage.writeAtomic(join(PACKAGE_DIR.AGENT_02, 'quarantine', jobId, 'quarantine-report.json'), JSON.stringify(report, null, 2) + '\n');
  return report;
}
