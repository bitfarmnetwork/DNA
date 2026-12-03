// PDF text-layer extractor using pdfjs-dist per AGENT_01_DIRECTIVE §3.2:
// - Extracts glyph runs with 1-based provenance.page
// - Reconstructs lines and paragraphs from baseline geometry and font heights
// - Infers heading tiers from font-size ratios above document median body size
// - Flags image-only pages within mixed PDFs as needs_ocr
// - Quarantines 100% scanned/image-only PDFs with E202 (FATAL_INPUT)
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { BusError } from '@book-factory/bus-protocol';
import { normText } from '../normalize.mjs';

function estimateBodySize(nums) {
  if (!nums.length) return 11;
  const counts = new Map();
  for (const n of nums) {
    const k = Math.round(n * 2) / 2;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  let bestSize = nums[0];
  let bestCount = 0;
  for (const [sz, ct] of counts.entries()) {
    if (ct > bestCount || (ct === bestCount && sz < bestSize)) {
      bestSize = sz;
      bestCount = ct;
    }
  }
  return bestSize || 11;
}

export async function extractPdf(fileMeta, bytes, pushBlock, warnings) {
  let doc;
  try {
    const task = pdfjs.getDocument({
      data: new Uint8Array(bytes),
      useSystemFonts: true,
      isEvalSupported: false,
      disableFontFace: true,
      verbosity: 0,
    });
    doc = await task.promise;
  } catch (err) {
    if (err?.name === 'PasswordException' || /password/i.test(err?.message ?? '')) {
      throw new BusError('E103', `${fileMeta.file_name}: password-protected PDF`);
    }
    throw new BusError('E101', `${fileMeta.file_name}: unreadable/corrupt PDF (${err?.message ?? err})`);
  }

  try {
    const numPages = doc.numPages;
    if (numPages === 0) throw new BusError('E201', `${fileMeta.file_name}: PDF contains 0 pages`);

    const pageData = [];
    const allHeights = [];

    for (let p = 1; p <= numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const items = [];
      for (const it of tc.items) {
        if (typeof it.str !== 'string' || !it.str.trim()) continue;
        const tx = it.transform;
        const fontH = Math.round(Math.hypot(tx[2], tx[3]) * 100) / 100 || Math.abs(tx[0]) || 11;
        items.push({ str: it.str, x: tx[4], y: tx[5], h: fontH });
        allHeights.push(fontH);
      }

      let hasImageOps = false;
      if (items.length === 0) {
        const ops = await page.getOperatorList();
        const imgOps = new Set([
          pdfjs.OPS.paintImageXObject,
          pdfjs.OPS.paintInlineImageXObject,
          pdfjs.OPS.paintImageXObjectRepeat,
        ].filter((v) => typeof v === 'number'));
        hasImageOps = ops.fnArray.some((fn) => imgOps.has(fn));
      }
      pageData.push({ pageNumber: p, items, hasImageOps });
    }

    const totalTextItems = pageData.reduce((acc, pd) => acc + pd.items.length, 0);
    if (totalTextItems === 0) {
      throw new BusError('E202', `${fileMeta.file_name}: scanned/image-only PDF has no extractable text layer across ${numPages} page(s)`);
    }

    const bodySize = estimateBodySize(allHeights);
    let anyNeedsOcr = false;

    for (const pd of pageData) {
      let paraIdx = 0;
      if (pd.items.length === 0) {
        if (pd.hasImageOps) {
          anyNeedsOcr = true;
          warnings.push(`${fileMeta.file_name}: page ${pd.pageNumber} has raster content without a text layer (flagged needs_ocr)`);
          pushBlock(
            { raw_type: 'other', content: `[Page ${pd.pageNumber}: raster page without text layer — OCR required]`, confidence: 0.2, flags: ['needs_ocr'] },
            { page: pd.pageNumber, paragraph_index: paraIdx++ }
          );
        }
        continue;
      }

      // Sort top-to-bottom (descending PDF y), then left-to-right (ascending x)
      const sorted = [...pd.items].sort((a, b) => (Math.abs(b.y - a.y) > 2.5 ? b.y - a.y : a.x - b.x));
      const lines = [];
      for (const it of sorted) {
        const last = lines[lines.length - 1];
        if (last && Math.abs(last.y - it.y) <= Math.max(2.5, last.h * 0.35)) {
          const gap = it.x - last.endX;
          last.text += (gap > last.h * 0.22 && !last.text.endsWith(' ') && !it.str.startsWith(' ') ? ' ' : '') + it.str;
          last.endX = Math.max(last.endX, it.x + it.str.length * it.h * 0.45);
          last.h = Math.max(last.h, it.h);
        } else {
          lines.push({ y: it.y, x: it.x, endX: it.x + it.str.length * it.h * 0.45, h: it.h, text: it.str });
        }
      }

      // Group lines into logical blocks (headings, list items, paragraphs)
      let curPara = null;
      const flushPara = () => {
        if (!curPara) return;
        const text = normText(curPara.lines.join(' '));
        if (text) {
          pushBlock({ raw_type: curPara.type, level: curPara.level, content: text, confidence: 0.95 }, { page: pd.pageNumber, paragraph_index: paraIdx++ });
        }
        curPara = null;
      };

      for (let i = 0; i < lines.length; i++) {
        const ln = lines[i];
        const trimmed = ln.text.trim();
        if (!trimmed) continue;
        // Skip standalone running folio numbers at extreme top/bottom if isolated digits
        if (/^(?:[ivxlcdm]+|\d{1,4})$/i.test(trimmed) && (i === 0 || i === lines.length - 1) && lines.length > 2) continue;

        const sizeRatio = ln.h / bodySize;
        const isHeading = sizeRatio >= 1.18 && trimmed.length <= 180;
        const isBullet = /^(?:[•◦▪–—*-]|\d+[.)]|[a-zA-Z][.)])\s+/.test(trimmed);

        if (isHeading) {
          flushPara();
          const level = sizeRatio >= 1.55 ? 1 : sizeRatio >= 1.3 ? 2 : 3;
          pushBlock({ raw_type: 'heading', level, content: normText(trimmed), confidence: 0.92 }, { page: pd.pageNumber, paragraph_index: paraIdx++ });
          continue;
        }
        if (isBullet) {
          flushPara();
          pushBlock({ raw_type: 'list_item', content: normText(trimmed.replace(/^(?:[•◦▪*-]|\d+[.)])\s+/, '')), confidence: 0.94 }, { page: pd.pageNumber, paragraph_index: paraIdx++ });
          continue;
        }

        const prev = i > 0 ? lines[i - 1] : null;
        const vGap = prev ? prev.y - ln.y : 0;
        if (curPara && vGap <= ln.h * 1.85) {
          curPara.lines.push(trimmed);
        } else {
          flushPara();
          curPara = { type: 'paragraph', level: null, lines: [trimmed] };
        }
      }
      flushPara();
    }

    return { page_count: numPages, ...(anyNeedsOcr ? { needs_ocr: true } : {}) };
  } finally {
    if (typeof doc?.destroy === 'function') await Promise.resolve(doc.destroy()).catch(() => {});
  }
}
