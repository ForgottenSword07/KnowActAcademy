import { useEffect, useMemo, useState } from 'preact/hooks';
import { getBankIndex } from '@/domain/bank';
import { QUESTION_TYPE_LABELS } from '@/domain/practice';
import {
  knowledgeGroupId,
  loadKnowledgeBundle,
  type KnowledgeArticle,
  type KnowledgeBundle,
} from '@/infra/knowledge';
import {
  Button,
  Card,
  Chip,
  PageHeader,
  SegmentedButton,
  questionTypeChipTone,
} from '@/design-system/components';
import { toggleKnowledgeFavorite, toggleQuestionFavorite, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';

type FavoritesTab = 'all' | 'questions' | 'materials';

function parseTab(raw: string | null): FavoritesTab {
  if (raw === 'questions' || raw === 'materials' || raw === 'all') return raw;
  return 'all';
}

export default function FavoritesPage({ query, navigate }: FeaturePageProps) {
  const { bank, state } = useAppState();
  const [tab, setTab] = useState<FavoritesTab>(() => parseTab(query.get('tab')));
  const [subjectFilter, setSubjectFilter] = useState('');
  const [materialGroupFilter, setMaterialGroupFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const [knowledgeBundle, setKnowledgeBundle] = useState<KnowledgeBundle | null>(null);
  const [knowledgeLoading, setKnowledgeLoading] = useState(false);
  const [knowledgeError, setKnowledgeError] = useState('');
  const [reloadSeq, setReloadSeq] = useState(0);

  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);

  const questionFavCount = state.favorites?.length ?? 0;
  const materialFavCount = state.knowledgeFavorites?.length ?? 0;

  useEffect(() => {
    const requested = query.get('tab');
    if (requested === 'all' || requested === 'questions' || requested === 'materials') {
      setTab(requested);
    }
  }, [query]);

  useEffect(() => {
    if (materialFavCount === 0 || knowledgeBundle) return;
    let cancelled = false;
    setKnowledgeLoading(true);
    setKnowledgeError('');
    loadKnowledgeBundle()
      .then(bundle => {
        if (!cancelled) setKnowledgeBundle(bundle);
      })
      .catch((err: any) => {
        if (!cancelled) setKnowledgeError(err?.message || '无法加载学习资料索引');
      })
      .finally(() => {
        if (!cancelled) setKnowledgeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [materialFavCount, knowledgeBundle, reloadSeq]);

  const questionRows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const list: Array<{ id: string; question: any; subjectName: string; chapterName: string }> = [];
    for (const id of state.favorites ?? []) {
      const question = bankIndex.questions.get(id);
      if (!question) continue;
      if (subjectFilter && question.subjectId !== subjectFilter) continue;
      const subject = bankIndex.subjects.get(question.subjectId);
      const chapter = bankIndex.chapters.get(question.subjectId)?.get(question.chapterId);
      if (q) {
        const hay = `${id} ${question.sourceLabel || ''} ${chapter?.name || ''} ${subject?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      list.push({
        id,
        question,
        subjectName: subject?.name || question.subjectId,
        chapterName: chapter?.name || '',
      });
    }
    return list;
  }, [bankIndex, state.favorites, subjectFilter, keyword]);

  const { allMaterialRows, materialGroupOptions } = useMemo(() => {
    const articleMap = new Map<string, KnowledgeArticle>();
    for (const article of knowledgeBundle?.articles ?? []) {
      articleMap.set(article.id, article);
    }
    const groupMap = new Map<string, string>();
    const list: Array<{
      id: string;
      article: KnowledgeArticle;
      groupId: string;
      groupName: string;
    }> = [];
    for (const id of state.knowledgeFavorites ?? []) {
      const article = articleMap.get(id);
      if (!article || !knowledgeBundle) continue;
      const groupId = knowledgeGroupId(knowledgeBundle, article);
      const groupName = groupId === 'xigai' ? '习概资料' : article.category || '其他资料';
      if (!groupMap.has(groupId)) groupMap.set(groupId, groupName);
      list.push({ id, article, groupId, groupName });
    }
    return {
      allMaterialRows: list,
      materialGroupOptions: [...groupMap.entries()].map(([id, name]) => ({ id, name })),
    };
  }, [knowledgeBundle, state.knowledgeFavorites]);

  const materialRows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return allMaterialRows.filter(row => {
      if (tab === 'materials' && materialGroupFilter && row.groupId !== materialGroupFilter) return false;
      if (q) {
        const hay = `${row.article.title} ${row.article.category || ''} ${row.groupName} ${row.article.searchText || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allMaterialRows, tab, materialGroupFilter, keyword]);

  const readSet = useMemo(() => new Set<string>(state.knowledgeRead ?? []), [state.knowledgeRead]);

  const searchPlaceholder =
    tab === 'questions'
      ? '搜索章节或题号…'
      : tab === 'materials'
        ? '搜索资料标题或关键词…'
        : '搜索题目或资料…';

  const summaryText =
    tab === 'questions'
      ? `当前筛选 ${questionRows.length} 题`
      : tab === 'materials'
        ? `当前筛选 ${materialRows.length} 份资料`
        : `当前筛选 ${questionRows.length} 题 · ${materialRows.length} 份资料`;

  const renderQuestionCard = (row: (typeof questionRows)[number]) => (
    <Card key={row.id} padding="sm" class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0 flex-1 space-y-1">
        <div class="flex flex-wrap items-center gap-2">
          <Chip tone={questionTypeChipTone(row.question.type)}>
            {QUESTION_TYPE_LABELS[row.question.type] || '单选题'}
          </Chip>
          <span class="text-[14px] font-medium text-on-surface truncate">
            {row.subjectName}
            {row.chapterName ? ` · ${row.chapterName}` : ''}
          </span>
        </div>
        <div class="flex flex-wrap items-center gap-3 text-[12px] text-on-surface-variant">
          <span class="font-mono">{row.id}</span>
          {row.question.sourceLabel && <span>{row.question.sourceLabel}</span>}
        </div>
      </div>
      <div class="flex items-center gap-2">
        <Button
          variant="tonal"
          size="sm"
          onClick={() => navigate(`#/practice?ids=${encodeURIComponent(row.id)}`)}
        >
          打开练习
        </Button>
        <Button
          variant="outlined"
          size="sm"
          icon="bookmarkFill"
          aria-pressed={true}
          onClick={() => toggleQuestionFavorite(row.id)}
        >
          取消收藏
        </Button>
      </div>
    </Card>
  );

  const renderMaterialCard = (row: (typeof materialRows)[number]) => (
    <Card key={row.id} padding="sm" class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0 flex-1 space-y-1">
        <div class="flex flex-wrap items-center gap-2">
          <Chip tone="primary">{row.groupName}</Chip>
          {readSet.has(row.id) && <Chip tone="success">已读</Chip>}
          <span class="text-[14px] font-medium text-on-surface truncate">{row.article.title}</span>
        </div>
        <div class="flex flex-wrap items-center gap-3 text-[12px] text-on-surface-variant">
          {row.article.minutes ? <span>约 {row.article.minutes} 分钟</span> : <span>学习资料</span>}
        </div>
      </div>
      <div class="flex items-center gap-2">
        <Button
          variant="tonal"
          size="sm"
          onClick={() => navigate(`#/knowledge/${encodeURIComponent(row.id)}`)}
        >
          阅读资料
        </Button>
        <Button
          variant="outlined"
          size="sm"
          icon="starFill"
          aria-pressed={true}
          onClick={() => toggleKnowledgeFavorite(row.id)}
        >
          取消收藏
        </Button>
      </div>
    </Card>
  );

  const renderMaterialStatus = () => {
    if (knowledgeLoading) {
      return (
        <Card>
          <p class="py-6 text-center text-[13px] text-on-surface-variant">正在加载已收藏的学习资料…</p>
        </Card>
      );
    }
    if (knowledgeError) {
      return (
        <Card>
          <div class="py-6 text-center space-y-3">
            <p class="text-[13px] text-error">{knowledgeError}</p>
            <Button
              variant="outlined"
              size="sm"
              onClick={() => setReloadSeq(n => n + 1)}
            >
              重试
            </Button>
          </div>
        </Card>
      );
    }
    return null;
  };

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="我的收藏"
        subtitle={`共收藏 ${questionFavCount} 道题目 · ${materialFavCount} 份资料`}
        actions={
          tab !== 'materials' && questionRows.length > 0 && (
            <Button
              variant="filled"
              icon="play"
              onClick={() => {
                const ids = questionRows.slice(0, 20).map(r => r.id).join(',');
                navigate(`#/practice?ids=${encodeURIComponent(ids)}`);
              }}
            >
              练习收藏（{Math.min(questionRows.length, 20)}）
            </Button>
          )
        }
      />

      <Card tone="low" class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <SegmentedButton<FavoritesTab>
            ariaLabel="收藏类型筛选"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'all', label: `全部 (${questionFavCount + materialFavCount})` },
              { value: 'questions', label: `题目 (${questionFavCount})` },
              { value: 'materials', label: `资料 (${materialFavCount})` },
            ]}
          />
          <span class="text-[13px] text-on-surface-variant">{summaryText}</span>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          {tab !== 'materials' && (
            <select
              aria-label="筛选科目"
              value={subjectFilter}
              onChange={e => setSubjectFilter((e.target as HTMLSelectElement).value)}
              class="h-9 rounded-full border border-outline-variant bg-surface-lowest px-3.5 text-[13px] text-on-surface outline-none focus:border-primary"
            >
              <option value="">全部科目</option>
              {(bank.subjects ?? []).map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          {tab === 'materials' && materialGroupOptions.length > 1 && (
            <select
              aria-label="筛选资料分类"
              value={materialGroupFilter}
              onChange={e => setMaterialGroupFilter((e.target as HTMLSelectElement).value)}
              class="h-9 rounded-full border border-outline-variant bg-surface-lowest px-3.5 text-[13px] text-on-surface outline-none focus:border-primary"
            >
              <option value="">全部分类</option>
              {materialGroupOptions.map(opt => (
                <option key={opt.id} value={opt.id}>
                  {opt.name}
                </option>
              ))}
            </select>
          )}
          <input
            type="search"
            value={keyword}
            onInput={e => setKeyword((e.target as HTMLInputElement).value)}
            placeholder={searchPlaceholder}
            class="h-9 flex-1 min-w-[200px] rounded-full border border-outline-variant bg-surface-lowest px-3.5 text-[13px] text-on-surface outline-none focus:border-primary"
          />
        </div>
      </Card>

      {tab === 'questions' && (
        questionRows.length === 0 ? (
          <Card>
            <div class="py-10 text-center space-y-3">
              <p class="text-[15px] font-medium text-on-surface">暂无收藏题目</p>
              <p class="text-[13px] text-on-surface-variant">在题目列表或刷题时点击「收藏」即可保存到这里。</p>
              <div class="pt-1">
                <Button variant="tonal" onClick={() => navigate('#/practice')}>
                  去刷题
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <div class="space-y-3">{questionRows.map(renderQuestionCard)}</div>
        )
      )}

      {tab === 'materials' && (
        knowledgeLoading || knowledgeError ? (
          renderMaterialStatus()
        ) : materialRows.length === 0 ? (
          <Card>
            <div class="py-10 text-center space-y-3">
              <p class="text-[15px] font-medium text-on-surface">暂无收藏资料</p>
              <p class="text-[13px] text-on-surface-variant">在学习资料列表或阅读页点击「收藏」即可保存到这里。</p>
              <div class="pt-1">
                <Button variant="tonal" onClick={() => navigate('#/knowledge')}>
                  去看资料
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <div class="space-y-3">{materialRows.map(renderMaterialCard)}</div>
        )
      )}

      {tab === 'all' && (
        questionRows.length === 0 && materialRows.length === 0 && !knowledgeLoading && !knowledgeError ? (
          <Card>
            <div class="py-10 text-center space-y-3">
              <p class="text-[15px] font-medium text-on-surface">暂无收藏内容</p>
              <p class="text-[13px] text-on-surface-variant">在题目列表、刷题页或学习资料页点击「收藏」即可保存到这里。</p>
              <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Button variant="tonal" onClick={() => navigate('#/practice')}>
                  去刷题
                </Button>
                <Button variant="outlined" onClick={() => navigate('#/knowledge')}>
                  看学习资料
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <div class="space-y-6">
            {questionRows.length > 0 && (
              <section class="space-y-3">
                <h2 class="text-[15px] font-semibold text-on-surface">收藏的题目 ({questionRows.length})</h2>
                <div class="space-y-3">{questionRows.map(renderQuestionCard)}</div>
              </section>
            )}
            {(materialRows.length > 0 || knowledgeLoading || knowledgeError) && (
              <section class="space-y-3">
                <h2 class="text-[15px] font-semibold text-on-surface">收藏的学习资料 ({materialRows.length})</h2>
                {knowledgeLoading || knowledgeError ? (
                  renderMaterialStatus()
                ) : (
                  <div class="space-y-3">{materialRows.map(renderMaterialCard)}</div>
                )}
              </section>
            )}
          </div>
        )
      )}
    </div>
  );
}
