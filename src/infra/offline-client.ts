import { appBaseURL, getAssetsBase, resolveAssetURL } from './app-base';

export const offlineSupported = () =>
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  'caches' in globalThis &&
  !!globalThis.crypto?.subtle;

function isVersionedWorkerVersion(version: string | null | undefined): version is string {
  return /^[a-f0-9]{64}$/.test(version ?? '');
}

function workerVersion(worker: ServiceWorker | null | undefined): string {
  if (!worker) return '';
  try {
    return new URL(worker.scriptURL).searchParams.get('version') || '';
  } catch {
    return '';
  }
}

function hasVersionedWorker(registration: ServiceWorkerRegistration | null | undefined): boolean {
  if (!registration) return false;
  return [registration.active, registration.waiting, registration.installing].some(worker =>
    isVersionedWorkerVersion(workerVersion(worker)),
  );
}

function offlineWorker(registration: ServiceWorkerRegistration | null | undefined): ServiceWorker | null {
  if (!registration) return null;
  const active = registration.active;
  if (isVersionedWorkerVersion(workerVersion(active))) return active;
  const waiting = registration.waiting;
  if (isVersionedWorkerVersion(workerVersion(waiting))) return waiting;
  return active ?? waiting ?? null;
}

/**
 * Register a lightweight fetch-capable service worker for PWA installability
 * without downloading the (large) offline manifest. Opening the offline page
 * upgrades the same scope to the versioned offline worker.
 */
export async function ensurePwaServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!offlineSupported()) return null;
  const base = appBaseURL();
  let registration = await navigator.serviceWorker.getRegistration(base.href);
  if (registration?.scope !== base.href) registration = undefined;
  if (registration) return registration;
  return navigator.serviceWorker.register(new URL('sw.js', base).href, {
    scope: base.pathname,
    updateViaCache: 'none',
  });
}

export function workerRequest(
  worker: ServiceWorker | null,
  message: Record<string, any>,
  onProgress: (data: any) => void = () => {},
): Promise<any> {
  return new Promise((resolve, reject) => {
    if (!worker) {
      reject(new Error('离线服务尚未准备好'));
      return;
    }
    const channel = new MessageChannel();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (error: Error | null, value?: any) => {
      if (timer) clearTimeout(timer);
      channel.port1.close();
      error ? reject(error) : resolve(value);
    };
    const reset = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => finish(new Error('离线操作超时，请重试')), 60000);
    };
    channel.port1.onmessage = ({ data }) => {
      if (data.progress) {
        reset();
        onProgress(data);
      } else {
        finish(data.error ? new Error(data.error) : null, data.result);
      }
    };
    reset();
    worker.postMessage(message, [channel.port2]);
  });
}

async function waitForWorkerInstalled(worker: ServiceWorker): Promise<void> {
  if (['installed', 'activated'].includes(worker.state)) return;
  await new Promise<void>((resolve, reject) => {
    const changed = () => {
      if (['installed', 'activated'].includes(worker.state)) {
        worker.removeEventListener('statechange', changed);
        resolve();
      } else if (worker.state === 'redundant') {
        worker.removeEventListener('statechange', changed);
        reject(new Error('离线版本安装失败，已下载内容仍保留'));
      }
    };
    worker.addEventListener('statechange', changed);
    changed();
  });
}

async function waitForVersionedWorker(
  registration: ServiceWorkerRegistration,
  version: string,
): Promise<ServiceWorker> {
  const findAny = () => {
    for (const worker of [registration.waiting, registration.active, registration.installing]) {
      if (worker && workerVersion(worker) === version) return worker;
    }
    return null;
  };
  let worker = findAny();
  if (!worker) {
    worker = await new Promise<ServiceWorker>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        registration.removeEventListener('updatefound', onUpdate);
      };
      const attempt = () => {
        const found = findAny();
        if (!found) return false;
        cleanup();
        resolve(found);
        return true;
      };
      const onUpdate = () => {
        attempt();
      };
      timer = setTimeout(() => {
        if (!attempt()) {
          cleanup();
          reject(new Error('离线服务安装失败'));
        }
      }, 30000);
      registration.addEventListener('updatefound', onUpdate);
      if (!attempt()) queueMicrotask(attempt);
    });
  }
  await waitForWorkerInstalled(worker);
  const active = registration.active;
  if (worker.state === 'installed' && (!active || workerVersion(active) !== version)) {
    if (active) {
      try {
        await workerRequest(worker, { type: 'activate' });
      } catch {
        /* The waiting worker can still serve requests; activation retries on reload. */
      }
    }
    await new Promise<void>(resolve => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const cleanup = () => {
        if (timer) clearTimeout(timer);
        worker!.removeEventListener('statechange', changed);
      };
      const changed = () => {
        if (worker!.state === 'activated' || worker!.state === 'redundant') {
          cleanup();
          resolve();
        }
      };
      worker!.addEventListener('statechange', changed);
      changed();
      timer = setTimeout(() => {
        cleanup();
        resolve();
      }, 5000);
    });
  }
  return worker;
}

export interface OfflineManifest {
  format: string;
  version: string;
  bankRevision: string;
  shell: string[];
  shellBytes: number;
  chapters: Array<{
    id: string;
    subjectId: string;
    chapterId: string;
    name: string;
    parentId: string | null;
    subjectName: string;
    textbookId?: string;
    textbookName?: string;
    questions: number;
    bytes: number;
    assets: string[];
  }>;
}

export interface OfflineState {
  ready: boolean;
  attempted: boolean;
  busy: boolean;
  error: string;
  message: string;
  version?: string;
  manifest: OfflineManifest | null;
  packages: Array<{ id: string; name: string; subjectId: string; subjectName: string; questions: number; bytes: number; savedAt: number; version: string }>;
  progress: { done: number; total: number } | null;
  update: OfflineManifest | null;
}

async function fetchManifest(fresh = false): Promise<OfflineManifest> {
  const manifestUrl = resolveAssetURL('./offline-manifest.json') + (fresh ? '?check=' + Date.now() : '');
  const response = await fetch(manifestUrl, {
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('暂时无法获取离线版本，请联网后重试');
  const data = await response.json();
  if (data.format !== 'zhixing.offline.v1' || !/^[a-f0-9]{64}$/.test(data.version) || !Array.isArray(data.chapters)) {
    throw new Error('离线版本信息无效');
  }
  return data as OfflineManifest;
}

export function createOfflineManager(onChange: (kind: 'state' | 'progress') => void) {
  const base = appBaseURL();
  const state: OfflineState = {
    ready: false,
    attempted: false,
    busy: false,
    error: '',
    message: '',
    manifest: null,
    packages: [],
    progress: null,
    update: null,
  };
  let registration: ServiceWorkerRegistration | undefined;
  let initializing: Promise<void> | null = null;
  let reloadPending = false;

  if (offlineSupported()) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloadPending) location.reload();
    });
  }

  async function status() {
    const result = await workerRequest(offlineWorker(registration), { type: 'status' });
    state.packages = result.packages;
    state.version = result.version;
  }

  function swScriptURL(version: string): URL {
    const url = new URL('sw.js', base);
    url.searchParams.set('version', version);
    const ab = getAssetsBase();
    if (ab) url.searchParams.set('assetsBase', ab);
    return url;
  }

  async function ensure() {
    if (state.ready) return;
    if (initializing) return initializing;
    state.attempted = true;
    initializing = (async () => {
      if (!offlineSupported()) {
        throw new Error('当前浏览器未提供离线存储服务，请使用支持 Service Worker 的 HTTPS 浏览器');
      }
      registration = await navigator.serviceWorker.getRegistration(base.href);
      if (registration?.scope !== base.href) registration = undefined;
      if (!registration || !hasVersionedWorker(registration)) {
        const data = await fetchManifest(true);
        registration = await navigator.serviceWorker.register(swScriptURL(data.version), {
          scope: base.pathname,
          updateViaCache: 'none',
        });
        await waitForVersionedWorker(registration, data.version);
      }
      await status();
      state.manifest = await fetchManifest();
      state.ready = true;
      state.error = '';
      onChange('state');
    })()
      .catch((error: any) => {
        state.error = error.message;
        onChange('state');
      })
      .finally(() => {
        initializing = null;
      });
    return initializing;
  }

  async function action(
    type: 'download' | 'remove' | 'clean' | 'check' | 'update',
    id?: string | string[],
    beforeReload?: () => Promise<void>,
  ) {
    await ensure();
    if (!state.ready || state.busy) return;
    state.busy = true;
    state.error = '';
    state.message = '';
    state.progress = null;
    onChange('state');
    try {
      const worker = offlineWorker(registration);
      if (type === 'download' && id) {
        const ids = (Array.isArray(id) ? id : [id]).filter(Boolean);
        if (!ids.length) return;
        await workerRequest(worker, { type: 'download', ids }, progress => {
          state.progress = progress;
          onChange('progress');
        });
        await status();
        state.message = ids.length > 1 ? `已完整下载 ${ids.length} 个章节，可以离线练习` : '章节已完整下载，可以离线练习';
      } else if (type === 'remove' && typeof id === 'string' && id) {
        await workerRequest(worker, { type: 'remove', id });
        await status();
        state.message = '已移除该离线包，作答记录继续保留';
      } else if (type === 'clean') {
        await workerRequest(worker, { type: 'clean' });
        await status();
        state.message = '旧版本离线资源已清理';
      } else if (type === 'check') {
        const latest = await fetchManifest(true);
        state.update = latest.version !== state.version ? latest : null;
        state.message = state.update ? '发现新版本，更新后刷新页面使用' : '当前离线内容已是最新版本';
      } else if (type === 'update' && state.update) {
        registration = await navigator.serviceWorker.register(swScriptURL(state.update.version), {
          scope: base.pathname,
          updateViaCache: 'none',
        });
        if (
          !registration.waiting &&
          !registration.installing &&
          registration.active &&
          new URL(registration.active.scriptURL).searchParams.get('version') !== state.update.version
        ) {
          await new Promise(resolve => registration!.addEventListener('updatefound', resolve, { once: true }));
        }
        let nextWorker = registration.waiting ?? registration.installing;
        if (nextWorker && !['installed', 'activated'].includes(nextWorker.state)) {
          await new Promise<void>((resolve, reject) => {
            const changed = () => {
              if (nextWorker!.state === 'installed') {
                nextWorker!.removeEventListener('statechange', changed);
                resolve();
              } else if (nextWorker!.state === 'redundant') {
                nextWorker!.removeEventListener('statechange', changed);
                reject(new Error('新版本安装失败'));
              }
            };
            nextWorker!.addEventListener('statechange', changed);
            changed();
          });
        }
        nextWorker = registration.waiting ?? registration.active;
        const ids = state.packages.map(row => row.id).filter(pkgId => state.update!.chapters.some(ch => ch.id === pkgId));
        await workerRequest(nextWorker, { type: 'download', ids }, progress => {
          state.progress = progress;
          onChange('progress');
        });
        await beforeReload?.();
        reloadPending = true;
        await workerRequest(nextWorker, { type: 'activate' });
        if (navigator.serviceWorker.controller?.scriptURL === nextWorker?.scriptURL) location.reload();
      }
    } catch (error: any) {
      state.error = error.message;
    } finally {
      state.busy = false;
      state.progress = null;
      onChange('state');
    }
  }

  return { state, ensure, action };
}
