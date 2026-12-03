// QAC-007 hyperlinks and QAC-012 TOC accuracy.
import { QAC } from '../config.mjs';
import { buildLines, resolveDestPage } from '../pdf/analyze.mjs';
import { norm, folioOf, contentBox } from '../expectations.mjs';
import { bodyItems } from './layout.mjs';
import { finding, statusOf, pageList } from './common.mjs';

const PREFIX_RE = /^(chapter|unit|section|part|lesson)?\s*\d+(\s+\d+)*\s+/;

// Map(normalized heading text -> [{page, lineIndex}]) for heading-sized body lines after the front matter.
export function locateHeadings(ctx, ed) {
  const key = `headings:${ed}`;
  if (ctx.cache.has(key)) return ctx.cache.get(key);
  const m = ctx.models[ed];
  const med = ctx.bodyMedian[ed] ?? 0;
  const firstBody = Math.max(ctx.roles.cover, ...ctx.roles.tocPages, 0) + 1;
  const out = new Map();
  const rec = (n, v) => { if (!n) return; if (!out.has(n)) out.set(n, []); out.get(n).push(v); };
  for (const p of m.pages) {
    if (p.index < firstBody) continue;
    const lines = buildLines(bodyItems(p, ctx).body);
    for (let i = 0; i < lines.length; i++) {
      for (const j of [1, 2, 3]) {
        if (i + j > lines.length) break;
        const seg = lines.slice(i, i + j);
        if (!seg.every((l) => l.fontSize >= med * 1.05)) break;
        const n = norm(seg.map((l) => l.text).join(' '));
        rec(n, { page: p.index, lineIndex: i });
        const stripped = n.replace(PREFIX_RE, '');
        if (stripped && stripped !== n) rec(stripped, { page: p.index, lineIndex: i });
      }
    }
  }
  ctx.cache.set(key, out);
  return out;
}

function findHeadingPage(loc, title, fromPage) {
  const t = norm(title);
  const pick = (key) => (loc.get(key) ?? []).filter((h) => h.page >= fromPage).sort((a, b) => a.page - b.page || a.lineIndex - b.lineIndex)[0] ?? null;
  // Exact heading text wins; the numbering-stripped form is only a fallback (TOC "Chapter 2 X" vs body "X").
  return pick(t) ?? (t.replace(PREFIX_RE, '') !== t ? pick(t.replace(PREFIX_RE, '')) : null);
}

function parseTocLine(text) {
  const cleaned = text.replace(/[.·…_]{2,}/g, ' ').replace(/\s+/g, ' ').trim();
  const m = /^(.*?)\s*(\d{1,4}|[ivxlcdm]{1,8})$/i.exec(cleaned);
  return m && m[1] ? { title: m[1].trim(), label: m[2] } : { title: cleaned, label: null };
}

// -> { results: [{entry, tocLine, printed, actualPage, folio, ok, problem}], tocLineByY }
export function analyzeToc(ctx, ed) {
  const key = `toc:${ed}`;
  if (ctx.cache.has(key)) return ctx.cache.get(key);
  const m = ctx.models[ed];
  const loc = locateHeadings(ctx, ed);
  const tocLines = [];
  for (const n of [...ctx.roles.tocPages].sort((a, b) => a - b)) {
    const p = m.pages[n - 1];
    for (const l of buildLines(bodyItems(p, ctx).body)) {
      const t = norm(l.text);
      if (t === 'contents' || t === 'table of contents') continue;
      tocLines.push({ page: n, line: l, parsed: parseTocLine(l.text), used: false });
    }
  }
  const firstBody = Math.max(ctx.roles.cover, ...ctx.roles.tocPages, 0) + 1;
  let cursor = firstBody;
  const results = [];
  for (const entry of ctx.expect.tocEntries) {
    const t = norm(entry.title);
    let idx = tocLines.findIndex((x) => !x.used && (norm(x.parsed.title) === t || norm(x.parsed.title).endsWith(' ' + t) || norm(x.parsed.title).replace(PREFIX_RE, '') === t));
    if (idx < 0) idx = tocLines.findIndex((x, i) => !x.used && i + 1 < tocLines.length && norm(`${x.line.text} ${tocLines[i + 1].parsed.title}`).includes(t));
    const tl = idx >= 0 ? tocLines[idx] : null;
    if (tl) tl.used = true;
    let printed = tl?.parsed.label ?? null;
    if (tl && !printed && tocLines[idx + 1] && /^\s*(\d{1,4}|[ivxlcdm]{1,8})\s*$/i.test(tocLines[idx + 1].line.text)) printed = tocLines[idx + 1].line.text.trim();
    const hit = findHeadingPage(loc, entry.title, cursor);
    const actualPage = hit?.page ?? null;
    if (actualPage) cursor = actualPage;
    let folio = null;
    if (actualPage) {
      const p = m.pages[actualPage - 1];
      folio = folioOf(p, contentBox(p.boxes.trim, ctx.expect.geometry, actualPage), ctx.expect) ?? String(actualPage);
    }
    let problem = null;
    if (!tl) problem = 'entry not present in the rendered TOC';
    else if (!actualPage) problem = 'heading not found in the body';
    else if (!printed) problem = `no page number printed (heading is on p.${folio})`;
    else if (printed.toLowerCase() !== String(folio).toLowerCase()) problem = `TOC prints p.${printed} but the heading is on p.${folio}`;
    results.push({ entry, tocLine: tl, printed, actualPage, folio, ok: !problem, problem });
  }
  const out = { results, tocLines };
  ctx.cache.set(key, out);
  return out;
}

// Link annotation target for a TOC line (same page, vertically overlapping the line's baseline).
async function tocLinkTarget(ctx, ed, r) {
  const m = ctx.models[ed];
  const p = m.pages[r.tocLine.page - 1];
  const y = r.tocLine.line.y;
  const an = p.annots.find((a) => a.dest && a.rect[1] - 2 <= y && a.rect[3] + 2 >= y);
  return an ? resolveDestPage(m.doc, an.dest) : null;
}

export async function checkToc(ctx, ed) {
  const { results } = analyzeToc(ctx, ed);
  const mismatches = results.filter((r) => !r.ok).map((r) => ({ toc_id: r.entry.toc_id ?? null, detail: `"${r.entry.title}": ${r.problem}` }));
  const f = [];
  if (mismatches.length) {
    const noNumbers = results.filter((r) => r.tocLine && !r.printed).length;
    const missingEntries = results.filter((r) => !r.tocLine).length;
    // Anchor-placement signature: printed number == link target page, but the heading sits on the next
    // page. The anchor is on a wrapper whose (empty) start stayed behind when the heading was pushed
    // by break-avoidance — a composition defect, not a pagination-resolution one.
    let anchorDrift = 0;
    for (const r of results.filter((x) => !x.ok && x.printed && x.actualPage)) {
      const target = await tocLinkTarget(ctx, ed, r);
      if (target && String(target) === String(r.printed) && r.actualPage === target + 1) anchorDrift++;
    }
    const wrong = results.filter((r) => !r.ok && r.printed && r.actualPage).length;
    const composition = noNumbers === results.length || missingEntries > 0 || (wrong > 0 && anchorDrift === wrong);
    f.push(finding(QAC.TOC, ed, 'blocker', `${mismatches.length}/${results.length} TOC entries do not match pagination`,
      { evidence: `${mismatches.slice(0, 5).map((x) => `${x.toc_id}: ${x.detail}`).join('; ')}${anchorDrift ? `; ${anchorDrift} entr${anchorDrift > 1 ? 'ies' : 'y'} show anchor drift (link target = printed page, heading on next page)` : ''}`,
        reroute: composition ? 'AGENT_03' : 'AGENT_04',
        hint: anchorDrift && anchorDrift === wrong ? 'Anchor TOC links on the heading element (not its section wrapper): break-avoidance moved headings to the next page while the wrapper start stayed behind.'
          : composition ? 'TOC markup/CSS cannot produce page numbers: Paged.js lacks leader(); use target-counter(attr(href), page) without leader() and render every TOC entry.'
            : 'Re-resolve target-counter page numbers after final pagination (fix-loop changes can shift headings).' }));
  }
  return { result: { status: statusOf(f), entries_checked: results.length, mismatches }, findings: f };
}

export async function checkHyperlinks(ctx, ed) {
  const m = ctx.models[ed];
  const broken = [];
  let total = 0; let internal = 0; let external = 0;
  const externalUrls = [];
  const resolved = [];
  for (const p of m.pages) {
    for (const an of p.annots) {
      total++;
      if (an.dest) {
        internal++;
        const target = await resolveDestPage(m.doc, an.dest);
        if (!target || target < 1 || target > m.numPages) broken.push({ page: p.index, detail: `internal link to ${JSON.stringify(an.dest)} does not resolve to a page` });
        else resolved.push({ page: p.index, rect: an.rect, target, dest: an.dest });
      } else if (an.url) { external++; externalUrls.push(an.url); }
      else broken.push({ page: p.index, detail: 'link annotation without destination or URI' });
    }
  }
  // TOC links must land on the page where their heading actually is.
  const { results } = analyzeToc(ctx, ed);
  for (const r of results) {
    if (!r.tocLine || !r.actualPage) continue;
    const y = r.tocLine.line.y;
    const link = resolved.find((l) => l.page === r.tocLine.page && l.rect[1] - 2 <= y && l.rect[3] + 2 >= y);
    if (!link) broken.push({ page: r.tocLine.page, detail: `TOC entry "${r.entry.title}" has no live link annotation` });
    else if (link.target !== r.actualPage) broken.push({ page: r.tocLine.page, detail: `TOC link for "${r.entry.title}" jumps to p.${link.target} but the heading is on p.${r.actualPage}` });
  }
  const html = ctx.expect.html;
  const danglingIds = [...new Set(html.internalHrefs.filter((id) => !html.ids.has(id)))];
  if (html.internalHrefs.length > internal) {
    broken.push({ page: [...ctx.roles.tocPages][0] ?? 1, detail: `${html.internalHrefs.length} internal links in the composed HTML but only ${internal} live link annotations in the PDF` });
  }
  const f = [];
  if (danglingIds.length) {
    f.push(finding(QAC.LINKS, ed, 'blocker', `${danglingIds.length} composed href target id(s) do not exist in book.html`,
      { evidence: danglingIds.slice(0, 8).join(', '), reroute: 'AGENT_03', hint: 'Emit an element id for every internal href target (TOC anchors use chapter_id/section_id).' }));
  }
  if (broken.length) {
    f.push(finding(QAC.LINKS, ed, 'blocker', `${broken.length} broken or mis-targeted link(s)`,
      { evidence: broken.slice(0, 5).map((b) => `p.${b.page}: ${b.detail}`).join('; '), reroute: danglingIds.length ? 'AGENT_03' : 'AGENT_04',
        hint: 'Preserve internal anchors as live PDF link annotations (named destinations) after pagination.' }));
  }
  return {
    result: { status: statusOf(f), total, broken },
    findings: f,
    extra: { internal, external, externalUrls: [...new Set(externalUrls)] },
  };
}

export { pageList };
