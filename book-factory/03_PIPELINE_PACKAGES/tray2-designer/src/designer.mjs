// Core AGENT_03 Paged Media HTML/CSS composition engine per AGENT_03_DIRECTIVE.md.
import * as csstree from 'css-tree';
import { PNG } from 'pngjs';
import {
  BUS, ORCH, PACKAGE_DIR, THEME_PACKS_DIR, BusError, deleteOwnArtifacts, expectedGeometry,
  readSentinel, resolveThemePack, severityOf, sha256Hex, treeHash, verifySentinel, writeSentinel, join,
} from '@book-factory/bus-protocol';

export const DESIGNER_ENGINE = '@book-factory/tray2-designer';
export const DESIGNER_VERSION = '1.0.0';

const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const normFontKey = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Convert a PNG buffer to lossless ITU-R BT.709 grayscale at identical native pixel dimensions.
 * Returns null if the input is not a valid PNG (e.g. SVG/JPEG), in which case CSS grayscale fallback applies.
 */
export function toGrayscalePng(bytes) {
  if (!bytes || bytes.length < 8 || bytes[0] !== 0x89 || bytes.subarray(1, 4).toString('latin1') !== 'PNG') {
    return null;
  }
  try {
    const png = PNG.sync.read(bytes);
    for (let i = 0; i < png.data.length; i += 4) {
      const lum = Math.round(0.2126 * png.data[i] + 0.7152 * png.data[i + 1] + 0.0722 * png.data[i + 2]);
      png.data[i] = lum;
      png.data[i + 1] = lum;
      png.data[i + 2] = lum;
    }
    return PNG.sync.write(png);
  } catch {
    return null;
  }
}

export function validateCssSyntax(cssText, label) {
  const errors = [];
  csstree.parse(cssText, {
    filename: label,
    onParseError(err) {
      // Allow @page margin-box rules (@top-left, @bottom-center, etc.) which are CSS Paged Media 3 syntax
      if (!/@(?:top|bottom)-(?:left|center|right)|page/i.test(err.rawMessage ?? err.message)) {
        errors.push(`${label}:${err.line}:${err.column} ${err.rawMessage ?? err.message}`);
      }
    },
  });
  let depth = 0;
  const stripped = cssText.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
  for (const ch of stripped) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    if (depth < 0) errors.push(`${label}: unbalanced closing brace '}'`);
  }
  if (depth !== 0) errors.push(`${label}: unclosed '{' block (depth=${depth})`);
  if (errors.length) {
    throw new BusError('E602', `CSS syntax validation failed: ${errors.slice(0, 3).join('; ')}`);
  }
}

async function loadRemediationOverrides(storage, jobId) {
  const p = join(ORCH.remediation, `${jobId}.remediation.json`);
  if (!(await storage.exists(p))) return null;
  return storage.readJson(p);
}

function renderBlockHtml(b, ctx) {
  const e = escapeHtml;
  switch (b.block_type) {
    case 'heading': {
      const tag = b.level === 4 ? 'h4' : 'h3';
      ctx.emittedIds.push(b.block_id);
      return `<${tag} id="${b.block_id}">${e(b.text)}</${tag}>`;
    }
    case 'paragraph': {
      ctx.emittedIds.push(b.block_id);
      const refs = (b.footnote_refs ?? []).map((fnId) => {
        const num = Number(fnId.slice(3)) || fnId;
        return `<sup class="footnote-ref"><a href="#${e(fnId)}">${e(num)}</a></sup>`;
      }).join('');
      return `<p id="${b.block_id}">${e(b.text)}${refs}</p>`;
    }
    case 'callout': {
      ctx.emittedIds.push(b.block_id);
      return `<aside class="callout callout--${e(b.variant)}" id="${b.block_id}"><p class="callout-title"><strong>${e(b.title)}</strong></p><p>${e(b.body)}</p></aside>`;
    }
    case 'exercise_grid': {
      ctx.emittedIds.push(b.block_id);
      const cols = b.columns > 1 ? ` style="columns:${b.columns}"` : '';
      const itemsHtml = b.items.map((it) => {
        const optsHtml = it.response_type === 'choice' && it.options?.length
          ? `<ul class="exercise-options">${it.options.map((op) => `<li>${e(op)}</li>`).join('')}</ul>`
          : ` <span class="response response--${e(it.response_type)}"></span>`;
        return `<li class="exercise-item" id="${e(it.item_id)}">${e(it.prompt)}${optsHtml}</li>`;
      }).join('');
      return `<section class="exercise-grid" data-exercise-id="${e(b.exercise_id)}" id="${b.block_id}"><p class="exercise-title"><strong>${e(b.title ?? b.exercise_id)}</strong></p><p class="exercise-instructions">${e(b.instructions)}</p><ol class="exercise-items"${cols}>${itemsHtml}</ol></section>`;
    }
    case 'table': {
      ctx.emittedIds.push(b.block_id);
      const aligns = b.column_align ?? [];
      const ths = b.headers.map((h, i) => `<th${aligns[i] ? ` style="text-align:${aligns[i]}"` : ''}>${e(h ?? '')}</th>`).join('');
      const trs = b.rows.map((r) => `<tr>${r.map((c, i) => `<td${aligns[i] ? ` style="text-align:${aligns[i]}"` : ''}>${e(c ?? '')}</td>`).join('')}</tr>`).join('');
      return `<table id="${b.block_id}"><caption>${e(b.caption)}</caption><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`;
    }
    case 'footnote': {
      ctx.emittedIds.push(b.block_id);
      return `<aside class="footnote" id="${e(b.footnote_id)}" data-block-id="${b.block_id}"><sup>${e(b.marker)}</sup> ${e(b.text)}</aside>`;
    }
    case 'figure': {
      const name = b.asset_ref.replace(/^assets\//, '');
      if (!ctx.figures.has(name)) {
        ctx.skippedIds.push(b.block_id);
        ctx.warn(`figure ${b.block_id}: asset ${b.asset_ref} not available in extracted stage — figure skipped`);
        return '';
      }
      ctx.emittedIds.push(b.block_id);
      ctx.usedFigures.add(name);
      const grayName = ctx.grayFigures.get(name);
      const imgHtml = grayName
        ? `<img class="fig-art fig-art--colour" src="assets/figures/${e(name)}" alt="${e(b.alt_text)}"><img class="fig-art fig-art--gray" data-grayscale="true" src="assets/figures/${e(grayName)}" alt="${e(b.alt_text)}">`
        : `<img src="assets/figures/${e(name)}" alt="${e(b.alt_text)}">`;
      return `<figure id="${b.block_id}">${imgHtml}<figcaption>${e(b.caption)}</figcaption></figure>`;
    }
    case 'character_cue': {
      const cueAsset = ctx.cues[b.cue] ?? null;
      if (!cueAsset) {
        ctx.skippedIds.push(b.block_id);
        ctx.warn(`character_cue ${b.block_id} (${b.cue}): no READY asset in theme library — fallback chain exhausted, figure skipped`);
        return '';
      }
      ctx.emittedIds.push(b.block_id);
      ctx.usedCues.add(b.cue);
      const outlineImg = cueAsset.outline
        ? `<img class="cue-art cue-art--outline" src="assets/characters/${e(cueAsset.outline)}" alt="">`
        : '';
      return `<figure class="character-figure" data-cue="${e(b.cue)}" id="${b.block_id}"><img class="cue-art cue-art--primary" src="assets/characters/${e(cueAsset.primary)}" alt="${e(b.alt_text)}">${outlineImg}</figure>`;
    }
    default:
      ctx.skippedIds.push(b.block_id);
      return '';
  }
}

export function composeHtmlBundle({ book, theme, overrides = {}, figures = new Map() }) {
  const warnings = [];
  const warn = (w) => warnings.push(w);
  const t = theme.theme;
  const meta = book.book_metadata;

  // Validate trim support (AGENT_03 §3.4 / E605)
  const trimSpec = meta.trim_size;
  if (!['A4', 'A5', 'Letter', 'Custom'].includes(trimSpec?.preset)) {
    throw new BusError('E605', `unsupported trim preset "${trimSpec?.preset}"`);
  }
  if (trimSpec.preset === 'Custom' && (!(trimSpec.width_mm > 40 && trimSpec.width_mm <= 500) || !(trimSpec.height_mm > 40 && trimSpec.height_mm <= 500))) {
    throw new BusError('E605', `invalid Custom trim dimensions ${trimSpec.width_mm}x${trimSpec.height_mm}mm`);
  }

  const g = expectedGeometry(t, meta);
  const preset = g.groupPreset;
  const fontScale = overrides.font_scale ?? 1;
  const basePt = Math.round(preset.base_font_size_pt * fontScale * 100) / 100;
  const lineHeight = Math.round((preset.line_height + (overrides.line_height_delta ?? 0)) * 100) / 100;
  const paraEm = Math.round(preset.paragraph_spacing_em * (overrides.paragraph_spacing_scale ?? 1) * 100) / 100;

  const bundleFiles = new Map();
  const fontFaces = [];
  const themeFontFiles = theme.files.filter((f) => f.path.startsWith('fonts/') && /\.(woff2?|ttf|otf)$/i.test(f.path));

  for (const role of ['display_font', 'body_font', 'mono_font']) {
    const spec = t.typography[role];
    if (!spec) continue;
    const hits = themeFontFiles.filter((f) => normFontKey(f.path.split('/').pop()).startsWith(normFontKey(spec.family)));
    if (!hits.length) {
      warn(`${role} "${spec.family}" not supplied by the Theme Pack (drive_file_id ${spec.drive_file_id}); declared fallback stack applies`);
      continue;
    }
    for (const f of hits) {
      const name = f.path.split('/').pop();
      const weight = Number(/-(\d{3})\./.exec(name)?.[1] ?? spec.weight ?? 400);
      const fmt = name.endsWith('.woff2') ? 'woff2' : name.endsWith('.woff') ? 'woff' : name.endsWith('.otf') ? 'opentype' : 'truetype';
      bundleFiles.set(`assets/fonts/${name}`, { themePath: f.path });
      fontFaces.push(`@font-face { font-family: "${spec.family}"; src: url("assets/fonts/${name}") format("${fmt}"); font-weight: ${weight}; font-style: normal; font-display: block; }`);
    }
  }

  // Pre-compute lossless high-DPI grayscale PNG derivatives for ink-saving figures (T-07)
  const grayFigures = new Map();
  for (const [name, buf] of figures.entries()) {
    const gray = toGrayscalePng(buf);
    if (gray) {
      const grayName = name.replace(/\.png$/i, '') + '.gray.png';
      grayFigures.set(name, grayName);
    }
  }

  const mm = (v) => `${v}mm`;
  let css = theme.layoutFiles.paged;
  const rootTokens = {
    '--trim-width': mm(g.trimMm.width),
    '--trim-height': mm(g.trimMm.height),
    '--margin-inner': mm(g.marginsMm.inner),
    '--margin-outer': mm(g.marginsMm.outer),
    '--margin-top': mm(g.marginsMm.top),
    '--margin-bottom': mm(g.marginsMm.bottom),
    '--font-display': `"${t.typography.display_font.family}", ${t.typography.display_font.fallback_stack}`,
    '--font-body': `"${t.typography.body_font.family}", ${t.typography.body_font.fallback_stack}`,
    '--font-mono': `"${t.typography.mono_font.family}", ${t.typography.mono_font.fallback_stack}`,
    '--font-size-base': `${basePt}pt`,
    '--line-height-base': String(lineHeight),
    '--scale-heading': String(preset.heading_scale),
  };
  for (const [k, v] of Object.entries(rootTokens)) {
    css = css.replace(new RegExp(`(${k}\\s*:\\s*)[^;]+;`), `$1${v};`);
  }

  // Rewrite @page size, margin, and duplex :left/:right to literal mm values for Paged.js (T-01 / T-05)
  css = css
    .replace(/size:\s*(?:var\(--trim-width\)\s+var\(--trim-height\)|[0-9.]+mm\s+[0-9.]+mm);/, `size: ${mm(g.trimMm.width)} ${mm(g.trimMm.height)};`)
    .replace(/margin:\s*(?:var\(--margin-top\)\s+var\(--margin-outer\)\s+var\(--margin-bottom\)\s+var\(--margin-inner\)|[0-9.]+mm\s+[0-9.]+mm\s+[0-9.]+mm\s+[0-9.]+mm);/, `margin: ${mm(g.marginsMm.top)} ${mm(g.marginsMm.outer)} ${mm(g.marginsMm.bottom)} ${mm(g.marginsMm.inner)};`)
    .replace(/@page\s+:left\s*\{[^}]*\}/, `@page :left {\n  margin-left: ${mm(g.duplex ? g.marginsMm.outer : g.marginsMm.inner)};\n  margin-right: ${mm(g.duplex ? g.marginsMm.inner : g.marginsMm.outer)};\n}`)
    .replace(/@page\s+:right\s*\{[^}]*\}/, `@page :right {\n  margin-left: ${mm(g.marginsMm.inner)};\n  margin-right: ${mm(g.marginsMm.outer)};\n}`);

  const ctx = {
    figures,
    grayFigures,
    usedFigures: new Set(),
    usedCues: new Set(),
    cues: theme.cues,
    emittedIds: [],
    skippedIds: [],
    warn,
  };

  const e = escapeHtml;
  const tocHtml = book.table_of_contents.map((x) => {
    const targetId = `${x.section_id ?? x.chapter_id}-title`;
    return `<p class="toc-entry toc-level-${x.level}"><a href="#${e(targetId)}"><span class="toc-title">${e(x.title)}</span><span class="toc-leader" aria-hidden="true"></span></a></p>`;
  }).join('\n    ');

  const chaptersHtml = book.chapters.map((c) => `<section class="chapter" id="${e(c.chapter_id)}" aria-labelledby="${e(c.chapter_id)}-title">
      <h1 class="chapter-title" id="${e(c.chapter_id)}-title">${e(c.title)}</h1>
${c.sections.map((s) => `      <section class="section" id="${e(s.section_id)}">
        <h2 class="section-title" id="${e(s.section_id)}-title">${e(s.title)}</h2>
        ${s.blocks.map((b) => renderBlockHtml(b, ctx)).filter(Boolean).join('\n        ')}
      </section>`).join('\n')}
    </section>`).join('\n    ');

  const exMap = new Map(book.chapters.flatMap((c) => c.sections.flatMap((s) => s.blocks.filter((b) => b.block_type === 'exercise_grid').map((b) => [b.exercise_id, b]))));
  const answerKeysHtml = book.answer_keys.map((ak) => {
    const ex = exMap.get(ak.exercise_ref);
    const ansByItem = new Map(ak.answers.map((x) => [x.item_id, x.answer]));
    const body = ak.resolution === 'PENDING_SOURCE'
      ? '<p class="answer-pending">Answers pending source material.</p>'
      : `<ol>${(ex?.items ?? []).map((it) => `<li>${e(ansByItem.get(it.item_id) ?? '—')}</li>`).join('')}</ol>`;
    return `<section class="answer-key" id="${e(ak.answer_id)}"><h3 class="answer-key-title">${e(ex?.title ?? ak.exercise_ref)}</h3>${body}</section>`;
  }).join('\n    ') || '<p>No exercises in this book.</p>';

  const tokens = {
    'book.title': e(meta.title),
    'book.subtitle': e(meta.subtitle ?? ''),
    'book.author': e(meta.author ?? ''),
    'book.publisher': e(meta.publisher ?? ''),
    'book.isbn': e(meta.isbn ?? 'not assigned'),
    'book.sku': e(meta.sku),
    'book.copyright': e(meta.copyright_notice ?? ''),
    'book.language': e(meta.language),
    'book.series': e(meta.edition_label ?? ''),
    'toc.html': tocHtml,
    'chapters.html': chaptersHtml,
    'answer_keys.html': answerKeysHtml,
    'edition.stylesheet_path': 'editions/full-colour.css',
    'theme.paged_css_path': 'paged.css',
  };

  // Strip template HTML comments first (T-10) so documentation {{token}} comments never leak
  const skeleton = theme.layoutFiles.html.replace(/<!--[\s\S]*?-->\s*/g, '');
  let html = skeleton.replace(/\{\{([a-z_.]+)\}\}/g, (m, k) => (k in tokens ? tokens[k] : m));

  // Ensure .running-book-title sits inside .cover-inner (T-02) even if composing against an older custom theme pack
  const strayRunning = /\s*<div class="running-book-title" aria-hidden="true">([\s\S]*?)<\/div>(?=[\s\S]*<section class="page cover")/.exec(html);
  if (strayRunning) {
    html = html.replace(strayRunning[0], '').replace('<div class="cover-inner">', `<div class="cover-inner">\n      <div class="running-book-title" aria-hidden="true">${strayRunning[1]}</div>`);
  }

  const figMaxWidth = overrides.figure_max_width_mm
    ? `min(100%, ${overrides.figure_max_width_mm}mm)`
    : overrides.figure_max_width_pct
      ? `${overrides.figure_max_width_pct}%`
      : '100%';

  const extCss = [
    `/* composition-extensions — ${DESIGNER_ENGINE}@${DESIGNER_VERSION}; bundle-local only */`,
    ...fontFaces,
    `:root { --paragraph-spacing: ${paraEm}em; }`,
    'html[data-edition="ink-saving"] .character-figure .cue-art--primary { display: none; }',
    'html:not([data-edition="ink-saving"]) .character-figure .cue-art--outline { display: none; }',
    'html[data-edition="ink-saving"] figure .fig-art--colour { display: none; }',
    'html:not([data-edition="ink-saving"]) figure .fig-art--gray { display: none; }',
    '@page chapter-start { @top-left { content: string(book-title); } @top-right { content: string(chapter-title); } }',
    '@page chapter-start:first { @top-left { content: none; } @top-right { content: none; } }',
    '.toc .toc-entry { display: flex; margin: 0.15em 0; }',
    '.toc .toc-entry a { display: flex; flex: 1; align-items: baseline; text-decoration: none; }',
    '.toc .toc-leader { flex: 1; border-bottom: 0.6pt dotted currentColor; margin: 0 0.35em; }',
    '.toc a::after { content: target-counter(attr(href), page); }',
    `.page.cover .cover-inner { padding: ${mm(Math.round(g.trimMm.height * 0.12))} ${mm(g.marginsMm.outer + 5)} ${mm(g.marginsMm.bottom)} ${mm(g.marginsMm.inner + 5)}; box-sizing: border-box; }`,
    `.cover-title { font-size: ${Math.round(Math.min(34, g.trimMm.width * 0.16))}pt; line-height: 1.15; }`,
    '.page.cover .cover-inner > * { margin: 0 0 0.6em; }',
    'html[data-edition="ink-saving"] figure:not(.character-figure) img:not([data-grayscale="true"]) { filter: grayscale(1); }',
    'html[data-edition="ink-saving"] .character-figure img.cue-art--outline { filter: none; }',
    'a { color: var(--color-primary); }',
    'sup.footnote-ref a { color: var(--color-primary); text-decoration: none; }',
    `figure img { display: block; margin: 0 auto; height: auto; max-width: ${figMaxWidth}; }`,
    '.exercise-options { list-style: none; padding-left: 0.8em; margin: 0.25em 0; }',
    overrides.overflow_wrap === 'anywhere' ? 'body, p, li, td, th, figcaption { overflow-wrap: anywhere; word-break: normal; }' : '',
    overrides.table_font_scale ? `table { font-size: ${Math.round(0.92 * overrides.table_font_scale * 1000) / 1000}em; }` : '',
  ].filter(Boolean).join('\n');

  html = html.replace('</head>', `  <style id="composition-extensions">\n${extCss}\n  </style>\n</head>`);

  // Mechanical DoD gates: zero unresolved {{tokens}}, zero external network URLs, valid CSS syntax, 1:1 block coverage
  const unresolved = html.match(/\{\{[a-z_.]+\}\}/g);
  if (unresolved) {
    throw new BusError('E602', `unresolved layout token(s) after composition: ${[...new Set(unresolved)].join(', ')}`);
  }
  const htmlWithoutHyperlinkAnchors = html.replace(/<a\b[^>]*>/g, '');
  if (/(?:src|href)="https?:|url\(\s*["']?https?:/i.test(htmlWithoutHyperlinkAnchors) || /url\(\s*["']?https?:/i.test(css)) {
    throw new BusError('E602', 'external network reference detected inside self-contained bundle');
  }
  validateCssSyntax(css, 'paged.css');
  validateCssSyntax(theme.layoutFiles.fc, 'editions/full-colour.css');
  validateCssSyntax(theme.layoutFiles.ink, 'editions/ink-saving.css');

  const allBlocks = book.chapters.flatMap((c) => c.sections.flatMap((s) => s.blocks));
  if (ctx.emittedIds.length + ctx.skippedIds.length !== allBlocks.length) {
    throw new BusError('E602', `block coverage mismatch: expected ${allBlocks.length}, accounted ${ctx.emittedIds.length + ctx.skippedIds.length}`);
  }

  bundleFiles.set('book.html', { bytes: Buffer.from(html, 'utf8') });
  bundleFiles.set('paged.css', { bytes: Buffer.from(css, 'utf8') });
  bundleFiles.set('editions/full-colour.css', { bytes: Buffer.from(theme.layoutFiles.fc, 'utf8') });
  bundleFiles.set('editions/ink-saving.css', { bytes: Buffer.from(theme.layoutFiles.ink, 'utf8') });

  for (const name of ctx.usedFigures) {
    bundleFiles.set(`assets/figures/${name}`, { bytes: figures.get(name) });
    const grayName = grayFigures.get(name);
    if (grayName) bundleFiles.set(`assets/figures/${grayName}`, { bytes: toGrayscalePng(figures.get(name)) });
  }
  for (const cueKey of ctx.usedCues) {
    const a = theme.cues[cueKey];
    bundleFiles.set(`assets/characters/${a.primary}`, { themePath: `characters/${a.primary}` });
    if (a.outline) bundleFiles.set(`assets/characters/${a.outline}`, { themePath: `characters/${a.outline}` });
  }

  const textWords = html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  const areaFactor = ((g.trimMm.width - g.marginsMm.inner - g.marginsMm.outer) * (g.trimMm.height - g.marginsMm.top - g.marginsMm.bottom)) / (175 * 246.6);
  const wordsPerPage = Math.max(80, (420 * areaFactor) / ((basePt / 12) ** 2 * (lineHeight / 1.55)));
  const estimate = Math.max(
    4,
    Math.round(
      3 +
      Math.ceil(book.table_of_contents.length / 28) +
      book.chapters.length * 0.6 +
      textWords / wordsPerPage +
      allBlocks.filter((b) => ['figure', 'table', 'exercise_grid'].includes(b.block_type)).length * 0.25 +
      1
    ),
  );

  return {
    files: bundleFiles,
    warnings,
    geometry: g,
    typography: {
      base_font_size_pt: basePt,
      line_height: lineHeight,
      paragraph_spacing_em: paraEm,
      heading_scale: preset.heading_scale,
      font_scale: fontScale,
    },
    estimate,
    coverage: {
      validated_blocks: allBlocks.length,
      emitted_blocks: ctx.emittedIds.length,
      skipped_blocks: ctx.skippedIds.length,
    },
    patches: ['T-01', 'T-02', 'T-03', 'T-04', 'T-06', 'T-07', 'T-08', 'T-09', 'T-10'],
  };
}

/**
 * Run AGENT_03 composition: verify validated-book + Theme Pack, stage in scratch work/{jobId}/, promote to 04_STAGE_COMPOSED.
 */
export async function runComposition({ storage, schemas, clock, jobId, themeRoots = [THEME_PACKS_DIR], logger = null }) {
  const valSentinel = await readSentinel(storage, jobId, 'validate');
  if (!valSentinel) throw new BusError('E601', `missing validate sentinel for ${jobId}`);
  const ver = await verifySentinel(storage, valSentinel);
  if (!ver.ok) {
    throw new BusError('E601', `validate sentinel checksum mismatch (${[...ver.missing, ...ver.mismatched.map((x) => x.name)].join(', ')})`);
  }

  const bookBytes = ver.bytes.get(`${jobId}.validated-book.json`);
  const book = JSON.parse(bookBytes.toString('utf8'));
  try {
    schemas.assert('validatedBook', book, 'validated-book.json');
  } catch (err) {
    throw new BusError('E601', `validated-book schema mismatch: ${err.message}`);
  }

  const theme = await resolveThemePack(storage, book.lineage.theme_pack_id, { roots: themeRoots, schemas });
  if (!theme) throw new BusError('E603', `Theme Pack "${book.lineage.theme_pack_id}" not found in [${themeRoots.join(', ')}]`);
  if (!theme.validation.theme.valid || !theme.validation.characterManifest.valid) {
    throw new BusError(
      'E603',
      `Theme Pack "${theme.themeId}" failed schema validation: ${[...theme.validation.theme.errors, ...theme.validation.characterManifest.errors].slice(0, 3).join('; ')}`
    );
  }

  await deleteOwnArtifacts(storage, BUS.composed, jobId);

  const readThemeText = (rel) => storage.readText(join(theme.folder, rel));
  theme.layoutFiles = {
    html: await readThemeText('layouts/layout.html'),
    paged: await readThemeText('layouts/paged.css'),
    fc: await readThemeText('editions/full-colour.css'),
    ink: await readThemeText('editions/ink-saving.css'),
  };

  theme.cues = {};
  for (const [cue, spec] of Object.entries(theme.characterManifest.cue_assets)) {
    const primary = spec.primary.replace(/^characters\//, '');
    const outline = spec.ink_saving_variant?.replace(/^characters\//, '') ?? null;
    const fallbackRaster = tFallbackRaster(theme, cue, primary);
    if (spec.status === 'READY' && theme.files.some((f) => f.path === `characters/${primary}`)) {
      theme.cues[cue] = {
        primary,
        outline: outline && theme.files.some((f) => f.path === `characters/${outline}`) ? outline : null,
      };
    } else if (fallbackRaster) {
      theme.cues[cue] = { primary: fallbackRaster, outline: null };
    }
  }

  const figures = new Map();
  const extractSentinel = await readSentinel(storage, jobId, 'extract');
  if (extractSentinel) {
    for (const a of extractSentinel.artifacts.filter((x) => x.startsWith(`${jobId}.assets/`))) {
      figures.set(a.split('/').pop(), await storage.readBytes(join(BUS.extracted, a)));
    }
  }

  const remediation = await loadRemediationOverrides(storage, jobId);
  const overrides = remediation?.layout_overrides ?? {};

  const composed = composeHtmlBundle({ book, theme, overrides, figures });

  // 1. Compose into AGENT_03 scratch work/{jobId}/ first per AGENT_03 §2.3, then promote to 04_STAGE_COMPOSED/{jobId}/
  const workDir = join(PACKAGE_DIR.AGENT_03, 'work', jobId);
  const outDir = join(BUS.composed, jobId);
  const entries = [];

  for (const [rel, f] of [...composed.files.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const bytes = f.bytes ?? (await storage.readBytes(join(theme.folder, f.themePath)));
    await storage.writeAtomic(join(workDir, rel), bytes);
    await storage.writeAtomic(join(outDir, rel), bytes);
    entries.push({ path: rel, sha256: sha256Hex(bytes), bytes: bytes.length });
  }

  const composedHash = treeHash(entries);
  const manifest = {
    composed_manifest_version: '1.0.0',
    job_id: jobId,
    produced_by: 'AGENT_03',
    engine: { name: DESIGNER_ENGINE, version: DESIGNER_VERSION },
    produced_at: clock.iso(),
    theme: { theme_pack_id: theme.themeId, version: theme.version, theme_hash: theme.themeHash, folder: theme.folder },
    theme_hash: theme.themeHash,
    files: entries,
    composed_hash: composedHash,
    composed_hash_formula: 'sha256("\\n".join(sorted(f"{path}:{sha256}")))',
    estimated_page_count: { 'full-colour': composed.estimate, 'ink-saving': composed.estimate },
    geometry: {
      trim_mm: composed.geometry.trimMm,
      margins_mm: composed.geometry.marginsMm,
      margin_profile: composed.geometry.marginProfile,
      bleed_mm: composed.geometry.bleedMm,
      crop_marks: composed.geometry.cropMarks,
      duplex: composed.geometry.duplex,
    },
    typography: composed.typography,
    layout_overrides: overrides,
    remediation_attempt: remediation?.attempt ?? null,
    template_patches: composed.patches,
    warnings: composed.warnings,
    coverage: composed.coverage,
    engine_hints: {
      renderer: 'paged.js',
      edition_switch: 'html[data-edition]',
      bleed_mm: composed.geometry.bleedMm,
      crop_marks: composed.geometry.cropMarks,
    },
  };

  const manifestName = `${jobId}.composed-manifest.json`;
  await storage.writeAtomic(join(BUS.composed, manifestName), JSON.stringify(manifest, null, 2) + '\n');

  const stageArtifacts = [...entries.map((x) => `${jobId}/${x.path}`), manifestName];
  const sentinel = await writeSentinel(storage, {
    jobId,
    stage: 'compose',
    artifacts: stageArtifacts,
    producer: 'AGENT_03',
    writtenAt: clock.iso(),
    extra: { engine: `${DESIGNER_ENGINE}@${DESIGNER_VERSION}`, composed_hash: composedHash, theme_hash: theme.themeHash },
  });

  const note = `[${DESIGNER_ENGINE}@${DESIGNER_VERSION}] bundle ${entries.length} files, composed_hash ${composedHash.slice(0, 12)}…, est. ${composed.estimate} pp, overrides ${JSON.stringify(overrides)}, ${composed.warnings.length} warning(s)`;
  await logger?.info('compose_complete', { job_id: jobId, detail: note });

  return {
    manifest,
    sentinel: sentinel.doc,
    composedHash,
    themeHash: theme.themeHash,
    registeredNames: [manifestName, `${jobId}.compose.complete.json`],
    note,
  };
}

function tFallbackRaster(theme, cue, primary) {
  const pngCandidate = primary.replace(/\.svg$/i, '.png');
  if (pngCandidate !== primary && theme.files.some((f) => f.path === `characters/${pngCandidate}`)) {
    return pngCandidate;
  }
  return null;
}

export async function quarantineDesignerFailure({ storage, clock, jobId, code, detail, evidence = null }) {
  if (severityOf(code) === 'RETRYABLE') return null;
  const report = {
    job_id: jobId,
    agent: 'AGENT_03',
    code,
    severity: severityOf(code),
    detail,
    evidence,
    validated_book_reference: `04_DRIVE_IO_BUS/03_STAGE_VALIDATED/${jobId}.validated-book.json`,
    timestamp: clock.iso(),
  };
  await storage.writeAtomic(join(PACKAGE_DIR.AGENT_03, 'quarantine', jobId, 'quarantine-report.json'), JSON.stringify(report, null, 2) + '\n');
  return report;
}
