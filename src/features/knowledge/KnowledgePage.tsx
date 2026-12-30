import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  buildKnowledgeGroups,
  knowledgeGroupId,
  knowledgeSourceHref,
  loadKnowledgeBundle,
  type KnowledgeArticle,
  type KnowledgeBundle,
} from '@/infra/knowledge';
import { loadMath, renderMathIn } from '@/infra/resources';
import { useAiStatus } from '@/infra/ai-config';
import { Button, Card, Chip, PageHeader } from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { showToast, toggleKnowledgeFavorite, updateStudyState, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';

function ArticleReader({
  bundle,
  article,
  onBack,
  onNavigate,
}: {
  bundle: KnowledgeBundle;
  article: KnowledgeArticle;
  onBack: () => void;
  onNavigate: (href: string) => void;
}) {
  const { state } = useAppState();
  const aiStatus = useAiStatus();
  const bodyRef = useRef<HTMLDivElement>(null);
  const isFav = (state.knowledgeFavorites ?? []).includes(article.id);
  const isRead = (state.knowledgeRead ?? []).includes(article.id);

  useEffect(() => {
    // Record reading history (compatible with legacy state.readingHistory)
    if (state.readingHistory?.[0]?.id !== article.id) {
      updateStudyState(prev => ({
        ...prev,
        readingHistory: [
          { id: article.id, at: Date.now() },
          ...(prev.readingHistory ?? []).filter((r: any) => r.id !== article.id),
        ].slice(0, 10),
      }));
    }
  }, [article.id]);

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    el.innerHTML = article.html || '';
    let cancelled = false;
    loadMath()
      .then(() => {
        if (!cancelled && el.isConnected) renderMathIn(el);
      })
      .catch(() => {
        /* KaTeX optional */
      });
    return () => {
      cancelled = true;
    };
  }, [article.id, article.html]);

  const toggleFav = () => {
    toggleKnowledgeFavorite(article.id);
  };

  const toggleRead = () => {
    updateStudyState(
      prev => {
        const current = prev.knowledgeRead ?? [];
        const next = current.includes(article.id)
          ? current.filter((id: string) => id !== article.id)
          : [...current, article.id];
        return { ...prev, knowledgeRead: next };
      },
      { immediate: true },
    );
    showToast(isRead ? '已标记未读' : '已标记已读');
  };

  return (
    <div class="space-y-5 md-enter">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outlined" size="sm" icon="arrowLeft" onClick={onBack}>
          返回资料列表
        </Button>
        <div class="flex flex-wrap items-center gap-2">
          {aiStatus.ready && (
            <Button
              variant="tonal"
              size="sm"
              icon="sparkle"
              onClick={() => onNavigate(`#/ai-practice?article=${encodeURIComponent(article.id)}`)}
            >
              按本节资料 AI 出题
            </Button>
          )}
          <Button variant={isFav ? 'tonal' : 'outlined'} size="sm" icon={isFav ? 'starFill' : 'star'} onClick={toggleFav}>
            {isFav ? '已收藏' : '收藏'}
          </Button>
          <Button variant={isRead ? 'tonal' : 'outlined'} size="sm" icon="check" onClick={toggleRead}>
            {isRead ? '已读' : '标记已读'}
          </Button>
        </div>
      </div>

      <Card padding="lg" class="space-y-4">
        <header class="border-b border-outline-variant/60 pb-4 space-y-2">
          <div class="flex flex-wrap items-center gap-2">
            <Chip tone="primary">{article.category || '资料'}</Chip>
            {article.minutes ? <Chip>约 {article.minutes} 分钟</Chip> : null}
          </div>
          <h1 class="text-[22px] sm:text-[26px] font-bold tracking-tight text-on-surface">{article.title}</h1>
          {(article.sources ?? []).length > 0 && (
            <div class="flex flex-wrap gap-2 pt-1">
              {article.sources.map(ref => {
                const source = bundle.sources?.[ref.id];
                if (!source) return null;
                return (
                  <a
                    key={`${ref.id}-${ref.page ?? 0}`}
                    href={knowledgeSourceHref(source, ref.page)}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="inline-flex items-center gap-1 rounded-full border border-outline-variant bg-surface-low px-3 py-1 text-[12px] font-medium text-primary hover:bg-surface-container"
                  >
                    {source.type === 'pdf' ? `原 PDF · 第 ${ref.page || 1} 页` : source.name}
                  </a>
                );
              })}
            </div>
          )}
        </header>

        <div ref={bodyRef} class="rich-content prose-knowledge text-[15px] leading-relaxed text-on-surface" />
      </Card>
    </div>
  );
}

export default function KnowledgePage({ path, query, navigate }: FeaturePageProps) {
  const { state } = useAppState();
  const [bundle, setBundle] = useState<KnowledgeBundle | null>(null);
  const [error, setError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [selectedGroup, setSelectedGroup] = useState(query.get('group') || '');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [onlyFav, setOnlyFav] = useState(false);

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups(prev => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  // Support deep link `#/knowledge/<articleId>`
  const articleIdFromHash = useMemo(() => {
    if (path.startsWith('/knowledge/')) return decodeURIComponent(path.slice('/knowledge/'.length));
    return '';
  }, [path]);

  useEffect(() => {
    let cancelled = false;
    loadKnowledgeBundle()
      .then(data => {
        if (!cancelled) setBundle(data);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message || '无法加载学习资料');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const groups = useMemo(() => (bundle ? buildKnowledgeGroups(bundle) : []), [bundle]);

  const activeArticle = useMemo(() => {
    if (!bundle || !articleIdFromHash) return null;
    return bundle.articles.find(a => a.id === articleIdFromHash) ?? null;
  }, [bundle, articleIdFromHash]);

  const filteredArticles = useMemo(() => {
    if (!bundle) return [];
    const q = keyword.trim().toLowerCase();
    const favSet = new Set<string>(state.knowledgeFavorites ?? []);
    return bundle.articles.filter(article => {
      if (selectedGroup && knowledgeGroupId(bundle, article) !== selectedGroup) return false;
      if (onlyFav && !favSet.has(article.id)) return false;
      if (q && !`${article.title} ${article.searchText || ''} ${article.category || ''}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [bundle, selectedGroup, onlyFav, keyword, state.knowledgeFavorites]);

  const groupedFilteredArticles = useMemo(() => {
    if (selectedGroup) return [];
    const visibleIds = new Set(filteredArticles.map(article => article.id));
    return groups
      .map(group => ({
        ...group,
        articles: group.articles.filter(article => visibleIds.has(article.id)),
      }))
      .filter(group => group.articles.length > 0);
  }, [groups, filteredArticles, selectedGroup]);

  if (error) {
    return (
      <div class="space-y-4">
        <PageHeader title="学习资料" />
        <Card>
          <p class="text-[14px] text-error">{error}</p>
        </Card>
      </div>
    );
  }

  if (!bundle) {
    return (
      <div class="space-y-4">
        <PageHeader title="学习资料" subtitle="正在按需加载知识库…" />
        <Card>
          <p class="py-10 text-center text-[14px] text-on-surface-variant">加载中…</p>
        </Card>
      </div>
    );
  }

  if (activeArticle) {
    return (
      <ArticleReader
        bundle={bundle}
        article={activeArticle}
        onBack={() => navigate(selectedGroup ? `#/knowledge?group=${encodeURIComponent(selectedGroup)}` : '#/knowledge')}
        onNavigate={navigate}
      />
    );
  }

  const readSet = new Set<string>(state.knowledgeRead ?? []);
  const favSet = new Set<string>(state.knowledgeFavorites ?? []);

  const renderArticleCard = (article: KnowledgeArticle) => {
    const TitleTag = selectedGroup ? 'h2' : 'h3';
    const isFav = favSet.has(article.id);
    const href = `#/knowledge/${encodeURIComponent(article.id)}`;
    return (
      <article
        key={article.id}
        class="flex flex-col justify-between gap-3 rounded-2xl border border-outline-variant/60 bg-surface-lowest p-4 hover:bg-surface-container/60 transition-colors"
      >
        <div class="space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5">
              <Chip>{article.category || '资料'}</Chip>
              {readSet.has(article.id) && <Chip tone="success">已读</Chip>}
            </div>
            <Button
              variant={isFav ? 'tonal' : 'outlined'}
              size="sm"
              icon={isFav ? 'starFill' : 'star'}
              aria-pressed={isFav}
              aria-label={isFav ? `取消收藏 ${article.title}` : `收藏 ${article.title}`}
              onClick={() => toggleKnowledgeFavorite(article.id)}
              class="shrink-0"
            >
              {isFav ? '已收藏' : '收藏'}
            </Button>
          </div>
          <a href={href} class="block hover:text-primary transition-colors">
            <TitleTag class="text-[15px] font-semibold text-on-surface leading-snug">{article.title}</TitleTag>
          </a>
        </div>
        <a
          href={href}
          class="flex items-center justify-between text-[12px] text-on-surface-variant hover:text-primary transition-colors"
        >
          <span>{article.minutes ? `约 ${article.minutes} 分钟` : '阅读资料'}</span>
          <Icon name="arrowRight" size={15} />
        </a>
      </article>
    );
  };

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="学习资料"
        subtitle={`共 ${groups.length} 类 · ${bundle.articles.length} 份笔记与指南（按需加载）`}
      />

      <Card tone="low" class="space-y-3">
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedGroup('')}
            class={`md-press rounded-full px-3.5 py-1.5 text-[13px] font-medium cursor-pointer ${
              !selectedGroup
                ? 'bg-secondary-container text-on-secondary-container'
                : 'bg-surface-lowest border border-outline-variant/60 text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            全部 ({bundle.articles.length})
          </button>
          {groups.map(group => (
            <button
              key={group.id}
              type="button"
              onClick={() => setSelectedGroup(group.id)}
              class={`md-press rounded-full px-3.5 py-1.5 text-[13px] font-medium cursor-pointer ${
                selectedGroup === group.id
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'bg-surface-lowest border border-outline-variant/60 text-on-surface-variant hover:bg-surface-container'
              }`}
            >
              {group.name} ({group.articles.length})
            </button>
          ))}
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={keyword}
            onInput={e => setKeyword((e.target as HTMLInputElement).value)}
            placeholder="搜索资料标题或关键词…"
            class="h-9 flex-1 min-w-[200px] rounded-full border border-outline-variant bg-surface-lowest px-4 text-[13px] text-on-surface outline-none focus:border-primary"
          />
          <Button
            variant={onlyFav ? 'tonal' : 'outlined'}
            size="sm"
            icon={onlyFav ? 'starFill' : 'star'}
            onClick={() => setOnlyFav(v => !v)}
          >
            仅看收藏
          </Button>
        </div>
      </Card>

      {filteredArticles.length === 0 ? (
        <Card>
          <p class="py-8 text-center text-[14px] text-on-surface-variant">未找到匹配的学习资料。</p>
        </Card>
      ) : selectedGroup ? (
        <div class="grid gap-3 sm:grid-cols-2">
          {filteredArticles.map(renderArticleCard)}
        </div>
      ) : (
        <div class="space-y-6">
          {groupedFilteredArticles.map(group => {
            const isCollapsed = Boolean(collapsedGroups[group.id]);
            return (
              <section key={group.id} class="space-y-3">
                <div class="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleGroup(group.id)}
                    class="md-press flex items-center gap-2 min-w-0 rounded-full py-1 pr-2 text-left cursor-pointer hover:bg-surface-container transition-colors"
                  >
                    <svg
                      width={18}
                      height={18}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width={1.9}
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden={true}
                      class={`shrink-0 text-on-surface-variant transition-transform duration-200 motion-reduce:transition-none ${
                        isCollapsed ? '-rotate-90' : 'rotate-0'
                      }`}
                    >
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                    <h2 class="text-[16px] font-semibold tracking-tight text-on-surface truncate">
                      {group.name}
                    </h2>
                    <span class="shrink-0 rounded-full bg-surface-container px-2 py-0.5 text-[12px] font-medium text-on-surface-variant">
                      {group.articles.length}
                    </span>
                  </button>
                  <Button variant="text" size="sm" onClick={() => setSelectedGroup(group.id)}>
                    仅看此类
                  </Button>
                </div>
                {!isCollapsed && (
                  <div class="grid gap-3 sm:grid-cols-2">
                    {group.articles.map(renderArticleCard)}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
