// @book-factory/tray2-renderer — AGENT_04 PDF Print Engine Specialist.
export {
  RENDERER_ENGINE, RENDERER_VERSION, PAGED_VERSION, PLAYWRIGHT_VERSION, PDFLIB_VERSION,
  injectRenderRuntime, runRender, quarantineRenderFailure,
} from './renderer.mjs';
export { runRendererJob } from './worker.mjs';
