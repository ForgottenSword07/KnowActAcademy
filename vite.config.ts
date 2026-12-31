import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.join(rootDir, '_site');
const assetsDir = path.join(rootDir, 'assets');
const distDir = path.join(rootDir, 'dist');

const STATIC_PREFIXES = [
  '/data/',
  '/question-content/',
  '/figure-index/',
  '/figure-packs/',
  '/question-figures/',
  '/question-images/',
  '/course-pack-assets/',
  '/cet-content/',
  '/cet-papers/',
  '/cet-notes/',
  '/final-exams/',
  '/final-exam-source/',
  '/linear-engine/',
  '/vendor/',
  '/assets/',
  '/knowledge-source/',
];

const STATIC_FILES = new Set([
  '/config.json',
  '/manifest.webmanifest',
  '/offline-manifest.json',
  '/favicon.ico',
  '/favicon-dark.ico',
  '/apple-touch-icon.png',
  '/apple-touch-icon-dark.png',
  '/sw.js',
  '/THIRD-PARTY-LICENSES.txt',
]);

const MIME_TYPES: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.gz': 'application/gzip',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
};

function serveExistingStaticData(): Plugin {
  const resolveFile = (pathname: string): string | null => {
    const clean = decodeURIComponent(pathname);
    if (clean.includes('..') || clean.includes('\\')) return null;
    if (!STATIC_FILES.has(clean) && !STATIC_PREFIXES.some(prefix => clean.startsWith(prefix))) {
      return null;
    }
    const rel = clean.slice(1);
    for (const base of [siteDir, assetsDir, distDir]) {
      const candidate = path.resolve(base, rel);
      if (candidate.startsWith(base + path.sep) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  };

  const middleware = (req: any, res: any, next: any) => {
    const rawUrl = req.url?.split('?')[0] ?? '/';
    const file = resolveFile(rawUrl);
    if (!file) return next();
    const ext = path.extname(file).toLowerCase();
    res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
    if (ext === '.gz') res.setHeader('Content-Encoding', 'identity');
    fs.createReadStream(file).pipe(res);
  };

  return {
    name: 'serve-existing-static-data',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  base: './',
  publicDir: false,
  plugins: [preact(), tailwindcss(), serveExistingStaticData()],
  resolve: {
    alias: {
      '@': path.resolve(rootDir, 'src'),
      '@legacy': path.resolve(rootDir, 'dist'),
    },
  },
  build: {
    outDir: '.vite-dist',
    emptyOutDir: true,
    assetsDir: 'web-assets',
    target: 'es2022',
  },
});
