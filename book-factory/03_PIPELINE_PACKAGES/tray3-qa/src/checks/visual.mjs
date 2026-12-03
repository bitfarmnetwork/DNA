// QAC-010 colour mode (chroma sampling) and QAC-009 visual regression (pixelmatch).
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { QAC } from '../config.mjs';
import { chromaStats } from '../render/rasterizer.mjs';
import { finding, statusOf, pageList } from './common.mjs';

const pad = (n) => String(n).padStart(4, '0');

export async function checkColorMode(ctx, ed) {
  const pages = ctx.colorPages[ed];
  const doc = await ctx.raster.docFor(ed);
  const stats = [];
  for (const n of pages) {
    const img = await ctx.raster.r.render(doc, n, ctx.policy.colorDpi);
    stats.push({ page: n, ...chromaStats(img) });
  }
  const tol = ctx.policy.chromaTolerance;
  const f = [];
  let detected;
  if (ed === 'ink-saving') {
    const offenders = stats.filter((s) => s.maxChroma > tol);
    if (offenders.length) {
      const max = Math.max(...offenders.map((s) => s.maxChroma));
      detected = `mixed: ${offenders.length} of ${stats.length} sampled pages contain chroma (max ${max}/255)`;
      f.push(finding(QAC.COLOR, ed, 'blocker', `Ink-saving edition carries chroma beyond ${tol}/255 on ${offenders.length} sampled page(s)`,
        { evidence: `pages ${pageList(offenders.map((s) => s.page))}; max channel spread ${max}/255`, reroute: 'AGENT_03',
          hint: 'A colour bypasses the five-token system (hardcoded value or raster art). Route all colour through --color-* tokens / outline variants.' }));
    } else detected = 'grayscale';
  } else {
    const colourful = stats.filter((s) => s.maxChroma > ctx.policy.fullColourMinChroma);
    if (!colourful.length) {
      detected = 'grayscale';
      f.push(finding(QAC.COLOR, ed, 'blocker', `Full-colour edition shows no chroma on any of ${stats.length} sampled pages`,
        { evidence: `max channel spread ${Math.max(0, ...stats.map((s) => s.maxChroma))}/255`, reroute: 'AGENT_04', hint: 'Render with printBackground and the full-colour edition stylesheet active; do not force grayscale.' }));
    } else detected = 'rgb-full';
  }
  return { result: { status: statusOf(f), expected: ed === 'ink-saving' ? 'grayscale' : 'rgb-full', detected }, findings: f, extra: { sampled: pages.length, stats } };
}

export async function checkVisualDiff(ctx, ed) {
  const m = ctx.models[ed];
  const pages = ctx.visualPages[ed];
  const baseline = ctx.baseline;
  const doc = await ctx.raster.docFor(ed);
  const artifacts = [];
  const scores = [];
  for (const n of pages) {
    const img = await ctx.raster.r.render(doc, n, ctx.policy.visualDpi);
    ctx.snapshots[ed].set(n, img.png);
    if (!baseline) {
      const name = `${ed}-p${pad(n)}.snapshot.png`;
      ctx.diffOut.set(name, img.png); artifacts.push(name);
      ctx.diffIndex.push(`${ed}\tp${n}\tsnapshot\tbaseline=absent`);
      continue;
    }
    const baseBytes = await ctx.baselines.pageImage(baseline, ed, n);
    if (!baseBytes) { scores.push({ page: n, sim: 0, note: 'page absent from baseline' }); ctx.diffIndex.push(`${ed}\tp${n}\tsimilarity=0\tpage absent from baseline`); continue; }
    const base = PNG.sync.read(baseBytes);
    if (base.width !== img.width || base.height !== img.height) {
      scores.push({ page: n, sim: 0, note: `geometry ${base.width}x${base.height} -> ${img.width}x${img.height}` });
      ctx.diffIndex.push(`${ed}\tp${n}\tsimilarity=0\tgeometry changed ${base.width}x${base.height} -> ${img.width}x${img.height}`);
      continue;
    }
    const diff = new PNG({ width: img.width, height: img.height });
    const d = pixelmatch(base.data, img.data, diff.data, img.width, img.height, ctx.policy.pixelmatch);
    const sim = 1 - d / (img.width * img.height);
    scores.push({ page: n, sim, diffPixels: d });
    ctx.diffIndex.push(`${ed}\tp${n}\tsimilarity=${sim.toFixed(6)}\tdiff_pixels=${d}`);
    if (d > 0) { const name = `${ed}-p${pad(n)}.diff.png`; ctx.diffOut.set(name, PNG.sync.write(diff)); artifacts.push(name); }
  }
  const f = [];
  let scoreMin = null;
  if (!baseline) {
    f.push({ ...finding(QAC.VISUAL, ed, 'warning', 'No golden or lineage baseline for this theme/dataset: visual regression recorded score-only (never fails on missing baselines)',
      { evidence: `${pages.length} page snapshot(s) archived as candidate baseline` }), mergeKey: 'baseline-absent' });
  } else {
    scoreMin = scores.length ? Math.min(...scores.map((s) => s.sim)) : null;
    const below = scores.filter((s) => s.sim < ctx.policy.visualThreshold);
    const baseCount = baseline.meta?.page_counts?.[ed];
    if (Number.isInteger(baseCount) && baseCount !== m.numPages) {
      f.push(finding(QAC.VISUAL, ed, 'blocker', `Page count drifted from baseline ${baseline.id}: ${baseCount} -> ${m.numPages}`,
        { evidence: `baseline=${baseCount} actual=${m.numPages}`, reroute: 'AGENT_03', hint: 'Template/theme change altered pagination; re-baseline only after design sign-off.' }));
    }
    if (below.length) {
      f.push(finding(QAC.VISUAL, ed, 'blocker', `${below.length} sampled page(s) below similarity threshold ${ctx.policy.visualThreshold} (min ${scoreMin.toFixed(4)})`,
        { evidence: below.slice(0, 6).map((s) => `p.${s.page}=${s.sim.toFixed(4)}${s.note ? ` (${s.note})` : ''}`).join('; '), reroute: 'AGENT_03',
          hint: 'Visual drift vs approved baseline: inspect diff PNGs in {job_id}.visual-diffs/ and revert unintended template/CSS changes.' }));
    }
  }
  return {
    result: { status: statusOf(f), baseline: baseline?.id ?? null, score_min_observed: scoreMin === null ? null : Math.round(scoreMin * 1e6) / 1e6, threshold: 0.995, diff_artifacts: artifacts },
    findings: f,
  };
}
