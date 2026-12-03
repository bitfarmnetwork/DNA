// QA feedback loop: FAIL_RETRYABLE report -> bounded remediation plan.
//
// The job manifest schema is strict (no field for remediation data), so plans are written to
// AGENT_05's own package: tray3-orchestrator/remediation/{job_id}.remediation.json. AGENT_03 reads
// `layout_overrides`, AGENT_04 reads `render_directives`. Every numeric override is clamped to
// config.remediation_bounds; a plan identical to the previous attempt is NOT actionable (AGENT_06
// §4.4: verdicts only flip on new upstream artifacts, so re-running identical inputs is pointless).
import { ORCH, join, canonicalJson } from '@book-factory/bus-protocol';

export const remediationPath = (jobId) => join(ORCH.remediation, `${jobId}.remediation.json`);

const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
const round2 = (v) => Math.round(v * 100) / 100;

export async function readRemediation(storage, jobId) {
  return (await storage.exists(remediationPath(jobId))) ? storage.readJson(remediationPath(jobId)) : null;
}

function headingsFromEvidence(evidence) {
  return [...String(evidence ?? '').matchAll(/p\.(\d+): "([^"]+)"/g)].map((m) => ({ page: Number(m[1]), text: m[2] }));
}

export function planRemediation({ report, previous = null, bounds }) {
  const blockers = report.summary.blockers;
  const routes = new Set(blockers.map((b) => b.reroute_to));
  if (routes.has(null)) return { route: 'MANUAL', actionable: false, reason: 'blocker without reroute in a FAIL_RETRYABLE report' };
  if (routes.has('AGENT_02')) {
    return { route: 'MANUAL', actionable: false, recommendedDecision: 'revalidate',
      reason: 'content repair requires AGENT_02, but STATE_MACHINE.json v1.0.0 defines no QA_FAILED_RETRYABLE -> QUEUED_VALIDATE transition; operator decision "revalidate" required' };
  }
  const prevLayout = previous?.layout_overrides ?? {};
  const prevRender = previous?.render_directives ?? {};
  const layout = structuredClone(prevLayout);
  const render = structuredClone(prevRender);
  const rationale = [];
  const say = (code, action, b) => rationale.push({ code, edition: b.edition ?? null, action, evidence: (b.evidence ?? b.detail).slice(0, 240) });

  const handled = new Set();
  for (const b of blockers) {
    const toA3 = b.reroute_to === 'AGENT_03';
    const key = `${b.code}:${b.reroute_to}`;
    if (handled.has(key) && b.code !== 'QAC-005') continue; // one bounded step per defect class per attempt (editions share the bundle)
    handled.add(key);
    switch (b.code) {
      case 'QAC-004':
        if (layout.overflow_wrap !== 'anywhere') { layout.overflow_wrap = 'anywhere'; say(b.code, 'overflow_wrap -> anywhere (long tokens wrap inside the content box)', b); }
        else {
          const next = round2(clamp((layout.font_scale ?? 1) - bounds.font_scale_step, bounds.font_scale));
          if (next !== (layout.font_scale ?? 1)) { layout.font_scale = next; say(b.code, `font_scale -> ${next} (bounded ${bounds.font_scale.join('..')})`, b); }
        }
        { const t = round2(clamp((layout.table_font_scale ?? 1) - 0.1, bounds.table_font_scale)); if (t !== (layout.table_font_scale ?? 1)) { layout.table_font_scale = t; say(b.code, `table_font_scale -> ${t}`, b); } }
        if (layout.figure_max_width_pct !== 100) { layout.figure_max_width_pct = 100; say(b.code, 'figures/tables constrained to 100% of the content box', b); }
        break;
      case 'QAC-003': {
        const mm = Number(/<=\s*([0-9.]+)\s*mm/.exec(b.remediation_hint ?? '')?.[1]);
        if (Number.isFinite(mm)) { const v = Math.max(bounds.figure_max_width_mm_min, Math.floor(mm)); if (v !== layout.figure_max_width_mm) { layout.figure_max_width_mm = v; say(b.code, `figure_max_width_mm -> ${v} (raises effective DPI to >= 300)`, b); } }
        break;
      }
      case 'QAC-011':
        if (toA3 && !layout.resolve_page_vars) { layout.resolve_page_vars = true; say(b.code, 'resolve var() in @page size/margins to literal trim values (Paged.js cannot resolve custom properties in @page)', b); }
        if (!toA3 && !render.apply_print_boxes) { render.apply_print_boxes = true; say(b.code, 'declare TrimBox/BleedBox with theme bleed', b); }
        break;
      case 'QAC-012':
        if (toA3 && /anchor/i.test(b.remediation_hint ?? '') && !layout.toc_anchor_headings) { layout.toc_anchor_headings = true; say(b.code, 'anchor TOC links on heading elements instead of section wrappers', b); }
        else if (toA3 && !layout.toc_target_counter) { layout.toc_target_counter = true; say(b.code, 'TOC page numbers via target-counter() without leader()', b); }
        if (!toA3 && !render.re_resolve_toc) { render.re_resolve_toc = true; say(b.code, 're-resolve TOC numbers after the final fix iteration', b); }
        break;
      case 'QAC-002':
        if (toA3 && !layout.bundle_theme_fonts) { layout.bundle_theme_fonts = true; say(b.code, 'copy Theme Pack font files into bundle assets + @font-face', b); }
        if (!toA3 && !render.await_fonts) { render.await_fonts = true; say(b.code, 'await document.fonts.ready before printing', b); }
        break;
      case 'QAC-005': {
        const hs = headingsFromEvidence(b.evidence).map((h) => h.text);
        const merged = [...new Set([...(render.force_break_before ?? []), ...hs])];
        if (merged.length !== (render.force_break_before ?? []).length) { render.force_break_before = merged; say(b.code, `force break-before:page on ${hs.length} heading(s)`, b); }
        break;
      }
      case 'QAC-006':
        if (!render.suppress_blank_pages) { render.suppress_blank_pages = true; say(b.code, 'suppress empty pages from forced breaks / pre-cover elements', b); }
        break;
      case 'QAC-008': if (!render.set_metadata) { render.set_metadata = true; say(b.code, 'set PDF Title/Author/Keywords', b); } break;
      case 'QAC-007': if (!toA3 && !render.preserve_links) { render.preserve_links = true; say(b.code, 'preserve internal anchors as live link annotations', b); } break;
      case 'QAC-010': if (!toA3 && !render.print_background) { render.print_background = true; say(b.code, 'printBackground with the full-colour stylesheet', b); } break;
      default: break; // QAC-001 parity, QAC-009 visual drift, QAC-010 ink leak (AGENT_03): no bounded automatic fix
    }
  }
  const route = routes.has('AGENT_03') ? 'AGENT_03' : 'AGENT_04';
  const changed = canonicalJson(layout) !== canonicalJson(prevLayout) || canonicalJson(render) !== canonicalJson(prevRender);
  const unhandled = blockers.filter((b) => !rationale.some((r) => r.code === b.code)).map((b) => b.code);
  return {
    route, actionable: changed, layout_overrides: layout, render_directives: render, rationale,
    unhandled: [...new Set(unhandled)],
    reason: changed ? `bounded remediation for ${[...new Set(rationale.map((r) => r.code))].join(', ')}` : `no new bounded remediation available for ${[...new Set(blockers.map((b) => b.code))].join(', ')}`,
  };
}

export async function writeRemediation(storage, { jobId, attempt, plan, report, reportSha256, issuedAt, previous }) {
  const doc = {
    remediation_version: '1.0.0',
    job_id: jobId,
    attempt,
    issued_at: issuedAt,
    issued_by: 'AGENT_05',
    route: plan.route,
    source: report ? { qa_report: `${jobId}.qa-report.json`, qa_report_sha256: reportSha256, gate_status: report.summary.gate_status, checked_at: report.checked_at } : { operator: true },
    layout_overrides: plan.layout_overrides,
    render_directives: plan.render_directives,
    rationale: plan.rationale,
    history: [...(previous?.history ?? []), ...(previous ? [{ attempt: previous.attempt, issued_at: previous.issued_at, route: previous.route, layout_overrides: previous.layout_overrides, render_directives: previous.render_directives }] : [])],
  };
  await storage.writeAtomic(remediationPath(jobId), JSON.stringify(doc, null, 2) + '\n');
  return doc;
}
