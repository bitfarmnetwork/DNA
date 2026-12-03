// Markdown (CommonMark + GFM) and structured JSON extractors per AGENT_01_DIRECTIVE §3.2.
import { marked } from 'marked';
import { BusError } from '@book-factory/bus-protocol';
import { normText } from '../normalize.mjs';

const MD_FOOTNOTE_DEF_RE = /^\[\^([^\]]+)\]:\s*(.+)$/gm;
const MD_IMAGE_ONLY_RE = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/;

export function extractMarkdown(text, pushBlock) {
  const normalized = normText(text, { preserveIndent: true });
  const footnotes = [];
  const bodyText = normalized.replace(MD_FOOTNOTE_DEF_RE, (_, id, fnBody) => {
    footnotes.push({ id: id.trim(), text: normText(fnBody) });
    return '';
  });

  let idx = 0;
  for (const tok of marked.lexer(bodyText)) {
    if (tok.type === 'heading') {
      pushBlock({ raw_type: 'heading', level: Math.min(6, Math.max(1, tok.depth)), content: normText(tok.text) }, { paragraph_index: idx++ });
    } else if (tok.type === 'paragraph') {
      const trimmed = normText(tok.text);
      const img = MD_IMAGE_ONLY_RE.exec(trimmed);
      if (img) {
        const assetName = img[2].replace(/^\.?\/?(?:assets\/)?/, '');
        pushBlock({ raw_type: 'image', content: `assets/${assetName}` }, { paragraph_index: idx++ });
        if (img[1].trim()) pushBlock({ raw_type: 'caption', content: normText(img[1]) }, { paragraph_index: idx++ });
      } else if (trimmed) {
        pushBlock({ raw_type: 'paragraph', content: trimmed }, { paragraph_index: idx++ });
      }
    } else if (tok.type === 'list') {
      for (const it of tok.items) {
        const itemText = normText(it.text);
        if (itemText) pushBlock({ raw_type: 'list_item', content: itemText }, { paragraph_index: idx++ });
      }
    } else if (tok.type === 'blockquote') {
      const qText = normText(tok.text);
      if (qText) pushBlock({ raw_type: 'quote', content: qText }, { paragraph_index: idx++ });
    } else if (tok.type === 'code') {
      // AGENT_01 §3.3: preserve intentional indentation inside code blocks!
      const cText = normText(tok.text, { preserveIndent: true });
      if (cText) pushBlock({ raw_type: 'code', content: cText }, { paragraph_index: idx++ });
    } else if (tok.type === 'table') {
      const headers = tok.header.map((h) => normText(h.text));
      const rows = tok.rows.length ? tok.rows.map((r) => r.map((c) => normText(c.text))) : [headers];
      pushBlock({
        raw_type: 'table',
        content: [headers.join(' | '), ...rows.map((r) => r.join(' | '))].join('\n'),
        table_data: { headers, rows },
      }, { paragraph_index: idx++ });
    } else if (tok.type === 'hr') {
      pushBlock({ raw_type: 'page_break', content: null }, { paragraph_index: idx++ });
    }
  }

  for (const fn of footnotes) {
    pushBlock({ raw_type: 'footnote_ref', content: `[^${fn.id}]: ${fn.text}` }, { paragraph_index: idx++ });
  }
}

const VALID_RAW_TYPES = new Set([
  'heading', 'paragraph', 'list_item', 'table', 'image', 'caption', 'footnote_ref', 'quote', 'code', 'page_break', 'other',
]);

function emitJsonBlock(b, pushBlock, state) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) {
    throw new BusError('E205', 'JSON block entry must be an object');
  }
  const rawType = VALID_RAW_TYPES.has(b.raw_type ?? b.type) ? (b.raw_type ?? b.type) : 'paragraph';
  const rawContent = b.content ?? b.text ?? null;
  if (rawType === 'heading') {
    const text = normText(rawContent);
    if (text) pushBlock({ raw_type: 'heading', level: Math.min(6, Math.max(1, Number(b.level ?? 1))), content: text }, { paragraph_index: state.idx++ });
  } else if (rawType === 'table' && (b.table_data || Array.isArray(b.rows))) {
    const td = b.table_data ?? { headers: b.headers ?? b.rows[0], rows: b.rows };
    pushBlock({
      raw_type: 'table',
      content: normText(rawContent ?? [td.headers?.join(' | '), ...td.rows.map((r) => r.join(' | '))].filter(Boolean).join('\n')),
      table_data: td,
    }, { paragraph_index: state.idx++ });
  } else if (rawType === 'page_break') {
    pushBlock({ raw_type: 'page_break', content: null }, { paragraph_index: state.idx++ });
  } else if (rawType === 'code') {
    const text = normText(rawContent, { preserveIndent: true });
    if (text) pushBlock({ raw_type: 'code', content: text }, { paragraph_index: state.idx++ });
  } else {
    const text = rawContent === null ? null : normText(rawContent);
    if (text !== null && text !== '') pushBlock({ raw_type: rawType, content: text }, { paragraph_index: state.idx++ });
  }
}

export function extractJson(fileMeta, text, pushBlock) {
  let doc;
  try {
    doc = JSON.parse(text);
  } catch (err) {
    throw new BusError('E101', `${fileMeta.file_name}: invalid JSON syntax (${err.message})`);
  }
  const state = { idx: 0 };

  // Shape 1: top-level block array
  if (Array.isArray(doc)) {
    for (const item of doc) emitJsonBlock(item, pushBlock, state);
    return;
  }

  if (doc && typeof doc === 'object') {
    // Shape 2: { title?, blocks: [...] }
    if (Array.isArray(doc.blocks)) {
      if (typeof doc.title === 'string' && doc.title.trim()) {
        pushBlock({ raw_type: 'heading', level: 1, content: normText(doc.title) }, { paragraph_index: state.idx++ });
      }
      for (const item of doc.blocks) emitJsonBlock(item, pushBlock, state);
      return;
    }
    // Shape 3: chapter-object shape { title?, author?, chapters: [{ title, sections?, blocks? }] }
    if (Array.isArray(doc.chapters)) {
      if (typeof doc.author === 'string' && doc.author.trim()) {
        pushBlock({ raw_type: 'paragraph', content: `Author: ${normText(doc.author)}` }, { paragraph_index: state.idx++ });
      }
      for (const ch of doc.chapters) {
        if (!ch || typeof ch !== 'object') throw new BusError('E205', `${fileMeta.file_name}: invalid chapter object`);
        if (ch.title) pushBlock({ raw_type: 'heading', level: 1, content: normText(ch.title) }, { paragraph_index: state.idx++ });
        if (Array.isArray(ch.blocks)) {
          for (const item of ch.blocks) emitJsonBlock(item, pushBlock, state);
        }
        if (Array.isArray(ch.sections)) {
          for (const sec of ch.sections) {
            if (sec.title) pushBlock({ raw_type: 'heading', level: 2, content: normText(sec.title) }, { paragraph_index: state.idx++ });
            for (const item of sec.blocks ?? []) emitJsonBlock(item, pushBlock, state);
          }
        }
      }
      return;
    }
  }

  throw new BusError('E205', `${fileMeta.file_name}: unsupported JSON shape (expected block array, {blocks:[]}, or {chapters:[]})`);
}
