import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../worker/index.js';
import { createBootstrappedLocalEnv } from '../worker/local-runtime.js';
import type { AssetsFetcher } from '../worker/types.js';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(SCRIPT_DIR, '..');
const DIST_CLIENT = path.join(PROJECT_ROOT, 'dist', 'client');

const MIME_MAP: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

function createStaticAssetsFetcher(rootDir: string): AssetsFetcher {
  return {
    async fetch(req: Request): Promise<Response> {
      const url = new URL(req.url);
      let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      if (!rel) rel = 'index.html';

      const candidate = path.resolve(rootDir, rel);
      if (
        candidate.startsWith(rootDir) &&
        fs.existsSync(candidate) &&
        fs.statSync(candidate).isFile()
      ) {
        const ext = path.extname(candidate).toLowerCase();
        const bytes = fs.readFileSync(candidate);
        return new Response(bytes, {
          status: 200,
          headers: {
            'Content-Type': MIME_MAP[ext] || 'application/octet-stream',
          },
        });
      }

      // SPA fallback (`not_found_handling = "single-page-application"`)
      const indexFile = path.join(rootDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        return new Response(fs.readFileSync(indexFile), {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      return new Response('Frontend build missing. Run `npm run build` first.', { status: 404 });
    },
  };
}

const port = Number(process.env.PORT || 4174);
const dbPath = path.join(PROJECT_ROOT, '.local-data', 'falcon-ecommerce.sqlite');
const { env } = await createBootstrappedLocalEnv({
  projectRoot: PROJECT_ROOT,
  dbPath,
  adminPassphrase: process.env.ADMIN_PASSPHRASE || 'falconx-local-dev-passphrase',
  seedDemo: true,
});
env.ASSETS = createStaticAssetsFetcher(DIST_CLIENT);

const server = http.createServer(async (nodeReq, nodeRes) => {
  try {
    const proto = (nodeReq.headers['x-forwarded-proto'] as string) || 'http';
    const host = nodeReq.headers.host || `127.0.0.1:${port}`;
    const fullUrl = `${proto}://${host}${nodeReq.url || '/'}`;

    const chunks: Buffer[] = [];
    for await (const chunk of nodeReq) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const rawBody = Buffer.concat(chunks);

    const headers = new Headers();
    for (const [k, v] of Object.entries(nodeReq.headers)) {
      if (Array.isArray(v)) {
        for (const item of v) headers.append(k, item);
      } else if (v !== undefined) {
        headers.set(k, v);
      }
    }

    const method = nodeReq.method || 'GET';
    const webReq = new Request(fullUrl, {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : rawBody,
    });

    const webRes = await worker.fetch(webReq, env);
    nodeRes.statusCode = webRes.status;
    webRes.headers.forEach((val, key) => {
      nodeRes.setHeader(key, val);
    });

    const arrayBuf = await webRes.arrayBuffer();
    nodeRes.end(Buffer.from(arrayBuf));
  } catch (err) {
    nodeRes.statusCode = 500;
    nodeRes.end(err instanceof Error ? err.message : 'Server error');
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log(`FalconX Commerce full-stack Worker + D1 + R2 server listening on http://0.0.0.0:${port}`);
});
