import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import './styles/tokens.css';
import { installGlobalRipple } from './design-system/ripple';
import { initPwa, isStandaloneMode } from './infra/pwa';
import { bootstrapApp, useAppState } from './state/store';
import { matchFeature } from './registry';
import type { FeaturePageProps } from './registry/types';
import { AppShell } from './shell/AppShell';
import { navigateTo, useHashRoute } from './shell/router';
import { Button, Card, CircularProgress, LinearProgress } from './design-system/components';

declare global {
  interface Window {
    __zhixingMounted?: boolean;
    __zhixingRecoverAssets?: (extraUrls?: string[]) => Promise<void>;
  }
}

const CHUNK_RELOAD_KEY = 'zhixing:chunk-reload';
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

function isChunkLoadError(err: unknown): boolean {
  const msg = String((err as { message?: unknown } | null)?.message ?? err ?? '');
  return (
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg) ||
    /ChunkLoadError/i.test(msg) ||
    /MIME type/i.test(msg)
  );
}

function reloadFreshPage(): void {
  if (typeof window.__zhixingRecoverAssets === 'function') {
    void window.__zhixingRecoverAssets();
    return;
  }
  const entry = location.href.split('#')[0];
  void fetch(entry, { cache: 'reload', credentials: 'same-origin' })
    .catch(() => {})
    .finally(() => location.reload());
}

function tryAutoRecoverChunk(): boolean {
  if (navigator.onLine === false) return false;
  const now = Date.now();
  let last = 0;
  try {
    last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
  } catch {
    // ignore storage errors
  }
  if (last && now - last <= CHUNK_RELOAD_COOLDOWN_MS) return false;
  try {
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
  } catch {
    // ignore storage errors
  }
  reloadFreshPage();
  return true;
}

window.addEventListener('vite:preloadError', event => {
  if (tryAutoRecoverChunk()) {
    event.preventDefault();
  }
});

const componentCache = new Map<string, ComponentType<FeaturePageProps>>();

function App() {
  const appState = useAppState();
  const route = useHashRoute();
  const feature = matchFeature(route.path);
  const [Page, setPage] = useState<ComponentType<FeaturePageProps> | null>(() => componentCache.get(feature.id) ?? null);
  const [loadErr, setLoadErr] = useState('');

  useEffect(() => {
    void bootstrapApp();
  }, []);

  useEffect(() => {
    setLoadErr('');
    const cached = componentCache.get(feature.id);
    if (cached) {
      setPage(() => cached);
      return;
    }
    let cancelled = false;
    setPage(null);
    feature
      .load()
      .then(mod => {
        componentCache.set(feature.id, mod.default);
        if (!cancelled) setPage(() => mod.default);
      })
      .catch(err => {
        if (cancelled) return;
        if (isChunkLoadError(err) && tryAutoRecoverChunk()) return;
        setLoadErr(
          isChunkLoadError(err)
            ? '站点可能刚刚更新，当前页面模块加载失败，请点击下方按钮重新加载。'
            : err?.message || '页面加载失败',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [feature.id]);

  if (!appState.ready) {
    return (
      <div class="min-h-dvh bg-surface text-on-surface flex flex-col items-center justify-center gap-4 p-6">
        <div class="md-enter flex flex-col items-center gap-4">
          <div class="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-on-primary text-[26px] font-bold shadow-[var(--md-elevation-1)]">
            知
          </div>
          <p class="text-[14px] text-on-surface-variant">正在加载知行Hub题库…</p>
          <LinearProgress indeterminate label="正在加载知行Hub题库" class="!h-1.5 !w-44" />
        </div>
      </div>
    );
  }

  const routeLoading = !Page && !loadErr && !(feature.requiresBank && appState.bankError);
  let content;
  if (feature.requiresBank && appState.bankError) {
    content = (
      <Card class="md-route-enter">
        <h2 class="text-[16px] font-semibold text-error">题库加载失败</h2>
        <p class="mt-2 text-[14px] text-on-surface-variant">{appState.bankError.message}</p>
        <div class="mt-4">
          <Button variant="filled" onClick={reloadFreshPage}>
            重新加载页面
          </Button>
        </div>
      </Card>
    );
  } else if (loadErr) {
    content = (
      <Card class="md-route-enter">
        <p class="text-[14px] text-error">{loadErr}</p>
        <div class="mt-4">
          <Button variant="filled" onClick={reloadFreshPage}>
            重新加载页面
          </Button>
        </div>
      </Card>
    );
  } else if (!Page) {
    content = (
      <div class="md-fade-in flex flex-col items-center justify-center gap-3 py-16 text-[14px] text-on-surface-variant">
        <CircularProgress size={28} label="正在加载页面模块" />
        <span>页面加载中…</span>
      </div>
    );
  } else {
    content = (
      <div key={feature.id} class="md-route-enter">
        <Page path={route.path} query={route.query} navigate={navigateTo} />
      </div>
    );
  }

  return (
    <AppShell appState={appState} routePath={route.path} loading={routeLoading}>
      {content}
    </AppShell>
  );
}

const mount = document.getElementById('app');
initPwa();

if (mount) {
  installGlobalRipple();
  window.__zhixingMounted = true;
  render(<App />, mount);
}

// Belt-and-suspenders for installed windows: block the native pull-to-refresh
// gesture when the app scroller is already at the top.
if (isStandaloneMode()) {
  const scroller = document.getElementById('app') ?? document.scrollingElement;
  let startX = 0;
  let startY = 0;
  document.addEventListener(
    'touchstart',
    event => {
      if (event.touches.length !== 1) return;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
    },
    { passive: true },
  );
  document.addEventListener(
    'touchmove',
    event => {
      if (event.touches.length !== 1 || !scroller) return;
      const dx = event.touches[0].clientX - startX;
      const dy = event.touches[0].clientY - startY;
      const atTop = (scroller as HTMLElement).scrollTop <= 0;
      if (atTop && dy > 0 && Math.abs(dy) > Math.abs(dx)) {
        event.preventDefault();
      }
    },
    { passive: false },
  );
}
