import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(rootDir, 'src');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const target = path.join(srcDir, specifier.slice(2));
      for (const candidate of [target, `${target}.ts`, `${target}.tsx`, `${target}.mjs`]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const base = path.resolve(parentDir, specifier);
      if (!path.extname(base)) {
        for (const ext of ['.ts', '.tsx', '.mjs', '.js']) {
          if (fs.existsSync(base + ext)) {
            return { url: pathToFileURL(base + ext).href, shortCircuit: true };
          }
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(String(k), String(v)),
    removeItem: k => map.delete(k),
    clear: () => map.clear(),
  };
}

globalThis.localStorage = createMemoryStorage();
globalThis.sessionStorage = createMemoryStorage();

const pwa = await import('../src/infra/pwa.ts');

test('pwa: platform and browser detection covers common install targets', () => {
  assert.equal(pwa.detectInstallPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148', 5), 'ios');
  assert.equal(
    pwa.detectInstallPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5),
    'ios',
    'iPadOS desktop UA should be treated as iOS',
  );
  assert.equal(pwa.detectInstallPlatform('Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/130.0.0.0 Mobile'), 'android');
  assert.equal(pwa.detectInstallPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'), 'macos');
  assert.equal(pwa.detectInstallPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/130.0.0.0'), 'windows');
  assert.equal(pwa.detectInstallBrowser('Mozilla/5.0 (Macintosh) Version/18.0 Safari/605.1.15'), 'safari');
  assert.equal(pwa.detectInstallBrowser('Mozilla/5.0 (Linux; Android 15) Chrome/130.0.0.0 Mobile Safari/537.36'), 'chrome');
  assert.equal(pwa.detectInstallBrowser('Mozilla/5.0 (Windows NT 10.0) Edg/130.0.0.0'), 'edge');
  assert.equal(pwa.detectInstallBrowser('Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0'), 'firefox');
});

test('pwa: install prompt dismissal flag is isolated by app base path', () => {
  globalThis.localStorage.clear();
  assert.equal(pwa.isInstallPromptDismissed(), false);
  pwa.setInstallPromptDismissed(true);
  assert.equal(pwa.isInstallPromptDismissed(), true);
  assert.ok(globalThis.localStorage.getItem(pwa.getInstallPromptDismissedKey()));
  pwa.setInstallPromptDismissed(false);
  assert.equal(pwa.isInstallPromptDismissed(), false);
  assert.equal(globalThis.localStorage.getItem(pwa.getInstallPromptDismissedKey()), null);
});

test('pwa: beforeinstallprompt enables one-tap install and appinstalled updates status', async () => {
  const media = new Map([
    ['(display-mode: standalone)', false],
    ['(display-mode: fullscreen)', false],
    ['(display-mode: window-controls-overlay)', false],
  ]);
  const mockWindow = new EventTarget();
  mockWindow.matchMedia = query => ({
    matches: media.get(query) ?? false,
    addEventListener() {},
    removeEventListener() {},
  });
  globalThis.window = mockWindow;
  // Attach window listeners (main.tsx calls initPwa() at startup in the browser).
  assert.equal(pwa.getPwaSnapshot().canPrompt, false);

  const event = new Event('beforeinstallprompt', { cancelable: true });
  let prompted = false;
  event.prompt = async () => {
    prompted = true;
  };
  event.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
  Object.defineProperty(event, 'platforms', { value: ['web'] });
  mockWindow.dispatchEvent(event);

  const before = pwa.getPwaSnapshot();
  assert.equal(before.standalone, false);
  assert.equal(before.canPrompt, true);

  const result = await pwa.promptPwaInstall();
  assert.equal(result.outcome, 'accepted');
  assert.equal(prompted, true);
  assert.equal(pwa.getPwaSnapshot().canPrompt, false);
  assert.equal(pwa.getPwaSnapshot().installed, true);

  media.set('(display-mode: standalone)', true);
  mockWindow.dispatchEvent(new Event('appinstalled'));
  assert.equal(pwa.getPwaSnapshot().standalone, true);
  delete globalThis.window;
});

test('pwa: standalone mode contains scrolling to disable pull-to-refresh', () => {
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(rootDir, 'src/styles/tokens.css'), 'utf8');
  assert.match(html, /dataset\.standalone = standalone \? '1' : '0'/);
  assert.match(css, /@media \(display-mode: standalone\)/);
  assert.match(css, /html\[data-standalone='1'\] #app/);
  assert.match(css, /overscroll-behavior-y: none/);
  assert.match(css, /overflow-y: auto/);
});

test('pwa: manifest is standalone, subpath-safe, and references existing icons', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'dist/manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.id, './');
  assert.equal(manifest.color_scheme_dark.theme_color, '#111318');
  assert.equal(manifest.color_scheme_dark.background_color, '#111318');
  // Do not pin a light manifest background/theme: Android WebAPKs can use it
  // for the system navigation bar and ignore the page's dark theme-color.
  assert.equal(manifest.theme_color, undefined);
  assert.equal(manifest.background_color, undefined);
  const sizes = new Set(manifest.icons.map(icon => icon.sizes));
  assert.ok(sizes.has('192x192'));
  assert.ok(sizes.has('512x512'));
  assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
  for (const icon of manifest.icons) {
    const target = path.join(rootDir, 'dist', icon.src.replace(/^\.\//, ''));
    assert.ok(fs.existsSync(target), `missing icon ${icon.src}`);
  }
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  assert.match(html, /rel="manifest"\s+href="\.\/manifest\.webmanifest"/);
  assert.match(html, /name="apple-mobile-web-app-capable"\s+content="yes"/);
  assert.match(html, /name="mobile-web-app-capable"\s+content="yes"/);
  assert.match(html, /name="viewport"\s+content="[^"]*viewport-fit=cover/);
  assert.match(html, /name="theme-color"\s+media="\(prefers-color-scheme: dark\)"\s+content="#111318"/);
  assert.match(html, /name="theme-color"\s+media="\(prefers-color-scheme: light\)"/);
  assert.match(html, /querySelectorAll\('meta\[name="theme-color"\]'\)/);
});
