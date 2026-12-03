// Ground truth for the battery, assembled from upstream contracts (never from AGENT_04's probe):
//   validated-book.json   -> TOC entries, heading texts, title/author, trim preset, grade group
//   theme.json            -> margins, margin profile, bleed, crop marks, duplex, embed:true fonts
//   composed bundle       -> exact heading texts as composed, link targets, CSS font usage, bundled fonts
import { expectedGeometry, mmToPt } from '@book-factory/bus-protocol';
import { normFamily } from './pdf/fonts.mjs';

export const norm = (s) => String(s ?? '')
  .normalize('NFKC')
  .toLowerCase()
  .replace(/[‘’“”"'`]/g, '')
  .replace(/[‐-―-]/g, ' ')
  .replace(/[^\p{L}\p{N} ]+/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const decodeEntities = (s) => s
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
const stripTags = (s) => decodeEntities(String(s).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

export function parseComposedHtml(rawHtml) {
  if (!rawHtml) return { headings: [], ids: new Set(), internalHrefs: [], externalHrefs: [], hasCover: false, coverFirst: false };
  const html = rawHtml.replace(/<!--[\s\S]*?-->/g, ''); // comments never render: ignore their markup
  const headings = [];
  for (const m of html.matchAll(/<h([1-4])\b([^>]*)>([\s\S]*?)<\/h\1>/gi)) {
    const text = stripTags(m[3]);
    if (text) headings.push({ level: Number(m[1]), text, norm: norm(text), cls: /class="([^"]*)"/.exec(m[2])?.[1] ?? '' });
  }
  const ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const internalHrefs = [...html.matchAll(/<a\b[^>]*href="#([^"]+)"/g)].map((m) => m[1]);
  const externalHrefs = [...html.matchAll(/<a\b[^>]*href="(https?:[^"]+)"/g)].map((m) => m[1]);
  const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html;
  const firstEl = /<(?!!--)([a-z0-9]+)\b([^>]*)>/i.exec(body.replace(/<!--[\s\S]*?-->/g, ''));
  return {
    headings, ids, internalHrefs, externalHrefs,
    hasCover: /class="[^"]*\bpage\b[^"]*\bcover\b|class="[^"]*\bcover\b[^"]*\bpage\b/.test(html),
    coverFirst: !!firstEl && /\bcover\b/.test(firstEl[2] ?? ''),
  };
}

// Which theme font roles are actually applied by the composed CSS (outside :root)?
export function usedFontRoles(cssTexts) {
  const css = cssTexts.join('\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/:root\s*\{[^}]*\}/g, '');
  return {
    display_font: /var\(--font-display\)/.test(css),
    body_font: /var\(--font-body\)/.test(css),
    mono_font: /var\(--font-mono\)/.test(css),
  };
}

export function rootVarsMm(css) {
  const out = {};
  const root = /:root\s*\{([^}]*)\}/.exec(css ?? '')?.[1] ?? '';
  for (const m of root.matchAll(/--([a-z-]+)\s*:\s*([0-9.]+)mm/g)) out[m[1]] = Number(m[2]);
  return out;
}

// Specified body text size: composed :root --font-size-base, else a literal body { font-size: Npt }.
export function specifiedBodySizePt(cssTexts) {
  for (const css of cssTexts) {
    const root = /:root\s*\{([^}]*)\}/.exec(css ?? '')?.[1] ?? '';
    const v = /--font-size-base\s*:\s*([0-9.]+)pt/.exec(root);
    if (v) return Number(v[1]);
  }
  for (const css of cssTexts) {
    const body = /(?:^|[}\s])body\s*\{([^}]*)\}/.exec(css ?? '')?.[1] ?? '';
    const v = /font-size\s*:\s*([0-9.]+)pt/.exec(body);
    if (v) return Number(v[1]);
  }
  return null;
}

export function pageSizeDeclaration(css) {
  const m = /@page\s*\{[^}]*?\bsize\s*:\s*([^;]+);/.exec(css ?? '');
  return m ? m[1].trim() : null;
}

export function buildExpectations({ book, theme, composedHtml = null, composedCss = [], bundleFiles = [], themeFiles = [], renderManifest = null, composedManifest = null }) {
  const meta = book?.book_metadata ?? {};
  const geo = expectedGeometry(theme, meta);
  const html = parseComposedHtml(composedHtml);
  const headingSet = new Map();
  const addHeading = (text, level, source) => { const n = norm(text); if (n && !headingSet.has(n)) headingSet.set(n, { text, norm: n, level, source }); };
  for (const h of html.headings) addHeading(h.text, h.level, 'composed');
  for (const ch of book?.chapters ?? []) {
    addHeading(ch.title, 1, 'validated');
    for (const sec of ch.sections ?? []) {
      addHeading(sec.title, 2, 'validated');
      for (const b of sec.blocks ?? []) if (b.block_type === 'heading') addHeading(b.text, b.level, 'validated');
    }
  }
  const roles = usedFontRoles(composedCss);
  const fontsExpected = Object.entries(theme.typography)
    .filter(([role, spec]) => spec && typeof spec === 'object' && spec.embed === true && roles[role])
    .map(([role, spec]) => ({ role, family: spec.family, norm: normFamily(spec.family) }));
  const fontFileFamilies = (files) => new Set(files.filter((f) => /\.(woff2?|ttf|otf)$/i.test(f)).map((f) => normFamily(f.split('/').pop().replace(/[-_](\d{3}|regular|bold|italic|normal|latin).*/i, ''))));
  const runningStrings = [meta.title, ...(book?.chapters ?? []).map((c) => c.title)].filter(Boolean).map(norm);
  return {
    jobId: book?.job_id ?? null,
    bookTitle: meta.title ?? null,
    author: meta.author ?? null,
    geometry: {
      ...geo,
      trimPt: { width: mmToPt(geo.trimMm.width), height: mmToPt(geo.trimMm.height) },
      marginsPt: Object.fromEntries(Object.entries(geo.marginsMm).map(([k, v]) => [k, mmToPt(v)])),
      bleedPt: mmToPt(geo.bleedMm),
    },
    composedPageSize: pageSizeDeclaration(composedCss[0] ?? ''),
    specifiedBodyPt: specifiedBodySizePt(composedCss),
    composedRootMm: rootVarsMm(composedCss[0] ?? ''),
    headings: [...headingSet.values()],
    headingNorms: new Set(headingSet.keys()),
    runningStrings,
    tocEntries: book?.table_of_contents ?? [],
    html,
    fontsExpected,
    bundleFontFamilies: fontFileFamilies(bundleFiles),
    themeFontFamilies: fontFileFamilies(themeFiles),
    intentionalBlankPages: new Set(renderManifest?.intentional_blank_pages ?? []),
    estimatedPages: composedManifest?.estimated_page_count ?? null,
    answerKeys: book?.answer_keys ?? [],
  };
}

// Content box for page n inside its trim box, honouring duplex mirroring:
// recto (odd) pages: left = inner, right = outer; verso (even): left = outer, right = inner.
export function contentBox(trim, geometry, pageNo) {
  const m = geometry.marginsPt;
  const recto = !geometry.duplex || pageNo % 2 === 1;
  const left = recto ? m.inner : m.outer;
  const right = recto ? m.outer : m.inner;
  return [trim[0] + left, trim[1] + m.bottom, trim[2] - right, trim[3] - m.top];
}

const FOLIO_RE = /^(\d{1,4}|[ivxlcdm]{1,8})$/i;
export const isFolio = (s) => FOLIO_RE.test(String(s).trim());

// Classify text items into body vs. running furniture vs. stray (potential overflow).
export function classifyText(page, cbox, expect) {
  const tol = 1.5;
  const body = []; const furniture = []; const stray = [];
  const trim = page.boxes.trim;
  for (const it of page.text) {
    const [x0, y0, x1, y1] = it.bbox;
    const inside = x0 >= cbox[0] - tol && x1 <= cbox[2] + tol && y0 >= cbox[1] - tol && y1 <= cbox[3] + tol;
    if (inside) { body.push(it); continue; }
    const inTrimX = x0 >= trim[0] - tol && x1 <= trim[2] + tol;
    const header = y0 >= cbox[3] - tol && y1 <= trim[3] + tol && inTrimX;
    const footer = y1 <= cbox[1] + tol && y0 >= trim[1] - tol && inTrimX;
    const n = norm(it.str);
    const small = it.fontSize <= 10.5;
    const known = n && expect.runningStrings.some((s) => s === n || s.includes(n) || n.includes(s));
    if (header && (known || small)) furniture.push({ ...it, zone: 'header' });
    else if (footer && (isFolio(it.str) || small)) furniture.push({ ...it, zone: 'footer' });
    else stray.push(it);
  }
  return { body, furniture, stray };
}

export function folioOf(page, cbox, expect) {
  const { furniture } = classifyText(page, cbox, expect);
  const f = furniture.filter((t) => t.zone === 'footer' && isFolio(t.str));
  return f.length ? f[0].str.trim() : null;
}

// Page roles: cover (first page, of the first two, carrying the book title prominently), TOC pages.
export function pageRoles(model, expect) {
  const titleN = norm(expect.bookTitle);
  let cover = 1;
  for (const p of model.pages.slice(0, 2)) {
    if (!p.lines.length) continue;
    // The display title may wrap: join every line set at (near) the page's largest size, in reading order.
    const max = Math.max(...p.lines.map((l) => l.fontSize));
    const display = norm(p.lines.filter((l) => l.fontSize >= max * 0.9).map((l) => l.text).join(' '));
    if (titleN && display.includes(titleN)) { cover = p.index; break; }
  }
  const tocTitles = expect.tocEntries.map((e) => norm(e.title)).filter(Boolean);
  const tocPages = new Set();
  for (const p of model.pages) {
    if (p.index <= cover) continue;
    const texts = p.lines.map((l) => norm(l.text));
    const hasHeading = texts.some((t) => t === 'contents' || t === 'table of contents');
    const entryLines = texts.filter((t) => /\b(\d{1,4}|[ivxlcdm]{1,8})$/.test(t) && tocTitles.some((tt) => tt && t.includes(tt))).length;
    if (hasHeading || (entryLines >= 3 && entryLines >= 0.4 * texts.length)) tocPages.add(p.index);
    else if (tocPages.size && !tocPages.has(p.index - 1)) break;
  }
  return { cover, tocPages };
}
