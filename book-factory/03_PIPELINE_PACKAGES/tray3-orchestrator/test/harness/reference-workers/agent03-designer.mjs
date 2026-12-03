// REFERENCE TEST DOUBLE — AGENT_03 Book Designer & HTML/CSS Architect.
// Composes validated-book + Theme Pack into a self-contained Paged Media bundle. Every deviation the
// Phase 0 template needs to render correctly under Paged.js 0.4.3 is a NAMED, RECORDED patch
// (composed-manifest.template_patches) so Tray 2 implementers know exactly what to build:
//   T-01/T-05 resolve var() inside @page (size/margins/duplex) -> literals (Paged.js cannot resolve them)
//   T-02 move .running-book-title inside section.cover (any element before the cover = blank page 1)
//   T-03 running heads on chapter continuation pages (@page chapter-start applies to every chapter page)
//   T-04 TOC page numbers via target-counter() without leader() (unsupported -> whole declaration dropped)
//   T-06 cover safe area (template cover has no padding: text sits on the trim edge)
//   T-07 raster figures grayscale in ink-saving (tokens cannot recolour raster art)
//   T-08 no CSS filter on outline character art in ink-saving (filters rasterise vector SVG)
//   T-09 figure images constrained to the content box (template has no figure img sizing)
import {
  BUS, BusError, readSentinel, verifySentinel, resolveThemePack, expectedGeometry, treeHash, sha256Hex, join,
} from '@book-factory/bus-protocol';
import { readRemediation } from '../../../src/remediation.mjs';
import { runStage, escapeHtml as e, HARNESS_VERSION } from './common.mjs';

const nf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const ALL_PATCHES = ['T-01', 'T-02', 'T-03', 'T-04', 'T-06', 'T-07', 'T-08', 'T-09', 'T-10'];

function blockHtml(b, ctx) {
  switch (b.block_type) {
    case 'heading': return `<h${b.level === 4 ? 4 : 3} id="${b.block_id}">${e(b.text)}</h${b.level === 4 ? 4 : 3}>`;
    case 'paragraph': return `<p id="${b.block_id}">${e(b.text)}${(b.footnote_refs ?? []).map((f) => `<sup class="footnote-ref"><a href="#${f}">${Number(f.slice(3))}</a></sup>`).join('')}</p>`;
    case 'callout': return `<aside class="callout callout--${b.variant}" id="${b.block_id}"><p class="callout-title"><strong>${e(b.title)}</strong></p><p>${e(b.body)}</p></aside>`;
    case 'exercise_grid': return `<section class="exercise-grid" data-exercise-id="${b.exercise_id}" id="${b.block_id}"><p class="exercise-title"><strong>${e(b.title ?? b.exercise_id)}</strong></p><p class="exercise-instructions">${e(b.instructions)}</p><ol class="exercise-items"${b.columns > 1 ? ` style="columns:${b.columns}"` : ''}>${b.items.map((it) => `<li class="exercise-item" id="${it.item_id}">${e(it.prompt)} <span class="response response--${it.response_type}"></span></li>`).join('')}</ol></section>`;
    case 'table': return `<table id="${b.block_id}"><caption>${e(b.caption)}</caption><thead><tr>${b.headers.map((h) => `<th>${e(h ?? '')}</th>`).join('')}</tr></thead><tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${e(c ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    case 'footnote': return `<aside class="footnote" id="${b.footnote_id}"><sup>${e(b.marker)}</sup> ${e(b.text)}</aside>`;
    case 'figure': {
      const name = b.asset_ref.replace(/^assets\//, '');
      if (!ctx.figures.has(name)) { ctx.warn(`figure ${b.block_id}: asset ${b.asset_ref} not available — figure skipped`); return ''; }
      ctx.usedFigures.add(name);
      return `<figure id="${b.block_id}"><img src="assets/figures/${e(name)}" alt="${e(b.alt_text)}"><figcaption>${e(b.caption)}</figcaption></figure>`;
    }
    case 'character_cue': {
      const a = ctx.cue(b.cue);
      if (!a) { ctx.warn(`character_cue ${b.block_id} (${b.cue}): no READY asset in theme library — fallback chain exhausted, figure skipped`); return ''; }
      return `<figure class="character-figure" data-cue="${b.cue}" id="${b.block_id}"><img class="cue-art cue-art--primary" src="assets/characters/${a.primary}" alt="${e(b.alt_text)}">${a.outline ? `<img class="cue-art cue-art--outline" src="assets/characters/${a.outline}" alt="">` : ''}</figure>`;
    }
    default: return '';
  }
}

export function composeBundle({ book, theme, overrides = {}, patchesEnabled = true, figures = new Map(), jobId }) {
  const warnings = [];
  const warn = (w) => warnings.push(w);
  const t = theme.theme;
  const meta = book.book_metadata;
  const g = expectedGeometry(t, meta);
  const P = new Set(patchesEnabled ? ALL_PATCHES : []);
  if (overrides.resolve_page_vars) P.add('T-01');
  if (overrides.toc_target_counter) P.add('T-04');
  if (overrides.figure_max_width_pct || overrides.figure_max_width_mm) P.add('T-09');
  const preset = g.groupPreset;
  const fontScale = overrides.font_scale ?? 1;
  const base = Math.round(preset.base_font_size_pt * fontScale * 100) / 100;
  const lineHeight = Math.round((preset.line_height + (overrides.line_height_delta ?? 0)) * 100) / 100;
  const paraEm = Math.round(preset.paragraph_spacing_em * (overrides.paragraph_spacing_scale ?? 1) * 100) / 100;
  const files = new Map();
  const fontFaces = [];
  const fontFiles = theme.files.filter((f) => f.path.startsWith('fonts/') && /\.(woff2?|ttf|otf)$/i.test(f.path));
  for (const role of ['display_font', 'body_font', 'mono_font']) {
    const spec = t.typography[role];
    const hits = fontFiles.filter((f) => nf(f.path.split('/').pop()).startsWith(nf(spec.family)));
    if (!hits.length) { warn(`${role} "${spec.family}" not supplied by the Theme Pack (drive_file_id ${spec.drive_file_id}); declared fallback stack applies`); continue; }
    for (const f of hits) {
      const name = f.path.split('/').pop();
      const weight = Number(/-(\d{3})\./.exec(name)?.[1] ?? spec.weight ?? 400);
      files.set(`assets/fonts/${name}`, { themePath: f.path });
      fontFaces.push(`@font-face { font-family: "${spec.family}"; src: url("assets/fonts/${name}") format("${name.endsWith('woff2') ? 'woff2' : 'woff'}"); font-weight: ${weight}; font-style: normal; font-display: block; }`);
    }
  }
  const mm = (v) => `${v}mm`;
  let css = theme.layoutFiles.paged;
  const rootVals = {
    '--trim-width': mm(g.trimMm.width), '--trim-height': mm(g.trimMm.height), '--margin-inner': mm(g.marginsMm.inner), '--margin-outer': mm(g.marginsMm.outer),
    '--margin-top': mm(g.marginsMm.top), '--margin-bottom': mm(g.marginsMm.bottom),
    '--font-display': `"${t.typography.display_font.family}", ${t.typography.display_font.fallback_stack}`, '--font-body': `"${t.typography.body_font.family}", ${t.typography.body_font.fallback_stack}`,
    '--font-mono': `"${t.typography.mono_font.family}", ${t.typography.mono_font.fallback_stack}`, '--font-size-base': `${base}pt`, '--line-height-base': String(lineHeight), '--scale-heading': String(preset.heading_scale),
  };
  for (const [k, v] of Object.entries(rootVals)) css = css.replace(new RegExp(`(${k}\\s*:\\s*)[^;]+;`), `$1${v};`);
  if (P.has('T-01')) {
    css = css.replace(/size:\s*(?:var\(--trim-width\)\s+var\(--trim-height\)|[0-9.]+mm\s+[0-9.]+mm);/, `size: ${mm(g.trimMm.width)} ${mm(g.trimMm.height)};`)
      .replace(/margin:\s*(?:var\(--margin-top\)\s+var\(--margin-outer\)\s+var\(--margin-bottom\)\s+var\(--margin-inner\)|[0-9.]+mm\s+[0-9.]+mm\s+[0-9.]+mm\s+[0-9.]+mm);/, `margin: ${mm(g.marginsMm.top)} ${mm(g.marginsMm.outer)} ${mm(g.marginsMm.bottom)} ${mm(g.marginsMm.inner)};`)
      .replace(/@page :left \{[^}]*\}/, `@page :left {\n  margin-left: ${mm(g.duplex ? g.marginsMm.outer : g.marginsMm.inner)};\n  margin-right: ${mm(g.duplex ? g.marginsMm.inner : g.marginsMm.outer)};\n}`)
      .replace(/@page :right \{[^}]*\}/, `@page :right {\n  margin-left: ${mm(g.marginsMm.inner)};\n  margin-right: ${mm(g.marginsMm.outer)};\n}`);
  }
  // ---- HTML ----
  const ctx = { figures, usedFigures: new Set(), warn, cue: (key) => theme.cues[key] ?? null };
  // TOC entries anchor on heading elements (never on section wrappers: break-avoidance can move a
  // heading to the next page while the wrapper's empty start stays behind -> stale target-counter).
  const toc = book.table_of_contents.map((x) => `<p class="toc-entry toc-level-${x.level}"><a href="#${x.section_id ?? x.chapter_id}-title"><span class="toc-title">${e(x.title)}</span><span class="toc-leader" aria-hidden="true"></span></a></p>`).join('\n    ');
  const chapters = book.chapters.map((c) => `<section class="chapter" id="${c.chapter_id}" aria-labelledby="${c.chapter_id}-title">
      <h1 class="chapter-title" id="${c.chapter_id}-title">${e(c.title)}</h1>
${c.sections.map((s) => `      <section class="section" id="${s.section_id}">
        <h2 class="section-title" id="${s.section_id}-title">${e(s.title)}</h2>
        ${s.blocks.map((b) => blockHtml(b, ctx)).filter(Boolean).join('\n        ')}
      </section>`).join('\n')}
    </section>`).join('\n    ');
  const exTitles = new Map(book.chapters.flatMap((c) => c.sections.flatMap((s) => s.blocks.filter((b) => b.block_type === 'exercise_grid').map((b) => [b.exercise_id, b]))));
  const answerKeys = book.answer_keys.map((a) => { const ex = exTitles.get(a.exercise_ref); const items = new Map(a.answers.map((x) => [x.item_id, x.answer]));
    return `<section class="answer-key" id="${a.answer_id}"><h3 class="answer-key-title">${e(ex?.title ?? a.exercise_ref)}</h3>${a.resolution === 'PENDING_SOURCE' ? '<p class="answer-pending">Answers pending source material.</p>' : `<ol>${(ex?.items ?? []).map((it) => `<li>${e(items.get(it.item_id) ?? '—')}</li>`).join('')}</ol>`}</section>`; }).join('\n    ') || '<p>No exercises in this book.</p>';
  const tokens = {
    'book.title': e(meta.title), 'book.subtitle': e(meta.subtitle ?? ''), 'book.author': e(meta.author ?? ''), 'book.publisher': e(meta.publisher ?? ''), 'book.isbn': e(meta.isbn ?? 'not assigned'),
    'book.sku': e(meta.sku), 'book.copyright': e(meta.copyright_notice ?? ''), 'book.language': e(meta.language), 'book.series': '', 'toc.html': toc, 'chapters.html': chapters,
    'answer_keys.html': answerKeys, 'edition.stylesheet_path': 'editions/full-colour.css', 'theme.paged_css_path': 'paged.css',
  };
  // T-10: the skeleton's documentation comments contain literal {{token}} placeholders (incl. the
  // {{chapters.html}} list), which would duplicate the book inside a comment and fail the
  // zero-unresolved-token grep. Template comments are composer documentation: strip them.
  // Applied in every mode (it affects the DoD grep, not rendering).
  const skeleton = theme.layoutFiles.html.replace(/<!--[\s\S]*?-->\s*/g, '');
  P.add('T-10');
  let html = skeleton.replace(/\{\{([a-z_.]+)\}\}/g, (m, k) => (k in tokens ? tokens[k] : m));
  if (P.has('T-02')) {
    const rbt = /\s*(?:<!-- Running-header source: invisible, string-set only -->\s*)?<div class="running-book-title" aria-hidden="true">([\s\S]*?)<\/div>/.exec(html);
    if (rbt) html = html.replace(rbt[0], '').replace('<div class="cover-inner">', `<div class="cover-inner">\n      <div class="running-book-title" aria-hidden="true">${rbt[1]}</div>`);
  }
  const ext = [
    `/* composition-extensions — ${HARNESS_VERSION} AGENT_03 reference double; bundle-local only */`,
    ...fontFaces,
    `:root { --paragraph-spacing: ${paraEm}em; }`,
    'html[data-edition="ink-saving"] .character-figure .cue-art--primary { display: none; }',
    'html:not([data-edition="ink-saving"]) .character-figure .cue-art--outline { display: none; }',
    P.has('T-03') ? '@page chapter-start { @top-left { content: string(book-title); } @top-right { content: string(chapter-title); } }\n@page chapter-start:first { @top-left { content: none; } @top-right { content: none; } }' : '',
    P.has('T-04') ? '.toc .toc-entry { display: flex; margin: 0.15em 0; }\n.toc .toc-entry a { display: flex; flex: 1; align-items: baseline; }\n.toc .toc-leader { flex: 1; border-bottom: 0.6pt dotted currentColor; margin: 0 0.35em; }\n.toc a::after { content: target-counter(attr(href), page); }' : '',
    // T-06: cover safe area + title size proportional to the trim (fixed values overflow A5 onto a 2nd page).
    P.has('T-06') ? `.page.cover .cover-inner { padding: ${mm(Math.round(g.trimMm.height * 0.12))} ${mm(g.marginsMm.outer + 5)} ${mm(g.marginsMm.bottom)} ${mm(g.marginsMm.inner + 5)}; box-sizing: border-box; }\n.cover-title { font-size: ${Math.round(Math.min(34, g.trimMm.width * 0.16))}pt; line-height: 1.15; }\n.page.cover .cover-inner > * { margin: 0 0 0.6em; }` : '',
    P.has('T-07') ? 'html[data-edition="ink-saving"] figure:not(.character-figure) img { filter: grayscale(1); }' : '',
    P.has('T-08') ? 'html[data-edition="ink-saving"] .character-figure img.cue-art--outline { filter: none; }' : '',
    P.has('T-09') ? `figure img { display: block; margin: 0 auto; height: auto; max-width: ${overrides.figure_max_width_mm ? `min(100%, ${overrides.figure_max_width_mm}mm)` : '100%'}; }` : '',
    overrides.overflow_wrap === 'anywhere' ? 'body, p, li, td, th, figcaption { overflow-wrap: anywhere; word-break: normal; }' : '',
    overrides.table_font_scale ? `table { font-size: ${0.92 * overrides.table_font_scale}em; }` : '',
  ].filter(Boolean).join('\n');
  html = html.replace('</head>', `  <style id="composition-extensions">\n${ext}\n  </style>\n</head>`);
  const unresolved = html.match(/\{\{[a-z_.]+\}\}/g);
  if (unresolved) throw new BusError('E602', `unresolved layout tokens: ${[...new Set(unresolved)].join(', ')}`);
  if (/(src|href)="https?:|url\(\s*["']?https?:/i.test(html.replace(/<a\b[^>]*>/g, '')) || /url\(\s*["']?https?:/i.test(css)) throw new BusError('E602', 'external network reference in bundle');
  files.set('book.html', { bytes: Buffer.from(html, 'utf8') });
  files.set('paged.css', { bytes: Buffer.from(css, 'utf8') });
  files.set('editions/full-colour.css', { bytes: Buffer.from(theme.layoutFiles.fc, 'utf8') });
  files.set('editions/ink-saving.css', { bytes: Buffer.from(theme.layoutFiles.ink, 'utf8') });
  for (const name of ctx.usedFigures) files.set(`assets/figures/${name}`, { bytes: figures.get(name) });
  for (const b of book.chapters.flatMap((c) => c.sections.flatMap((s) => s.blocks)).filter((b) => b.block_type === 'character_cue')) {
    const a = theme.cues[b.cue];
    if (!a) continue;
    files.set(`assets/characters/${a.primary}`, { themePath: `characters/${a.primary}` });
    if (a.outline) files.set(`assets/characters/${a.outline}`, { themePath: `characters/${a.outline}` });
  }
  // page estimate (heuristic paragraph/word model; AGENT_06 uses it only as a soft check)
  const textWords = html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  const areaFactor = ((g.trimMm.width - g.marginsMm.inner - g.marginsMm.outer) * (g.trimMm.height - g.marginsMm.top - g.marginsMm.bottom)) / (175 * 246.6);
  const wordsPerPage = Math.max(80, (420 * areaFactor) / ((base / 12) ** 2 * (lineHeight / 1.55)));
  const blocksAll = book.chapters.flatMap((c) => c.sections.flatMap((s) => s.blocks));
  const estimate = Math.max(4, Math.round(3 + Math.ceil(book.table_of_contents.length / 28) + book.chapters.length * 0.6 + textWords / wordsPerPage + blocksAll.filter((b) => ['figure', 'table', 'exercise_grid'].includes(b.block_type)).length * 0.25 + 1));
  return { files, warnings, patches: [...P].sort(), geometry: g, typography: { base_font_size_pt: base, line_height: lineHeight, paragraph_spacing_em: paraEm, heading_scale: preset.heading_scale, font_scale: fontScale },
    estimate, coverage: blocksAll.length, fontFaces: fontFaces.length };
}

export function agent03(ctx) {
  return {
    agent: 'AGENT_03', mode: 'in-process (REFERENCE TEST DOUBLE)',
    run: ({ jobId, onLeaseAcquired }) => runStage(ctx, { agent: 'AGENT_03', stage: 'compose', jobId, onLeaseAcquired, fn: async (c) => {
      const s = await readSentinel(c.storage, jobId, 'validate');
      const v = await verifySentinel(c.storage, s);
      if (!v.ok) throw new BusError('E601', 'validate sentinel checksum mismatch');
      const book = JSON.parse(v.bytes.get(`${jobId}.validated-book.json`).toString('utf8'));
      c.orchestrator.schemas.assert('validatedBook', book, 'validated-book');
      const theme = await resolveThemePack(c.storage, book.lineage.theme_pack_id, { roots: c.orchestrator.themeRoots, schemas: c.orchestrator.schemas });
      if (!theme) throw new BusError('E603', `Theme Pack ${book.lineage.theme_pack_id} not found`);
      if (!theme.validation.theme.valid || !theme.validation.characterManifest.valid) throw new BusError('E603', `Theme Pack invalid: ${[...theme.validation.theme.errors, ...theme.validation.characterManifest.errors].slice(0, 3).join('; ')}`);
      const read = (p) => c.storage.readText(join(theme.folder, p));
      theme.layoutFiles = { html: await read('layouts/layout.html'), paged: await read('layouts/paged.css'), fc: await read('editions/full-colour.css'), ink: await read('editions/ink-saving.css') };
      theme.cues = {};
      for (const [cue, a] of Object.entries(theme.characterManifest.cue_assets)) {
        const primary = a.primary.replace(/^characters\//, '');
        const outline = a.ink_saving_variant?.replace(/^characters\//, '') ?? null;
        if (a.status === 'READY' && theme.files.some((f) => f.path === `characters/${primary}`)) theme.cues[cue] = { primary, outline: outline && theme.files.some((f) => f.path === `characters/${outline}`) ? outline : null };
      }
      const figures = new Map();
      const es = await readSentinel(c.storage, jobId, 'extract');
      for (const a of es.artifacts.filter((x) => x.startsWith(`${jobId}.assets/`))) figures.set(a.split('/').pop(), await c.storage.readBytes(join(BUS.extracted, a)));
      const remediation = await readRemediation(c.storage, jobId);
      const overrides = remediation?.layout_overrides ?? {};
      const out = composeBundle({ book, theme, overrides, patchesEnabled: c.options?.templatePatches !== false, figures, jobId });
      const dir = join(BUS.composed, jobId);
      const entries = [];
      for (const [rel, f] of [...out.files.entries()].sort()) {
        const bytes = f.bytes ?? await c.storage.readBytes(join(theme.folder, f.themePath));
        await c.storage.writeAtomic(join(dir, rel), bytes);
        entries.push({ path: rel, sha256: sha256Hex(bytes), bytes: bytes.length });
      }
      const composedHash = treeHash(entries);
      const manifest = {
        composed_manifest_version: '1.0.0', job_id: jobId, produced_by: 'AGENT_03', engine: { name: 'bf-reference-designer (TEST DOUBLE)', version: HARNESS_VERSION }, produced_at: c.clock.iso(),
        theme: { theme_pack_id: theme.themeId, version: theme.version, theme_hash: theme.themeHash, folder: theme.folder }, theme_hash: theme.themeHash,
        files: entries, composed_hash: composedHash, composed_hash_formula: 'sha256("\\n".join(sorted(f"{path}:{sha256}")))',
        estimated_page_count: { 'full-colour': out.estimate, 'ink-saving': out.estimate },
        geometry: { trim_mm: out.geometry.trimMm, margins_mm: out.geometry.marginsMm, margin_profile: out.geometry.marginProfile, bleed_mm: out.geometry.bleedMm, crop_marks: out.geometry.cropMarks, duplex: out.geometry.duplex },
        typography: out.typography, layout_overrides: overrides, remediation_attempt: remediation?.attempt ?? null, template_patches: out.patches, warnings: out.warnings,
        coverage: { validated_blocks: out.coverage }, engine_hints: { renderer: 'paged.js', edition_switch: 'html[data-edition]', bleed_mm: out.geometry.bleedMm, crop_marks: out.geometry.cropMarks },
      };
      const mName = `${jobId}.composed-manifest.json`;
      await c.storage.writeAtomic(join(BUS.composed, mName), JSON.stringify(manifest, null, 2) + '\n');
      return { artifacts: [...entries.map((x) => `${jobId}/${x.path}`), mName], register: [mName], versions: { theme_hash: theme.themeHash, composed_hash: composedHash },
        note: `bundle ${entries.length} files, composed_hash ${composedHash.slice(0, 12)}…, est. ${out.estimate} pp, patches [${out.patches.join(',') || 'none'}], overrides ${JSON.stringify(overrides)}, ${out.warnings.length} warning(s)` };
    } }),
  };
}
