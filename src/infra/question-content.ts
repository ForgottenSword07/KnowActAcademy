import { normalizeBank, getBankIndex } from '@legacy/core.mjs';
import { fetchJSON } from './resources';
import { resolveAssetURL } from './app-base';
import { loadNativeFigure, nativeFigureID, nativeFigureChunk, questionImageURL } from './assets';

const caches = new WeakMap<object, { chunks: Map<string, Promise<Map<string, any>>>; questions: Map<string, any> }>();
const fullLoads = new WeakMap<object, Promise<any>>();

function cacheFor(bank: any) {
  let entry = caches.get(bank);
  if (!entry) {
    entry = { chunks: new Map(), questions: new Map() };
    caches.set(bank, entry);
  }
  return entry;
}

export function loadedQuestion(bank: any, id: string): any {
  return bank?.contentCatalog ? cacheFor(bank).questions.get(id) : getBankIndex(bank).questions.get(id);
}

export async function loadQuestionContent(
  bank: any,
  ids: string[],
  { signal, keepIds = [] }: { signal?: AbortSignal; keepIds?: string[] } = {},
): Promise<void> {
  if (!bank?.contentCatalog) return;
  const cache = cacheFor(bank);
  const index = getBankIndex(bank).questions;
  const chunks = new Set<string>(
    ids
      .filter(id => !cache.questions.has(id))
      .map(id => {
        const chunk = index.get(id)?.contentChunk;
        if (!/^[a-f0-9]{16}$/.test(chunk ?? '')) throw new Error('题目内容索引无效');
        return chunk;
      }),
  );

  const loaded = new Map<string, Map<string, any>>(
    await Promise.all(
      [...chunks].map(async chunk => {
        if (!cache.chunks.has(chunk)) {
          const pending = (async () => {
            const data = await fetchJSON(resolveAssetURL(`./question-content/${chunk}.json`), { cache: 'force-cache' });
            if (data.format !== 'zhixing.question-chunk.v1' || data.revision !== bank.revision || !Array.isArray(data.questions)) {
              throw new Error('题目内容版本不一致，请刷新后重试');
            }
            const full = normalizeBank({ ...bank, contentCatalog: undefined, questions: data.questions });
            for (const q of full.questions) {
              const entry = index.get(q.id);
              if (
                !entry ||
                entry.contentChunk !== chunk ||
                q.subjectId !== entry.subjectId ||
                q.chapterId !== entry.chapterId ||
                q.type !== entry.type ||
                JSON.stringify(q.answer) !== JSON.stringify(entry.answer)
              ) {
                throw new Error('题目内容与目录不匹配');
              }
            }
            return new Map<string, any>(full.questions.map((q: any) => [q.id, q]));
          })();
          cache.chunks.set(chunk, pending);
          pending.catch(() => {
            if (cache.chunks.get(chunk) === pending) cache.chunks.delete(chunk);
          });
          if (cache.chunks.size > 24) {
            const firstKey = cache.chunks.keys().next().value;
            if (firstKey) cache.chunks.delete(firstKey);
          }
        }
        return [chunk, await cache.chunks.get(chunk)!] as const;
      }),
    ),
  );

  if (signal?.aborted) throw new DOMException('题目加载已取消', 'AbortError');
  for (const id of ids) {
    if (!cache.questions.has(id)) {
      const q = loaded.get(index.get(id)?.contentChunk)?.get(id);
      if (!q) throw new Error('题目正文不完整，请重试');
      cache.questions.set(id, q);
    }
  }
  const wanted = new Set([...ids, ...keepIds]);
  for (const id of cache.questions.keys()) {
    if (cache.questions.size > Math.max(256, ids.length) && !wanted.has(id)) {
      cache.questions.delete(id);
    }
  }
}

export async function materializeBank(bank: any): Promise<any> {
  if (!bank?.contentCatalog) return bank;
  if (!fullLoads.has(bank)) {
    fullLoads.set(
      bank,
      (async () => {
        const raw = await fetchJSON(resolveAssetURL('./data/bank.json'), { timeout: 45000 });
        if (raw.revision !== bank.revision || raw.questions?.length !== bank.questions.length) {
          throw new Error('完整题库版本已变化，请刷新网站后重新导出');
        }
        const full = normalizeBank(raw);
        const index = getBankIndex(full).questions;
        if (bank.questions.some((q: any) => !index.has(q.id))) {
          throw new Error('完整题库与目录不匹配');
        }
        full.managedBundle = bank.managedBundle;
        full.importedAt = bank.importedAt;
        return full;
      })(),
    );
  }
  try {
    return await fullLoads.get(bank);
  } finally {
    fullLoads.delete(bank);
  }
}

/**
 * Rewrite legacy `/api/question-figure/...` and `/api/question-image/...` `src` attributes
 * to `data-src` before inserting into DOM, preventing spurious `/api/*` requests.
 */
export function prepareRichHtml(html: string): string {
  return String(html || '').replace(
    /\bsrc=(["'])(\/api\/question-(?:figure|image)\/[^"']+)\1/g,
    'data-src=$1$2$1',
  );
}

/**
 * Hydrate question images/figures inside a rendered container using Vite-safe base URLs.
 */
export async function hydrateQuestionMedia(container: HTMLElement): Promise<void> {
  const imgs = Array.from(container.querySelectorAll<HTMLImageElement>('img'));
  await Promise.allSettled(
    imgs.map(async img => {
      const raw = img.getAttribute('src') || img.dataset.src || '';
      if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return;
      const fid = nativeFigureID(raw);
      if (fid) {
        try {
          const dataUrl = await loadNativeFigure(fid, undefined, fetch, nativeFigureChunk(raw));
          if (img.isConnected) {
            img.src = dataUrl;
            img.dataset.invertDark = 'true';
          }
        } catch {
          img.alt = img.alt || '插图加载失败';
        }
        return;
      }
      if (raw.startsWith('/api/question-image/')) {
        img.src = questionImageURL(raw);
        img.dataset.invertDark = 'true';
      } else if (raw.startsWith('./question-figures/') || raw.startsWith('./course-pack-assets/')) {
        img.src = questionImageURL(raw);
      }
    }),
  );
}
