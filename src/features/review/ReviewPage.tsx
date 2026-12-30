import { Suspense, lazy } from 'preact/compat';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getBankIndex } from '@/domain/bank';
import { hydrateQuestionMedia, loadQuestionContent, loadedQuestion, prepareRichHtml } from '@/infra/question-content';
import { loadInk } from '@/infra/ink-store';
import { loadMath, renderMathIn } from '@/infra/resources';
import { useAiStatus } from '@/infra/ai-config';
import { Button, Card, Chip, Dialog, Disclosure, IconButton, PageHeader, SegmentedButton } from '@/design-system/components';
import { showToast, toggleQuestionFavorite, updateStudyState, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';
import type { AiTriggerRequest } from '@/shared/AiAssistantPanel';

const AiAssistantPanel = lazy(() => import('@/shared/AiAssistantPanel'));

type FilterMode = 'open' | 'resolved' | 'all';

function CompactStemPreview({ html }: { html: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = prepareRichHtml(html);
    let cancelled = false;
    void (async () => {
      await hydrateQuestionMedia(el);
      if (cancelled) return;
      try {
        await loadMath();
        if (!cancelled && el.isConnected) renderMathIn(el);
      } catch {
        /* optional KaTeX */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [html]);
  return <div ref={ref} class="rich-content text-[14px] leading-relaxed text-on-surface overflow-x-auto" />;
}

export default function ReviewPage({ navigate }: FeaturePageProps) {
  const { bank, state } = useAppState();
  const [filter, setFilter] = useState<FilterMode>('open');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const aiStatus = useAiStatus();
  const showAi = aiStatus.ready;
  const [aiModalRow, setAiModalRow] = useState<{
    id: string;
    subjectName: string;
    chapterName: string;
    wrongCount: number;
  } | null>(null);
  const [aiQuestion, setAiQuestion] = useState<any>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiLoadError, setAiLoadError] = useState('');
  const [aiHasInk, setAiHasInk] = useState(false);
  const [aiTrigger, setAiTrigger] = useState<AiTriggerRequest | null>(null);
  const aiSeqRef = useRef(0);

  useEffect(() => {
    if (!aiModalRow || !showAi) {
      setAiQuestion(null);
      setAiLoadError('');
      setAiLoading(false);
      return;
    }
    let alive = true;
    setAiLoadError('');
    setAiHasInk(false);
    void loadInk(aiModalRow.id).then(doc => {
      if (alive) setAiHasInk(Boolean(doc?.strokes?.length));
    });

    const activate = (loadedQ: any) => {
      if (!alive) return;
      setAiQuestion(loadedQ);
      aiSeqRef.current += 1;
      setAiTrigger({ mode: 'explain', seq: aiSeqRef.current });
    };

    const cached = loadedQuestion(bank, aiModalRow.id);
    if (cached) {
      activate(cached);
      return () => {
        alive = false;
      };
    }

    setAiLoading(true);
    setAiQuestion(null);
    loadQuestionContent(bank, [aiModalRow.id])
      .then(() => {
        const q = loadedQuestion(bank, aiModalRow.id);
        if (!q) {
          if (alive) setAiLoadError('题目正文未能加载，请重试。');
          return;
        }
        activate(q);
      })
      .catch((err: any) => {
        if (alive) setAiLoadError(err?.message || '题目正文加载失败');
      })
      .finally(() => {
        if (alive) setAiLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [aiModalRow, bank, showAi]);

  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);
  const favSet = useMemo(() => new Set<string>(state.favorites ?? []), [state.favorites]);

  const rows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const list: Array<{ id: string; question: any; meta: any; subjectName: string; chapterName: string }> = [];
    for (const [id, meta] of Object.entries<any>(state.mistakes ?? {})) {
      if (!meta) continue;
      if (filter === 'open' && meta.resolved) continue;
      if (filter === 'resolved' && !meta.resolved) continue;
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
        meta,
        subjectName: subject?.name || question.subjectId,
        chapterName: chapter?.name || '',
      });
    }
    return list.sort((a, b) => (b.meta.lastAt ?? 0) - (a.meta.lastAt ?? 0));
  }, [bankIndex, state.mistakes, filter, subjectFilter, keyword]);

  const openCount = useMemo(
    () => Object.values(state.mistakes ?? {}).filter((m: any) => m && !m.resolved).length,
    [state.mistakes],
  );
  const resolvedCount = useMemo(
    () => Object.values(state.mistakes ?? {}).filter((m: any) => m?.resolved).length,
    [state.mistakes],
  );

  const toggleResolved = (id: string, resolved: boolean) => {
    updateStudyState(
      prev => {
        const nextMistakes = { ...(prev.mistakes ?? {}) };
        if (nextMistakes[id]) {
          nextMistakes[id] = { ...nextMistakes[id], resolved, resolvedAt: resolved ? Date.now() : undefined };
        }
        return { ...prev, mistakes: nextMistakes };
      },
      { immediate: true },
    );
    showToast(resolved ? '已标记为掌握' : '已重新加入待复习');
  };

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="错题回顾"
        actions={
          rows.length > 0 && (
            <Button
              variant="filled"
              icon="play"
              onClick={() => {
                const ids = rows.slice(0, 20).map(r => r.id).join(',');
                navigate(`#/practice?ids=${encodeURIComponent(ids)}`);
              }}
            >
              练习当前列表（{Math.min(rows.length, 20)}）
            </Button>
          )
        }
      />

      <Card tone="low" class="flex flex-wrap items-center justify-between gap-3">
        <SegmentedButton<FilterMode>
          ariaLabel="错题状态筛选"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'open', label: `待复习 (${openCount})` },
            { value: 'resolved', label: `已掌握 (${resolvedCount})` },
            { value: 'all', label: '全部' },
          ]}
        />
        <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <select
            aria-label="筛选科目"
            value={subjectFilter}
            onChange={e => setSubjectFilter((e.target as HTMLSelectElement).value)}
            class="h-9 min-w-0 flex-1 sm:flex-none rounded-full border border-outline-variant bg-surface-lowest px-3.5 text-[13px] text-on-surface outline-none focus:border-primary"
          >
            <option value="">全部科目</option>
            {(bank.subjects ?? []).map((s: any) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            type="search"
            value={keyword}
            onInput={e => setKeyword((e.target as HTMLInputElement).value)}
            placeholder="搜索章节或题号…"
            class="h-9 min-w-0 flex-1 basis-36 sm:flex-none sm:w-44 rounded-full border border-outline-variant bg-surface-lowest px-3.5 text-[13px] text-on-surface outline-none focus:border-primary"
          />
        </div>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <div class="py-10 text-center space-y-3">
            <p class="text-[15px] font-medium text-on-surface">
              {filter === 'open' ? '目前没有待复习的错题' : '没有符合条件的错题记录'}
            </p>
            <p class="text-[13px] text-on-surface-variant">答错的题目会自动记录到这里，随时可重做并手动标记掌握。</p>
            <div class="pt-1">
              <Button variant="tonal" onClick={() => navigate('#/practice')}>
                去刷题
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <div class="space-y-3">
          {rows.slice(0, 60).map(row => (
            <Card
              key={row.id}
              data-question-id={row.id}
              padding="sm"
              class="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
            >
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex min-w-0 items-center gap-2">
                  <Chip tone={row.meta.resolved ? 'success' : 'error'}>
                    {row.meta.resolved ? '已掌握' : `错 ${row.meta.wrongCount ?? 1} 次`}
                  </Chip>
                  <span class="min-w-0 truncate text-[14px] font-medium text-on-surface">
                    {row.subjectName}
                    {row.chapterName ? ` · ${row.chapterName}` : ''}
                  </span>
                </div>
                <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-on-surface-variant">
                  {row.question.sourceLabel && <span class="break-words">{row.question.sourceLabel}</span>}
                  {row.meta.lastAt && (
                    <span class="whitespace-nowrap">最近：{new Date(row.meta.lastAt).toLocaleDateString('zh-CN')}</span>
                  )}
                </div>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/40 pt-2.5 md:shrink-0 md:justify-end md:gap-1.5 md:border-t-0 md:pt-0">
                {showAi && (
                  <div class="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="outlined"
                      size="sm"
                      icon="sparkle"
                      onClick={() =>
                        setAiModalRow({
                          id: row.id,
                          subjectName: row.subjectName,
                          chapterName: row.chapterName,
                          wrongCount: row.meta.wrongCount ?? 1,
                        })
                      }
                    >
                      AI 解析
                    </Button>
                    <Button
                      variant="outlined"
                      size="sm"
                      icon="sparkle"
                      onClick={() => navigate(`#/ai-practice?from=${encodeURIComponent(row.id)}`)}
                    >
                      举一反三
                    </Button>
                  </div>
                )}
                <div class="ml-auto flex shrink-0 items-center gap-1.5 md:ml-0">
                  <IconButton
                    icon={favSet.has(row.id) ? 'bookmarkFill' : 'bookmark'}
                    label={favSet.has(row.id) ? '取消收藏' : '收藏'}
                    active={favSet.has(row.id)}
                    pressed={favSet.has(row.id)}
                    size={18}
                    class="!h-9 !w-9"
                    onClick={() => toggleQuestionFavorite(row.id)}
                  />
                  <IconButton
                    icon="playArrow"
                    label="重做此题"
                    variant="tonal"
                    size={18}
                    class="!h-9 !w-9"
                    onClick={() => navigate(`#/practice?ids=${encodeURIComponent(row.id)}`)}
                  />
                  <IconButton
                    icon={row.meta.resolved ? 'refresh' : 'taskAlt'}
                    label={row.meta.resolved ? '重新复习' : '标记掌握'}
                    variant="outlined"
                    size={18}
                    class="!h-9 !w-9"
                    onClick={() => toggleResolved(row.id, !row.meta.resolved)}
                  />
                </div>
              </div>
            </Card>
          ))}
          {rows.length > 60 && (
            <p class="text-center text-[12px] text-on-surface-variant">已显示最近 60 条，共 {rows.length} 条记录。</p>
          )}
        </div>
      )}

      {showAi && (
        <Dialog
          open={Boolean(aiModalRow)}
          title={
            aiModalRow
              ? `AI 错题解析 · ${aiModalRow.subjectName}${aiModalRow.chapterName ? ` / ${aiModalRow.chapterName}` : ''}`
              : 'AI 错题解析'
          }
          onClose={() => setAiModalRow(null)}
          class="!max-w-[min(780px,calc(100vw-24px))]"
        >
          {aiModalRow && (
            <div class="space-y-4">
              {aiLoading ? (
                <p class="py-8 text-center text-[13px] text-on-surface-variant">正在按需加载题目正文与插图…</p>
              ) : aiLoadError ? (
                <div class="space-y-2 rounded-2xl border border-error/50 bg-error-container/40 p-4 text-[13px] text-on-error-container">
                  <div>{aiLoadError}</div>
                  <Button
                    variant="outlined"
                    size="sm"
                    onClick={() => {
                      const id = aiModalRow.id;
                      setAiModalRow(null);
                      navigate(`#/practice?ids=${encodeURIComponent(id)}`);
                    }}
                  >
                    改为在刷题页打开
                  </Button>
                </div>
              ) : aiQuestion ? (
                <>
                  <Disclosure
                    defaultOpen
                    class="rounded-2xl border border-outline-variant/60 bg-surface-lowest px-4 py-3"
                    summaryClass="text-[12px] font-semibold text-on-surface-variant"
                    bodyClass="pt-2 space-y-2"
                    summary={`题干预览（${aiQuestion.id}）`}
                  >
                    <CompactStemPreview html={aiQuestion.stem} />
                  </Disclosure>

                  <Suspense
                    fallback={
                      <div class="rounded-2xl border border-outline-variant/60 bg-surface-low p-4 text-[13px] text-on-surface-variant">
                        正在加载 AI 助教面板…
                      </div>
                    }
                  >
                    <AiAssistantPanel
                      question={aiQuestion}
                      subjectName={aiModalRow.subjectName}
                      chapterName={aiModalRow.chapterName}
                      trigger={aiTrigger}
                      wrongCount={aiModalRow.wrongCount}
                      hasHandwriting={aiHasInk}
                      onNavigateSettings={() => {
                        setAiModalRow(null);
                        navigate('#/ai-settings');
                      }}
                    />
                  </Suspense>
                </>
              ) : null}
            </div>
          )}
        </Dialog>
      )}
    </div>
  );
}
