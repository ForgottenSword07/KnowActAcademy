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
