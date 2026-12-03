// Font inventory straight from the PDF object graph (pdf-lib), recursing into
// Form XObjects. "Embedded" = FontDescriptor carries FontFile/FontFile2/FontFile3,
// or the font is Type3 (glyph procedures live in the file).
import { PDFName, PDFDict, PDFArray, PDFRawStream, PDFStream } from 'pdf-lib';
import { decodeName } from './analyze.mjs';

const N = (s) => PDFName.of(s);

export const normFamily = (s) => String(s ?? '').replace(/^[A-Z]{6}\+/, '').toLowerCase().replace(/[^a-z0-9]/g, '');

function lookupDict(ctx, v) { const o = v ? ctx.lookup(v) : null; return o instanceof PDFDict ? o : null; }

function describeFont(ctx, ref) {
  const dict = lookupDict(ctx, ref);
  if (!dict) return null;
  const subtype = decodeName(dict.get(N('Subtype')));
  const baseFont = decodeName(dict.get(N('BaseFont'))) ?? (subtype === 'Type3' ? `Type3-${String(ref)}` : 'unknown');
  let descriptor = null;
  if (subtype === 'Type0') {
    const arr = ctx.lookup(dict.get(N('DescendantFonts')));
    const desc = arr instanceof PDFArray ? lookupDict(ctx, arr.get(0)) : null;
    descriptor = desc ? lookupDict(ctx, desc.get(N('FontDescriptor'))) : null;
  } else {
    descriptor = lookupDict(ctx, dict.get(N('FontDescriptor')));
  }
  const fontFile = descriptor ? ['FontFile', 'FontFile2', 'FontFile3'].find((k) => descriptor.get(N(k))) ?? null : null;
  const embedded = subtype === 'Type3' || !!fontFile;
  return { ref: String(ref), subtype, baseFont, family: normFamily(baseFont), subset: /^[A-Z]{6}\+/.test(baseFont), embedded, fontFile, pages: new Set() };
}

export function fontInventory(lib) {
  const ctx = lib.context;
  const seen = new Map();
  const visit = (res, pageNo, depth) => {
    if (!res || depth > 10) return;
    const fonts = lookupDict(ctx, res.get(N('Font')));
    if (fonts) {
      for (const [, ref] of fonts.entries()) {
        const key = String(ref);
        if (!seen.has(key)) { const d = describeFont(ctx, ref); if (d) seen.set(key, d); }
        seen.get(key)?.pages.add(pageNo);
      }
    }
    const xobjs = lookupDict(ctx, res.get(N('XObject')));
    if (xobjs) {
      for (const [, ref] of xobjs.entries()) {
        const xo = ctx.lookup(ref);
        if ((xo instanceof PDFRawStream || xo instanceof PDFStream) && decodeName(xo.dict.get(N('Subtype'))) === 'Form') {
          visit(lookupDict(ctx, xo.dict.get(N('Resources'))), pageNo, depth + 1);
        }
      }
    }
  };
  lib.getPages().forEach((p, i) => {
    let res = null;
    try { res = p.node.Resources(); } catch { res = null; }
    visit(res, i + 1, 0);
  });
  return [...seen.values()].map((f) => ({ ...f, pages: [...f.pages].sort((a, b) => a - b) }));
}
