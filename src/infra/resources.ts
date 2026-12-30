import { resolveAppURL } from './app-base';
import { enhanceMathExpression } from './math-display';

let mathRequest: Promise<void> | undefined;

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[data-src="${src}"]`);
    if (existing?.dataset.loaded === 'true') return resolve();
    const node = document.createElement('script');
    node.src = src;
    node.dataset.src = src;
    node.onload = () => {
      node.dataset.loaded = 'true';
      resolve();
    };
    node.onerror = () => {
      node.remove();
      reject(new Error(`脚本加载失败：${src}`));
    };
    document.head.append(node);
  });
}

export function loadStylesheet(href: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLLinkElement>(`link[rel="stylesheet"][data-href="${href}"]`);
    if (existing) return resolve();
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.href = href;
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      reject(new Error(`样式加载失败：${href}`));
    };
    document.head.append(link);
  });
}

export function loadMath(): Promise<void> {
  mathRequest ??= Promise.all([
    loadStylesheet(resolveAppURL('./vendor/katex/katex.min.css')),
    loadScript(resolveAppURL('./vendor/katex/katex.min.js')).then(() =>
      loadScript(resolveAppURL('./vendor/katex/auto-render.min.js')),
    ),
  ])
    .then(() => undefined)
    .catch(err => {
      mathRequest = undefined;
      throw err;
    });
  return mathRequest;
}

export function renderMathIn(el: HTMLElement, options: { compact?: boolean } = {}): void {
  const render = (globalThis as any).renderMathInElement;
  if (typeof render !== 'function') return;
  try {
    render(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '\\[', right: '\\]', display: true },
        { left: '$', right: '$', display: false },
        { left: '\\(', right: '\\)', display: false },
      ],
      preProcess(this: { displayMode?: boolean }, expr: string) {
        return enhanceMathExpression(expr, {
          displayMode: Boolean(this?.displayMode),
          compact: Boolean(options.compact),
        });
      },
      throwOnError: false,
      strict: 'ignore',
    });
  } catch {
    /* Non-fatal: keep raw text visible if a formula fails to parse. */
  }
}

export interface FetchJSONOptions extends RequestInit {
  timeout?: number;
  gzip?: boolean;
}

export async function fetchJSON<T = any>(
  url: string,
  { timeout = 12000, gzip = false, ...options }: FetchJSONOptions = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const resolved = url.startsWith('./') ? resolveAppURL(url) : url;
    const response = await fetch(resolved, { cache: 'no-cache', ...options, signal: controller.signal });
    if (!response.ok) throw new Error(`资源加载失败（${response.status}）`);
    if (gzip) {
      const payload = await response.blob();
      if (new Uint8Array(await payload.slice(0, 1).arrayBuffer())[0] === 31) {
        return (await new Response(payload.stream().pipeThrough(new DecompressionStream('gzip'))).json()) as T;
      }
      return JSON.parse(await payload.text()) as T;
    }
    return (await response.json()) as T;
  } catch (error: any) {
    if (error?.name === 'AbortError') throw new Error('资源加载超时，请检查网络后重试');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
