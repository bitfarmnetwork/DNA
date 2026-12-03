// Schema registry over 01_SCHEMA_CONTRACTS (JSON Schema Draft 2020-12).
// Schemas are read from the bus at runtime — never vendored — so agents always
// validate against the ratified contract set currently on the Drive root.
import Ajv2020 from 'ajv/dist/2020.js';
import { SCHEMA_DIR } from './paths.mjs';

const NS = 'https://book-factory.local/schemas';
export const SCHEMA_IDS = Object.freeze({
  rawExtracted: `${NS}/raw-extracted.schema.json`,
  sourceManifest: `${NS}/raw-extracted.schema.json#/$defs/source_manifest_document`,
  validatedBook: `${NS}/validated-book.schema.json`,
  themePack: `${NS}/theme-pack.schema.json`,
  characterManifest: `${NS}/theme-pack.schema.json#/$defs/character_manifest_sheet`,
  jobManifest: `${NS}/job-manifest.schema.json`,
  qaReport: `${NS}/qa-report.schema.json`,
});

// Known defects in the ratified v1.0.0 contracts. Compatibility patches are applied IN MEMORY ONLY,
// never written back (ARCHITECTURE §8: ratified schemas are never edited in place), and only when
// explicitly enabled by configuration. Each patch is reported on the registry for audit.
export const SCHEMA_COMPAT_PATCHES = Object.freeze({
  'S-02': {
    schema: `${NS}/validated-book.schema.json`,
    title: 'validated-book $defs/block is unsatisfiable: additionalProperties:false only sees the 4 base properties, so every typed field declared inside oneOf (text, level, variant, ...) is rejected',
    apply: (doc) => {
      const b = doc.$defs?.block;
      if (b && b.additionalProperties === false) { delete b.additionalProperties; b.unevaluatedProperties = false; return true; }
      return false;
    },
  },
});

export class SchemaRegistry {
  constructor(ajv, compatApplied = []) { this.ajv = ajv; this.cache = new Map(); this.compatApplied = compatApplied; }

  static async load(storage, { compat = [] } = {}) {
    const ajv = new Ajv2020({ strict: false, allErrors: true, validateFormats: false });
    const files = (await storage.list(SCHEMA_DIR)).filter((f) => !f.isDir && f.name.endsWith('.schema.json'));
    if (!files.length) throw new Error(`no schemas found in ${SCHEMA_DIR}`);
    const applied = [];
    for (const f of files) {
      const doc = await storage.readJson(f.path);
      for (const id of compat) {
        const p = SCHEMA_COMPAT_PATCHES[id];
        if (p && p.schema === doc.$id && p.apply(doc)) applied.push({ id, schema: p.schema, title: p.title });
      }
      ajv.addSchema(doc);
    }
    return new SchemaRegistry(ajv, applied);
  }

  get mode() { return this.compatApplied.length ? `compat[${this.compatApplied.map((c) => c.id).join(',')}]` : 'strict'; }

  validator(key) {
    const id = SCHEMA_IDS[key] ?? key;
    if (!this.cache.has(id)) {
      const v = this.ajv.getSchema(id);
      if (!v) throw new Error(`schema not registered: ${id}`);
      this.cache.set(id, v);
    }
    return this.cache.get(id);
  }

  // -> { valid, errors: ["<path> <message>", ...] }
  validate(key, doc) {
    const v = this.validator(key);
    const valid = v(doc);
    return { valid, errors: valid ? [] : (v.errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message}${e.params?.allowedValues ? ` ${JSON.stringify(e.params.allowedValues)}` : ''}`) };
  }

  assert(key, doc, label = key) {
    const r = this.validate(key, doc);
    if (!r.valid) {
      const err = new Error(`${label} failed schema validation: ${r.errors.slice(0, 8).join('; ')}`);
      err.schemaErrors = r.errors;
      throw err;
    }
    return true;
  }
}
