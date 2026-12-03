// OOXML WordprocessingML (.docx) lossless extractor per AGENT_01_DIRECTIVE §3.2:
// - Validates XML well-formedness (E102 on malformed XML)
// - Resolves style hierarchy (word/styles.xml styleId -> name, basedOn, outlineLvl)
// - Traverses word/document.xml <w:body> in strict document order (paragraphs, tables, drawings, page breaks)
// - Preserves inline hyperlinks and footnote references (<w:footnoteReference w:id="..."/>)
// - Extracts word/footnotes.xml + word/endnotes.xml as footnote_ref blocks
// - Extracts embedded media (word/media/*) with magic-byte MIME verification
import { strFromU8 } from 'fflate';
import { BusError } from '@book-factory/bus-protocol';
import { normText, sniffSourceMime, stemOf } from '../normalize.mjs';

export function decodeXmlEntities(s) {
  return s
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Lightweight XML well-formedness verifier for critical OOXML parts (raises E102 on malformed XML).
 */
export function assertWellFormedXml(xml, partName, fileName) {
  const cleaned = xml
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '')
    .replace(/<!DOCTYPE[^>]*>/gi, '');
  const stack = [];
  const tagRe = /<\/?([A-Za-z_][\w:.-]*)(?:\s[^<>]*?)?(\/?)>/g;
  let lastIndex = 0;
  for (const m of cleaned.matchAll(tagRe)) {
    const gap = cleaned.slice(lastIndex, m.index);
    if (gap.includes('<') || gap.includes('>')) {
      throw new BusError('E102', `${fileName}: malformed XML in ${partName} near offset ${m.index}`);
    }
    lastIndex = m.index + m[0].length;
    const full = m[0];
    const name = m[1];
    const selfClosing = m[2] === '/';
    if (full.startsWith('</')) {
      const top = stack.pop();
      if (top !== name) {
        throw new BusError('E102', `${fileName}: mismatched XML closing tag </${name}> (expected </${top ?? 'none'}>) in ${partName}`);
      }
    } else if (!selfClosing) {
      stack.push(name);
    }
  }
  if (cleaned.slice(lastIndex).includes('<') || stack.length > 0) {
    throw new BusError('E102', `${fileName}: unclosed XML element(s) [${stack.slice(-3).join(', ')}] in ${partName}`);
  }
}

function parseStyleMap(stylesXml) {
  const raw = new Map();
  if (!stylesXml) return raw;
  for (const m of stylesXml.matchAll(/<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g)) {
    const id = /\bw:styleId="([^"]+)"/.exec(m[1])?.[1];
    if (!id) continue;
    const body = m[2];
    const name = /<w:name\b[^>]*w:val="([^"]+)"/.exec(body)?.[1] ?? id;
    const basedOn = /<w:basedOn\b[^>]*w:val="([^"]+)"/.exec(body)?.[1] ?? null;
    const outline = /<w:outlineLvl\b[^>]*w:val="([0-9]+)"/.exec(body)?.[1];
    raw.set(id, { id, name, basedOn, outlineLvl: outline !== undefined ? Number(outline) + 1 : null });
  }
  const resolved = new Map();
  for (const id of raw.keys()) {
    let cur = raw.get(id);
    const seen = new Set();
    let role = null;
    let level = null;
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      const n = cur.name.toLowerCase().replace(/\s+/g, '');
      const sid = cur.id.toLowerCase().replace(/\s+/g, '');
      const hMatch = /^heading([1-6])$/.exec(n) || /^heading([1-6])$/.exec(sid);
      if (hMatch) { role = 'heading'; level = Number(hMatch[1]); break; }
      if (n === 'title' || sid === 'title') { role = 'heading'; level = 1; break; }
      if (cur.outlineLvl && cur.outlineLvl >= 1 && cur.outlineLvl <= 6) { role = 'heading'; level = cur.outlineLvl; break; }
      if (n.includes('listparagraph') || sid.includes('listparagraph') || n.startsWith('list')) { role = 'list_item'; break; }
      if (n.includes('quote') || sid.includes('quote')) { role = 'quote'; break; }
      if (n === 'caption' || sid === 'caption') { role = 'caption'; break; }
      if (n.includes('code') || sid.includes('code')) { role = 'code'; break; }
      cur = cur.basedOn ? raw.get(cur.basedOn) : null;
    }
    resolved.set(id, { role: role ?? 'paragraph', level });
  }
  return resolved;
}

function paragraphXmlToText(pXml, rels) {
  let out = pXml;
  // Convert footnote references to explicit [fn:ID] inline anchors so AGENT_02 pairs them losslessly.
  out = out.replace(/<w:footnoteReference\b[^>]*w:id="([^"]+)"[^>]*\/>/g, (_, id) => `[^${id}]`);
  out = out.replace(/<w:endnoteReference\b[^>]*w:id="([^"]+)"[^>]*\/>/g, (_, id) => `[^en${id}]`);
  // Preserve external/internal hyperlinks with their targets when available.
  out = out.replace(/<w:hyperlink\b([^>]*)>([\s\S]*?)<\/w:hyperlink>/g, (_, attrs, inner) => {
    const rId = /\br:id="([^"]+)"/.exec(attrs)?.[1];
    const anchor = /\bw:anchor="([^"]+)"/.exec(attrs)?.[1];
    const label = decodeXmlEntities(inner.replace(/<w:tab\b[^>]*\/>/g, '\t').replace(/<w:br\b[^>]*\/>/g, '\n').replace(/<[^>]+>/g, ''));
    const href = rId && rels[rId] ? rels[rId] : anchor ? `#${anchor}` : null;
    return href && label && href !== label ? `${label} (${href})` : label;
  });
  out = out.replace(/<w:tab\b[^>]*\/>/g, '\t').replace(/<w:(?:br|cr)\b[^>]*\/>/g, '\n');
  out = out.replace(/<[^>]+>/g, '');
  return decodeXmlEntities(out);
}

export function extractDocx(fileMeta, entries, pushBlock, extractedAssets) {
  const docBytes = entries['word/document.xml'];
  if (!docBytes) throw new BusError('E102', `${fileMeta.file_name}: word/document.xml missing`);
  const docXml = strFromU8(docBytes);
  assertWellFormedXml(docXml, 'word/document.xml', fileMeta.file_name);

  const stylesXml = entries['word/styles.xml'] ? strFromU8(entries['word/styles.xml']) : '';
  if (stylesXml) assertWellFormedXml(stylesXml, 'word/styles.xml', fileMeta.file_name);
  const styleMap = parseStyleMap(stylesXml);

  const rels = {};
  if (entries['word/_rels/document.xml.rels']) {
    const relXml = strFromU8(entries['word/_rels/document.xml.rels']);
    assertWellFormedXml(relXml, 'word/_rels/document.xml.rels', fileMeta.file_name);
    for (const m of relXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      const id = /\bId="([^"]+)"/.exec(m[1])?.[1];
      const target = /\bTarget="([^"]+)"/.exec(m[1])?.[1];
      if (id && target) rels[id] = target;
    }
  }

  const body = /<w:body\b[^>]*>([\s\S]*)<\/w:body>/.exec(docXml)?.[1] ?? '';
  const stem = stemOf(fileMeta.file_name);
  const emittedMedia = new Map(); // target -> asset_path
  let paraIdx = 0;
  let currentPage = 1;

  for (const m of body.matchAll(/<w:tbl\b[^>]*>([\s\S]*?)<\/w:tbl>|<w:p\b[^>]*>([\s\S]*?)<\/w:p>|<w:p\b[^>]*\/>/g)) {
    if (m[1] !== undefined) {
      const rows = [...m[1].matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)].map((r) =>
        [...r[1].matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g)].map((c) => {
          const cellParas = [...c[1].matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)].map((pm) => normText(paragraphXmlToText(pm[1], rels))).filter(Boolean);
          return cellParas.length ? cellParas.join(' ') : normText(paragraphXmlToText(c[1], rels));
        })
      ).filter((r) => r.length > 0);
      if (rows.length) {
        const width = Math.max(...rows.map((r) => r.length));
        const padded = rows.map((r) => [...r, ...Array(width - r.length).fill('')]);
        pushBlock({
          raw_type: 'table',
          content: padded.map((r) => r.join(' | ')).join('\n'),
          table_data: { headers: padded[0], rows: padded.length > 1 ? padded.slice(1) : [padded[0]] },
        }, { page: currentPage, paragraph_index: paraIdx++ });
      }
      continue;
    }

    const inner = m[2] ?? '';
    if (/<w:lastRenderedPageBreak\b[^>]*\/>/.test(inner)) currentPage++;
    const hasExplicitPageBreak = /<w:br\b[^>]*w:type="page"[^>]*\/>/.test(inner);

    // Embedded drawings / images (<a:blip r:embed="..."/> or <v:imagedata r:id="..."/>)
    const embedIds = [
      ...[...inner.matchAll(/<a:blip\b[^>]*r:embed="([^"]+)"/g)].map((x) => x[1]),
      ...[...inner.matchAll(/<v:imagedata\b[^>]*r:id="([^"]+)"/g)].map((x) => x[1]),
    ];
    for (const rId of embedIds) {
      const targetRaw = rels[rId];
      if (!targetRaw) continue;
      const target = targetRaw.replace(/^\.?\/?/, '').replace(/^word\//, '');
      const zipKey = entries[`word/${target}`] ? `word/${target}` : entries[target] ? target : null;
      if (!zipKey) continue;
      let assetPath = emittedMedia.get(zipKey);
      if (!assetPath) {
        const mediaBuf = Buffer.from(entries[zipKey]);
        const mediaName = `${stem}-${target.split('/').pop()}`.replace(/[^A-Za-z0-9._-]/g, '_');
        assetPath = `assets/${mediaName}`;
        const sniff = sniffSourceMime(mediaName, mediaBuf);
        extractedAssets.push({
          asset_path: assetPath,
          derived_from: zipKey,
          bytes: mediaBuf,
          mime_type: sniff.mime,
        });
        emittedMedia.set(zipKey, assetPath);
      }
      pushBlock({ raw_type: 'image', content: assetPath }, { page: currentPage, paragraph_index: paraIdx++ });
    }

    const styleId = /<w:pStyle\b[^>]*w:val="([^"]+)"/.exec(inner)?.[1] ?? 'Normal';
    const resolvedStyle = styleMap.get(styleId) ?? (() => {
      const h = /^Heading([1-6])$/i.exec(styleId);
      if (h) return { role: 'heading', level: Number(h[1]) };
      if (/^ListParagraph$/i.test(styleId)) return { role: 'list_item', level: null };
      if (/Quote$/i.test(styleId)) return { role: 'quote', level: null };
      if (/^Caption$/i.test(styleId)) return { role: 'caption', level: null };
      return { role: 'paragraph', level: null };
    })();
    const hasNumPr = /<w:numPr\b/.test(inner);
    const isCode = resolvedStyle.role === 'code';
    const text = normText(paragraphXmlToText(inner, rels), { preserveIndent: isCode });

    if (hasExplicitPageBreak && !text && embedIds.length === 0) {
      pushBlock({ raw_type: 'page_break', content: null }, { page: currentPage, paragraph_index: paraIdx++ });
      currentPage++;
      continue;
    }
    if (!text) {
      if (hasExplicitPageBreak) currentPage++;
      if (embedIds.length === 0) paraIdx++;
      continue;
    }

    if (resolvedStyle.role === 'heading') {
      pushBlock({ raw_type: 'heading', level: resolvedStyle.level ?? 1, content: text }, { page: currentPage, paragraph_index: paraIdx++ });
    } else if (resolvedStyle.role === 'list_item' || (hasNumPr && resolvedStyle.role === 'paragraph')) {
      pushBlock({ raw_type: 'list_item', content: text }, { page: currentPage, paragraph_index: paraIdx++ });
    } else if (resolvedStyle.role === 'quote') {
      pushBlock({ raw_type: 'quote', content: text }, { page: currentPage, paragraph_index: paraIdx++ });
    } else if (resolvedStyle.role === 'caption') {
      pushBlock({ raw_type: 'caption', content: text }, { page: currentPage, paragraph_index: paraIdx++ });
    } else if (resolvedStyle.role === 'code') {
      pushBlock({ raw_type: 'code', content: text }, { page: currentPage, paragraph_index: paraIdx++ });
    } else {
      pushBlock({ raw_type: 'paragraph', content: text }, { page: currentPage, paragraph_index: paraIdx++ });
    }
    if (hasExplicitPageBreak) currentPage++;
  }

  // Footnotes & Endnotes (word/footnotes.xml, word/endnotes.xml)
  for (const [part, prefix] of [['word/footnotes.xml', ''], ['word/endnotes.xml', 'en']]) {
    if (!entries[part]) continue;
    const fnXml = strFromU8(entries[part]);
    assertWellFormedXml(fnXml, part, fileMeta.file_name);
    const tag = part.includes('footnote') ? 'w:footnote' : 'w:endnote';
    const re = new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)<\\/${tag}>`, 'g');
    for (const m of fnXml.matchAll(re)) {
      const attrs = m[1];
      if (/\bw:type="(?:separator|continuationSeparator|continuationNotice)"/.test(attrs)) continue;
      const id = /\bw:id="([^"]+)"/.exec(attrs)?.[1];
      if (id === undefined || Number(id) <= 0) continue;
      const text = normText(paragraphXmlToText(m[2], rels));
      if (!text) continue;
      pushBlock({ raw_type: 'footnote_ref', content: `[^${prefix}${id}]: ${text}` }, { page: null, paragraph_index: paraIdx++ });
    }
  }

  const appXml = entries['docProps/app.xml'] ? strFromU8(entries['docProps/app.xml']) : '';
  const declaredPages = /<Pages>(\d+)<\/Pages>/.exec(appXml)?.[1];
  return { page_count: declaredPages ? Number(declaredPages) : currentPage };
}
