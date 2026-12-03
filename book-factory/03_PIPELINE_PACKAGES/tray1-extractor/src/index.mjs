// @book-factory/tray1-extractor — AGENT_01 Data Architect & Extraction Engineer.
export {
  ENGINE_NAME, ENGINE_VERSION, MAX_BLOCK_CHARS, normText, sniffSourceMime, splitOversizedContent, adjudicateDeduplication, stemOf,
} from './normalize.mjs';
export { extractDocx, assertWellFormedXml, decodeXmlEntities } from './parsers/docx.mjs';
export { extractPdf } from './parsers/pdf.mjs';
export { extractCsv, extractXlsx, parseCsvRows, splitHeadersAndRows, normalizeCellValue } from './parsers/tabular.mjs';
export { extractMarkdown, extractJson } from './parsers/structured.mjs';
export { runExtraction, resolveInboxFolder, quarantineExtractionFailure } from './extractor.mjs';
export { runExtractorJob } from './worker.mjs';
