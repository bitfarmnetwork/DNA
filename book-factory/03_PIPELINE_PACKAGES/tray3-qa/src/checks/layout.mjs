// QAC-004 overflow, QAC-005 orphan headings, QAC-006 unintended blank pages.
import { QAC } from '../config.mjs';
import { buildLines, area, intersect } from '../pdf/analyze.mjs';
import { contentBox, classifyText, norm } from '../expectations.mjs';
import { inkInPdfRect } from '../render/rasterizer.mjs';
import { finding, statusOf, r1, pageList, clip } from './common.mjs';

function regionOf(b, cbox, trim) {
  const over = { left: cbox[0] - b[0], right: b[2] - cbox[2], bottom: cbox[1] - b[1], top: b[3] - cbox[3] };
  const side = Object.entries(over).sort((p, q) => q[1] - p[1])[0];
  const beyondTrim = b[0] < trim[0] - 0.5 || b[2] > trim[2] + 0.5 || b[1] < trim[1] - 0.5 || b[3] > trim[3] + 0.5;
  return { region: beyondTrim ? `beyond trim (${side[0]})` : `${side[0]} margin`, overshoot: side[1] };
}

export function bodyItems(page, ctx) {
  const isCover = page.index === ctx.roles.cover;
  const trim = page.boxes.trim;
  const cbox = isCover ? trim : contentBox(trim, ctx.expect.geometry, page.index);
  return { isCover, trim, cbox, ...classifyText(page, cbox, ctx.expect) };
}

export function checkOverflow(ctx, ed) {
  const m = ctx.models[ed];
  const tol = ctx.policy.overflowTolerancePt;
  const groups = new Map();
  let total = 0;
  const add = (page, region, kind, overshoot, sample) => {
    total++;
    const key = `${page}|${region}|${kind}`;
    const g = groups.get(key) ?? { page, region, kind, n: 0, max: 0, sample };
    g.n++; g.max = Math.max(g.max, overshoot);
    groups.set(key, g);
  };
  for (const p of m.pages) {
    const { isCover, trim, cbox, stray } = bodyItems(p, ctx);
    for (const it of stray) {
      const { region, overshoot } = regionOf(it.bbox, cbox, trim);
      if (overshoot > tol) add(p.index, region, 'text', overshoot, it.str);
    }
    if (isCover) continue; // full-bleed cover: vector art may legitimately bleed
    const pageArea = area(trim);
    for (const el of [...p.paths, ...p.images.map((im) => ({ ...im, kind: 'image', invisible: false }))]) {
      if (el.invisible) continue;
      if (area(el.bbox) >= 0.9 * pageArea) continue; // page background
      const b = el.bbox;
      const out = b[0] < cbox[0] - tol || b[2] > cbox[2] + tol || b[1] < cbox[1] - tol || b[3] > cbox[3] + tol;
      if (!out) continue;
      const { region, overshoot } = regionOf(b, cbox, trim);
      if (overshoot > tol) add(p.index, region, el.kind === 'image' ? 'image' : 'vector', overshoot, null);
    }
  }
  const instances = [...groups.values()].sort((a, b) => a.page - b.page).map((g) => ({
    page: g.page,
    region: g.region.slice(0, 80),
    detail: `${g.n} ${g.kind} element(s) extend ${r1(g.max)} pt into the ${g.region}${g.sample ? `: "${clip(g.sample, 60)}"` : ''}`,
  }));
  // Defence in depth: engines with print shrink-to-fit (native Chromium) mask horizontal overflow by
  // uniformly scaling every page. Detect it as body text rendered materially below the specified size.
  const spec = ctx.expect.specifiedBodyPt;
  const measured = ctx.bodyMedian?.[ed];
  if (spec && measured && measured < spec * 0.97) {
    const firstBody = m.pages.find((p) => p.index !== ctx.roles.cover && !ctx.roles.tocPages.has(p.index))?.index ?? 1;
    instances.unshift({ page: firstBody, region: 'whole document (uniform scale)', detail: `body text measures ${r1(measured)} pt but the composed CSS specifies ${spec} pt (scale ${(measured / spec).toFixed(3)}): overflowing content was shrunk to fit` });
  }
  const f = [];
  if (instances.length) {
    f.push(finding(QAC.OVERFLOW, ed, 'blocker', `${total} element(s) overflow the content box on page(s) ${pageList(instances.map((i) => i.page))}`,
      { evidence: instances.slice(0, 5).map((i) => `p.${i.page} ${i.detail}`).join('; '), reroute: 'AGENT_03',
        hint: 'Allow long tokens to wrap (overflow-wrap:anywhere), scale wide tables/figures to the content box, or reduce font scale within preset bounds.' }));
  }
  return { result: { status: statusOf(f), violation_count: instances.length, instances: instances.slice(0, 200) }, findings: f };
}

function headingBlockAtEnd(lines, ctx, bodyMedian) {
  for (let j = Math.min(4, lines.length); j >= 1; j--) {
    const tail = lines.slice(-j);
    const joined = norm(tail.map((l) => l.text).join(' '));
    if (ctx.expect.headingNorms.has(joined)) return tail.map((l) => l.text).join(' ');
  }
  const last = lines[lines.length - 1];
  if (bodyMedian && last.fontSize >= ctx.policy.headingSizeRatio * bodyMedian && last.text.length <= 140 && !/[.!?:;,]$/.test(last.text)) return last.text;
  return null;
}

export function checkOrphans(ctx, ed) {
  const m = ctx.models[ed];
  const bodyMedian = ctx.bodyMedian[ed];
  const instances = [];
  for (const p of m.pages) {
    if (p.index === ctx.roles.cover || ctx.roles.tocPages.has(p.index) || p.index === m.numPages) continue;
    const { body } = bodyItems(p, ctx);
    if (!body.length) continue;
    const lines = buildLines(body);
    const h = headingBlockAtEnd(lines, ctx, bodyMedian);
    if (h && !(lines.length === 1 && ctx.intentionalSoloHeading?.has(p.index))) instances.push({ page: p.index, heading_text: h.slice(0, 200) });
  }
  const f = [];
  if (instances.length) {
    f.push(finding(QAC.ORPHAN, ed, 'blocker', `${instances.length} heading(s) end a page without following content`,
      { evidence: instances.slice(0, 6).map((i) => `p.${i.page}: "${i.heading_text}"`).join('; '), reroute: 'AGENT_04',
        hint: `Force break-before:page on the orphaned heading(s) in the fix loop: ${instances.slice(0, 4).map((i) => `"${clip(i.heading_text, 40)}"`).join(', ')}.` }));
  }
  return { result: { status: statusOf(f), count: instances.length, instances }, findings: f };
}

export async function checkBlankPages(ctx, ed) {
  const m = ctx.models[ed];
  const candidates = [];
  for (const p of m.pages) {
    if (p.index === ctx.roles.cover) continue;
    const { cbox, body } = bodyItems(p, ctx);
    if (body.length) continue;
    const visual = [...p.paths, ...p.images.map((im) => ({ ...im, invisible: false }))]
      .filter((el) => !el.invisible && intersect(el.bbox, cbox) && area(el.bbox) < 0.9 * area(p.boxes.trim));
    if (visual.length) continue;
    candidates.push({ page: p.index, cbox });
  }
  const confirmed = [];
  if (candidates.length && ctx.raster) {
    const doc = await ctx.raster.docFor(ed);
    for (const c of candidates) {
      const img = await ctx.raster.r.render(doc, c.page, 50);
      const ink = inkInPdfRect(img, c.cbox);
      const px = Math.max(1, ((c.cbox[2] - c.cbox[0]) * img.scale) * ((c.cbox[3] - c.cbox[1]) * img.scale));
      if (ink / px < 0.0005) confirmed.push(c.page);
    }
  } else confirmed.push(...candidates.map((c) => c.page));
  const intentional = confirmed.filter((n) => ctx.expect.intentionalBlankPages.has(n));
  const pages = confirmed.filter((n) => !ctx.expect.intentionalBlankPages.has(n));
  const f = [];
  if (pages.length) {
    f.push(finding(QAC.BLANK, ed, 'blocker', `${pages.length} unintended blank page(s): ${pageList(pages)}`,
      { evidence: `no body text or ink inside the content box (pixel-confirmed at 50 DPI)${intentional.length ? `; declared intentional: ${pageList(intentional)}` : ''}`,
        reroute: 'AGENT_04', hint: 'Suppress empty pages produced by forced breaks/named-page transitions (e.g. an element preceding the cover section).' }));
  }
  return { result: { status: statusOf(f), count: pages.length, pages }, findings: f };
}
