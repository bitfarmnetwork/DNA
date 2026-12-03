// Deterministic hashing primitives shared by every Book Factory agent.
// Formulas mirror 00_GOVERNANCE/ARCHITECTURE.md §7 exactly.
import { createHash } from 'node:crypto';

export function sha256Hex(data) {
  return createHash('sha256').update(typeof data === 'string' ? Buffer.from(data, 'utf8') : data).digest('hex');
}

// RFC 8785-style canonical JSON: object keys sorted by UTF-16 code units,
// no insignificant whitespace, JSON.stringify number/string serialisation.
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError('canonicalJson: non-finite number');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(',')}]`;
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

export const sha256Canonical = (value) => sha256Hex(canonicalJson(value));

// dataset_hash = sha256("\n".join(sorted(f"{file_name}:{sha256}" for each source file)))
export function datasetHash(files) {
  const lines = files.map((f) => `${f.file_name}:${f.sha256}`).sort();
  return sha256Hex(lines.join('\n'));
}

// composed_hash = sha256(sorted "path:sha256" lines) — also used for theme tree hashes.
export function treeHash(entries) {
  const lines = entries.map((e) => `${e.path}:${e.sha256}`).sort();
  return sha256Hex(lines.join('\n'));
}

// theme_hash = sha256( sha256(canonical theme.json) + sha256(character-manifest.json bytes) )
export function themeHash(themeJson, characterManifestBytes) {
  return sha256Hex(sha256Canonical(themeJson) + sha256Hex(characterManifestBytes));
}
