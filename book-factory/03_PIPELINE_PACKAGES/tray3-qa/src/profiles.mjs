// Stress testing profiles (AGENT_06 §3.4) and deterministic page sampling.
import { createHash } from 'node:crypto';
import { POLICY } from './config.mjs';

export function stressProfile(pageCount, p = POLICY.stressProfiles) {
  if (pageCount < p.shortBelow) return 'short_book';
  if (pageCount > p.longAbove) return 'long_book';
  return 'standard';
}

export function evenlySpaced(n, k) {
  if (n <= k) return Array.from({ length: n }, (_, i) => i + 1);
  const out = new Set([1, n]);
  for (let i = 0; out.size < k && i < k; i++) out.add(1 + Math.round((i * (n - 1)) / (k - 1)));
  return [...out].sort((a, b) => a - b);
}

export const colorSample = (n, min = POLICY.colorSampleMin) => evenlySpaced(n, min);

// Seeded PRNG so "10 random chapters" is reproducible per job (re-QA must re-measure the same pages).
function rng(seed) {
  let a = parseInt(createHash('sha256').update(String(seed)).digest('hex').slice(0, 8), 16) >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function spotCheckChapters(chapterStarts, seed, count = POLICY.longBookSpotChapters) {
  if (chapterStarts.length <= count + 2) return [...chapterStarts];
  const picked = new Set([chapterStarts[0], chapterStarts[chapterStarts.length - 1]]);
  const pool = chapterStarts.slice(1, -1);
  const r = rng(seed);
  while (picked.size < count + 2 && pool.length) picked.add(pool.splice(Math.floor(r() * pool.length), 1)[0]);
  return [...picked].sort((x, y) => x.page - y.page);
}

export function visualSample(profile, n, { keyPages = [], spot = [] } = {}) {
  if (profile === 'short_book') return Array.from({ length: n }, (_, i) => i + 1);
  const step = POLICY.sampleEvery[profile] ?? 5;
  const s = new Set();
  for (let i = 1; i <= n; i += step) s.add(i);
  for (const k of keyPages) if (k >= 1 && k <= n) s.add(k);
  if (profile === 'long_book') { s.add(n); for (const c of spot) s.add(c.page); }
  return [...s].sort((a, b) => a - b);
}
