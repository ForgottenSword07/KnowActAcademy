import { assetsBaseURL, storageName } from './app-base';

export { storageName };

export function questionImageURL(value: unknown, base: URL = assetsBaseURL()): string {
  const raw = String(value ?? '');
  if (/^\/api\/question-image\/[a-z0-9-]+\/(stem|analysis|option-[A-H])\/\d+\.webp(?:\?[^#]*)?$/.test(raw)) {
    return new URL('./question-images/' + raw.slice('/api/question-image/'.length), base).href;
  }
  return new URL(raw, base).href;
}

const nativeFigureChunks = new Map<string, Promise<Record<string, string>>>();
const nativeFigureIndexes = new Map<string, Promise<Record<string, string> | null>>();

function cached<T>(
  cache: Map<string, Promise<T>>,
  url: string,
  request: typeof fetch,
  mode: RequestCache,
  validate: (data: any) => T,
): Promise<T> {
  if (!cache.has(url)) {
    const pending = (async () => {
      const response = await request(url, { cache: mode });
      if (!response.ok) {
        if (response.status === 404 && cache === nativeFigureIndexes) return null as T;
        throw new Error('题目插图加载失败');
      }
      return validate(await response.json());
    })();
    cache.set(url, pending);
    pending.catch(() => {
      if (cache.get(url) === pending) cache.delete(url);
    });
    if (cache.size > 64) {
      const firstKey = cache.keys().next().value;
      if (firstKey) cache.delete(firstKey);
    }
  }
  const value = cache.get(url)!;
  cache.delete(url);
  cache.set(url, value);
  return value;
}

export function nativeFigureID(value: unknown): string | null {
  return /^\/api\/question-figure\/(?:[a-f0-9]{16}\/)?([a-f0-9]{24})$/.exec(String(value ?? ''))?.[1] ?? null;
}

export function nativeFigureChunk(value: unknown): string {
  return /^\/api\/question-figure\/([a-f0-9]{16})\/[a-f0-9]{24}$/.exec(String(value ?? ''))?.[1] ?? '';
}

export async function loadNativeFigure(
  id: string,
  base: URL = assetsBaseURL(),
  request: typeof fetch = fetch,
  chunk = '',
): Promise<string> {
  if (!/^[a-f0-9]{24}$/.test(String(id))) throw new Error('题目插图 ID 无效');
  if (chunk && !/^[a-f0-9]{16}$/.test(chunk)) throw new Error('题目插图版本无效');

  let pack: string | null = null;
  if (chunk) {
    const indexURL = new URL(`./figure-index/${id.slice(0, 2)}-${chunk}.json`, base).href;
    const entries = await cached(nativeFigureIndexes, indexURL, request, 'no-cache', data => {
      if (data.format !== 'zhixing.figure-index.v1' || !data.packs || typeof data.packs !== 'object') {
        throw new Error('题目插图索引格式错误');
      }
      return data.packs as Record<string, string>;
    });
    if (entries) {
      pack = entries[id] ?? null;
      if (!/^[a-f0-9]{16}$/.test(pack ?? '')) throw new Error('题目插图索引无效');
    }
  }

  const url = new URL(
    pack ? `./figure-packs/${pack}.json` : `./question-figures/${id.slice(0, 2)}${chunk ? '-' + chunk : ''}.json`,
    base,
  ).href;

  const figures = await cached(nativeFigureChunks, url, request, 'force-cache', data => {
    if (data.format !== 'zhixing.figure-chunk.v1' || !data.figures || typeof data.figures !== 'object') {
      throw new Error('题目插图文件格式错误');
    }
    return data.figures as Record<string, string>;
  });

  const source = figures[id];
  if (
    typeof source !== 'string' ||
    source.length > 16 * 1024 * 1024 ||
    !/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(source)
  ) {
    throw new Error('题目插图内容无效');
  }
  return source;
}
