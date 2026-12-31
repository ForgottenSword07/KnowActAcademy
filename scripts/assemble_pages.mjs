#!/usr/bin/env node
/**
 * Assemble a pure Cloudflare Pages frontend shell into `_site/` using only
 * Vite build output (`.vite-dist/`) and lightweight static shell assets from `dist/`.
 *
 * Zero Python dependencies and zero heavy data/media assets required — ideal for
 * Cloudflare Pages Git auto-deployment (`npm run build:pages`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viteDist = path.join(root, '.vite-dist');
const distDir = path.join(root, 'dist');
const outDir = path.join(root, '_site');

const SHELL_FILES = [
  '404.html',
  '_headers',
  'config.json',
  'manifest.webmanifest',
  'sw.js',
  'THIRD-PARTY-LICENSES.txt',
  'favicon.ico',
  'favicon-dark.ico',
  'apple-touch-icon.png',
  'apple-touch-icon-dark.png',
];

const SHELL_DIRS = ['assets', 'vendor', 'linear-engine'];

if (!fs.existsSync(path.join(viteDist, 'index.html'))) {
  console.error('Missing .vite-dist/index.html — run `vite build` first.');
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

fs.cpSync(viteDist, outDir, { recursive: true });

for (const name of SHELL_FILES) {
  const src = path.join(distDir, name);
  if (!fs.existsSync(src)) {
    console.error(`Missing required shell file: dist/${name}`);
    process.exit(1);
  }
  fs.copyFileSync(src, path.join(outDir, name));
}

for (const dir of SHELL_DIRS) {
  const src = path.join(distDir, dir);
  if (!fs.existsSync(src)) {
    console.error(`Missing required shell directory: dist/${dir}`);
    process.exit(1);
  }
  fs.cpSync(src, path.join(outDir, dir), { recursive: true });
}

fs.writeFileSync(path.join(outDir, '.nojekyll'), '');

let files = 0;
let bytes = 0;
const walk = dir => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile()) {
      files += 1;
      bytes += fs.statSync(full).size;
    }
  }
};
walk(outDir);

console.log(`Pages shell assembled in _site/: ${files} files, ${(bytes / (1024 * 1024)).toFixed(2)} MiB`);
