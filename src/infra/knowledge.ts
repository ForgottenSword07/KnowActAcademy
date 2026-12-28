import { fetchJSON } from './resources';
import { appBaseURL } from './app-base';

export interface KnowledgeSource {
  id: string;
  name: string;
  path?: string;
  type: 'pdf' | 'md' | 'docx' | 'txt' | string;
  pages?: number;
  sha256?: string;
}

export interface KnowledgeArticle {
  id: string;
  title: string;
  category: string;
  kind?: string;
  minutes?: number;
  html: string;
  searchText?: string;
  headings?: Array<{ id: string; level: number; title: string }>;
  sources: Array<{ id: string; page?: number }>;
}

export interface KnowledgeBundle {
  revision?: string;
  articles: KnowledgeArticle[];
  sources: Record<string, KnowledgeSource>;
}

let cachedPromise: Promise<KnowledgeBundle> | null = null;

export function loadKnowledgeBundle(): Promise<KnowledgeBundle> {
  if (!cachedPromise) {
    cachedPromise = fetchJSON<KnowledgeBundle>('./data/knowledge.json', { timeout: 30000 }).catch(err => {
      cachedPromise = null;
      throw err;
    });
  }
  return cachedPromise;
}

export function knowledgeGroupId(bundle: KnowledgeBundle, article: KnowledgeArticle): string {
  const hasXigai = (article.sources ?? []).some(ref =>
    bundle.sources?.[ref.id]?.path?.startsWith('question-bank/习概/'),
  );
  return hasXigai ? 'xigai' : 'category:' + (article.category || '其他资料');
}

export interface KnowledgeGroup {
  id: string;
  name: string;
  articles: KnowledgeArticle[];
}

export function buildKnowledgeGroups(bundle: KnowledgeBundle): KnowledgeGroup[] {
  const map = new Map<string, KnowledgeGroup>();
  for (const article of bundle.articles ?? []) {
    const id = knowledgeGroupId(bundle, article);
    let group = map.get(id);
    if (!group) {
      group = { id, name: id === 'xigai' ? '习概资料' : article.category || '其他资料', articles: [] };
      map.set(id, group);
    }
    group.articles.push(article);
  }
  return [...map.values()].sort((a, b) => (a.id === 'xigai' ? -1 : b.id === 'xigai' ? 1 : 0));
}

export function knowledgeSourceHref(source: KnowledgeSource, page?: number): string {
  const base = appBaseURL();
  const rel = `./knowledge-source/${encodeURIComponent(source.id)}.${source.type}${source.type === 'pdf' ? `#page=${page || 1}` : ''}`;
  return new URL(rel, base).href;
}
