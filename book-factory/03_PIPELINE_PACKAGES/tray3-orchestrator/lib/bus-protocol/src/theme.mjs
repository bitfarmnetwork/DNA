// Theme Pack resolution + identity hashing.
// theme_pack_id is the theme.json "theme_id" (e.g. theme-template-neutral); the folder name
// may differ (the Phase 0 template lives in _template-theme-pack), so resolution scans every
// configured theme root for a theme.json whose theme_id matches.
import { sha256Hex, themeHash, treeHash } from './hash.mjs';
import { THEME_PACKS_DIR, join } from './paths.mjs';

export async function listThemePacks(storage, roots = [THEME_PACKS_DIR]) {
  const out = [];
  for (const root of roots) {
    for (const e of await storage.list(root)) {
      if (!e.isDir) continue;
      const tj = join(e.path, 'theme.json');
      if (!(await storage.exists(tj))) continue;
      try {
        const theme = await storage.readJson(tj);
        out.push({ folder: e.path, theme_id: theme.theme_id, version: theme.version });
      } catch { /* unparseable theme.json is surfaced by validation, not listing */ }
    }
  }
  return out;
}

export async function resolveThemePack(storage, themeId, { roots = [THEME_PACKS_DIR], schemas = null } = {}) {
  const packs = await listThemePacks(storage, roots);
  const hit = packs.find((p) => p.theme_id === themeId);
  if (!hit) return null;
  return loadThemePack(storage, hit.folder, { schemas });
}

export async function loadThemePack(storage, folder, { schemas = null } = {}) {
  const theme = await storage.readJson(join(folder, 'theme.json'));
  const cmPath = join(folder, 'character-manifest.json');
  const characterManifestBytes = await storage.readBytes(cmPath);
  const characterManifest = JSON.parse(characterManifestBytes.toString('utf8'));
  const files = [];
  for (const e of await storage.list(folder, { recursive: true })) {
    if (e.isDir) continue;
    const b = await storage.readBytes(e.path);
    files.push({ path: e.rel, sha256: sha256Hex(b), size: b.length });
  }
  const layoutFiles = files.filter((f) => f.path.startsWith('layouts/') || f.path.startsWith('editions/'));
  const validation = schemas ? {
    theme: schemas.validate('themePack', theme),
    characterManifest: schemas.validate('characterManifest', characterManifest),
  } : null;
  return {
    folder,
    themeId: theme.theme_id,
    version: theme.version,
    theme,
    characterManifest,
    characterManifestBytes,
    themeHash: themeHash(theme, characterManifestBytes),
    treeHash: treeHash(files),
    layoutHash: treeHash(layoutFiles),
    files,
    validation,
  };
}

const MM_TO_PT = 72 / 25.4;
export const mmToPt = (mm) => mm * MM_TO_PT;
export const ptToMm = (pt) => pt / MM_TO_PT;
export const MARGIN_PROFILE_FACTOR = Object.freeze({ generous: 1.4, standard: 1.0, compact: 0.85 });

// Expected print geometry for a book, derived from ground truth (validated-book trim + theme print).
export function expectedGeometry(theme, bookMetadata) {
  const preset = bookMetadata?.trim_size?.preset ?? theme.print.default_trim;
  const trimMm = preset === 'Custom'
    ? { width_mm: bookMetadata.trim_size.width_mm, height_mm: bookMetadata.trim_size.height_mm }
    : theme.print.trims[preset];
  if (!trimMm) throw new Error(`unsupported trim preset ${preset}`);
  const group = bookMetadata?.grade_group ?? theme.target_group;
  const groupPreset = theme.target_group_presets[group] ?? theme.target_group_presets[theme.target_group];
  const f = MARGIN_PROFILE_FACTOR[groupPreset.margin_profile] ?? 1;
  const m = theme.print.margins;
  const r2 = (x) => Math.round(x * 100) / 100;
  return {
    trimPreset: preset,
    trimMm: { width: trimMm.width_mm, height: trimMm.height_mm },
    marginsMm: { inner: m.inner_mm, outer: m.outer_mm, top: r2(m.top_mm * f), bottom: r2(m.bottom_mm * f) },
    marginProfile: groupPreset.margin_profile,
    gradeGroup: group,
    groupPreset,
    bleedMm: theme.print.bleed_mm,
    cropMarks: theme.print.crop_marks,
    duplex: theme.print.duplex,
  };
}
