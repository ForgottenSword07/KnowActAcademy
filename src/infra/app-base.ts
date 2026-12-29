/**
 * Authoritative runtime base URL for the deployed app.
 *
 * Do NOT use `new URL('./', import.meta.url)` inside Vite-bundled modules,
 * because bundled chunks live under `./web-assets/` rather than the app root.
 * `document.baseURI` stays anchored at `/` or `/<repo-name>/`.
 */
export function appBaseURL(): URL {
  if (typeof document !== 'undefined' && document.baseURI) {
    return new URL('./', document.baseURI);
  }
  if (typeof location !== 'undefined' && location.href) {
    return new URL('./', location.href);
  }
  return new URL('http://localhost/');
}

export function resolveAppURL(relativePath: string): string {
  return new URL(relativePath, appBaseURL()).href;
}

export const storageName = 'zhixing-study:' + appBaseURL().pathname;
export const uiPrefsStorageKey = 'zhixing-ui:' + appBaseURL().pathname;

let assetsBase = normalizeAssetsBase(
  typeof import.meta !== 'undefined' ? (import.meta.env?.VITE_ASSETS_BASE as string | undefined) : '',
);
let apiBase = normalizeAssetsBase(
  typeof import.meta !== 'undefined' ? (import.meta.env?.VITE_API_BASE as string | undefined) : '',
);

function normalizeAssetsBase(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().replace(/\/+$/, '');
}

/**
 * Configure the external object-storage base URL (e.g. Cloudflare R2 custom domain).
 * When empty, asset URLs resolve relative to `appBaseURL()` for local/same-origin use.
 */
export function setAssetsBase(raw?: string): void {
  assetsBase = normalizeAssetsBase(raw);
}

export function getAssetsBase(): string {
  return assetsBase;
}

export function setApiBase(raw?: string): void {
  apiBase = normalizeAssetsBase(raw);
}

export function getApiBase(): string {
  return apiBase;
}

/**
 * Base URL for decoupled data/media assets (`assetsBase + '/'` when configured,
 * otherwise same-origin `appBaseURL()`).
 */
export function assetsBaseURL(): URL {
  return assetsBase ? new URL(assetsBase + '/') : appBaseURL();
}

/**
 * Resolve a decoupled heavy asset path (`cet-content/`, `cet-papers/`,
 * `final-exam-source/`, `knowledge-source/`, `data/bank.json`).
 */
export function resolveAssetURL(relativePath: string): string {
  if (/^https?:\/\//i.test(relativePath)) return relativePath;
  const clean = relativePath.replace(/^\.\//, '').replace(/^\/+/, '');
  return assetsBase ? `${assetsBase}/${clean}` : resolveAppURL('./' + clean);
}

let configPromise: Promise<{ apiBase?: string; assetsBase?: string }> | null = null;

/**
 * Load runtime `./config.json` once and apply `assetsBase` when present.
 * An explicit build-time `VITE_ASSETS_BASE` stays authoritative only if config omits it.
 */
export function loadAppConfig(): Promise<{ apiBase?: string; assetsBase?: string }> {
  if (!configPromise) {
    configPromise = fetch(resolveAppURL('./config.json'), { cache: 'no-cache' })
      .then(res => (res.ok ? res.json() : {}))
      .then((cfg: any) => {
        if (cfg && typeof cfg.assetsBase === 'string' && cfg.assetsBase.trim()) {
          setAssetsBase(cfg.assetsBase);
        }
        if (cfg && typeof cfg.apiBase === 'string' && cfg.apiBase.trim()) {
          setApiBase(cfg.apiBase);
        }
        return cfg ?? {};
      })
      .catch(() => ({}));
  }
  return configPromise;
}
