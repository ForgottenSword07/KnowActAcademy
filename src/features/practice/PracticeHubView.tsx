import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  chaptersForTextbook,
  getAttemptIndex,
  getBankIndex,
  hasMultipleTextbooks,
  highlightedText,
  isScorable,
  questionCounts,
  questionExcerpt,
  resolveSubjectTextbooks,
  subjectSymbol,
  topLevelChapters,
} from '@/domain/bank';
import { getSchoolLabel } from '@/domain/schools';
import {
  PRACTICE_BATCH_PRESETS,
  PRACTICE_PAGE_SIZE,
  QUESTION_TYPE_LABELS,
  buildPracticeHubHash,
  buildPracticePath,
  buildPracticeSession,
  chapterSelectionState,
  resolvePracticePool,
  toggleChapterSelection,
  type ParsedPracticeQuery,
  type PracticeOrder,
  type PracticeSession,
  type PracticeStatusFilter,
  type PracticeView,
} from '@/domain/practice';
import { loadQuestionContent, loadedQuestion } from '@/infra/question-content';
import { loadMath, renderMathIn } from '@/infra/resources';
import { useAiStatus } from '@/infra/ai-config';
import {
  Button,
  Card,
  Chip,
  ChoiceOptionList,
  Collapse,
  Dialog,
  Disclosure,
  IconButton,
  LinearProgress,
  PageHeader,
  SegmentedButton,
  Tooltip,
  questionTypeChipTone,
} from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { setActiveSubject, showToast, toggleQuestionFavorite, updateStudyState } from '@/state/store';
import { PracticeBreadcrumb } from './PracticeBreadcrumb';
import { RichHtml } from './RichHtml';

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: '简单',
  medium: '中等',
  hard: '较难',
};

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

function readResponsiveColumnCount(): 1 | 2 | 3 {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 3;
  if (window.matchMedia('(min-width: 1024px)').matches) return 3;
  if (window.matchMedia('(min-width: 640px)').matches) return 2;
  return 1;
}

function useResponsiveColumns(): 1 | 2 | 3 {
  const [cols, setCols] = useState<1 | 2 | 3>(readResponsiveColumnCount);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mqLg = window.matchMedia('(min-width: 1024px)');
    const mqSm = window.matchMedia('(min-width: 640px)');
    const update = () => {
      setCols(mqLg.matches ? 3 : mqSm.matches ? 2 : 1);
    };
    update();
    mqLg.addEventListener('change', update);
    mqSm.addEventListener('change', update);
    return () => {
      mqLg.removeEventListener('change', update);
      mqSm.removeEventListener('change', update);
    };
  }, []);

  return cols;
}

interface PracticeHubViewProps {
  bank: any;
  state: any;
  parsedQuery: ParsedPracticeQuery;
  excludedIds: string[];
  resumableSession: PracticeSession | null;
  navigate: (href: string) => void;
  onToggleExclude: (questionId: string) => void;
  onClearExcluded: () => void;
  onStartSession: (session: PracticeSession) => void;
}

export default function PracticeHubView({
  bank,
  state,
  parsedQuery,
  excludedIds,
  resumableSession,
  navigate,
  onToggleExclude,
  onClearExcluded,
  onStartSession,
}: PracticeHubViewProps) {
  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);
  const attemptIndex = useMemo(() => getAttemptIndex(state, bank), [state, bank]);
  const favSet = useMemo(() => new Set<string>(state.favorites ?? []), [state.favorites]);
  const aiStatus = useAiStatus();

  const subject = useMemo(
    () => bank.subjects?.find((s: any) => s.id === parsedQuery.subjectId) ?? bank.subjects?.[0],
    [bank.subjects, parsedQuery.subjectId],
  );
  const textbooks = useMemo(() => resolveSubjectTextbooks(subject), [subject]);
  const multiTextbook = hasMultipleTextbooks(subject);
  const activeTextbookId = parsedQuery.textbookId;
  const focusedChapter = useMemo(
    () =>
      parsedQuery.focusedChapterId
        ? (subject?.chapters ?? []).find((c: any) => c.id === parsedQuery.focusedChapterId) ?? null
        : null,
    [subject?.chapters, parsedQuery.focusedChapterId],
  );
  const allChapters = useMemo<any[]>(
    () => chaptersForTextbook(subject, activeTextbookId),
    [subject, activeTextbookId],
  );
  const topChapters = useMemo(
    () => topLevelChapters(subject, activeTextbookId),
    [subject, activeTextbookId],
  );
  const chapterCols = useResponsiveColumns();
  const topChapterColumns = useMemo(() => {
    const cols: Array<Array<{ ch: any; idx: number }>> = Array.from(
      { length: chapterCols },
      () => [],
    );
    topChapters.forEach((ch: any, idx: number) => {
      cols[idx % chapterCols].push({ ch, idx });
    });
    return cols;
  }, [topChapters, chapterCols]);

  const [expandedChapters, setExpandedChapters] = useState<string[]>([]);
  const [customOpen, setCustomOpen] = useState<boolean>(
    () => parsedQuery.count > 0 && !(PRACTICE_BATCH_PRESETS as readonly number[]).includes(parsedQuery.count),
  );
  const [customInput, setCustomInput] = useState<string>(() =>
    parsedQuery.count > 0 && !(PRACTICE_BATCH_PRESETS as readonly number[]).includes(parsedQuery.count)
      ? String(parsedQuery.count)
      : '15',
  );
  const hasAdvancedFilter = Boolean(parsedQuery.type || parsedQuery.status || parsedQuery.search);
  const [filtersOpen, setFiltersOpen] = useState<boolean>(hasAdvancedFilter);
  const [searchDraft, setSearchDraft] = useState<string>(parsedQuery.search);

  // Preview dialog state
  const [previewMeta, setPreviewMeta] = useState<any>(null);
  const [previewQuestion, setPreviewQuestion] = useState<any>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const listRef = useRef<HTMLDivElement>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const topChapterIds = useMemo(() => topChapters.map((c: any) => c.id), [topChapters]);
  const allSelected =
    topChapterIds.length > 0 &&
    topChapterIds.every((id: string) => chapterSelectionState(allChapters, parsedQuery.chapterIds, id) === 'checked');
  const noneSelected = parsedQuery.chapterIds.length === 0;
  const isIndeterminate = !allSelected && !noneSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = isIndeterminate;
    }
  }, [isIndeterminate]);

  useEffect(() => {
    setSearchDraft(parsedQuery.search);
  }, [parsedQuery.search]);

  useEffect(() => {
    if (hasAdvancedFilter) setFiltersOpen(true);
  }, [hasAdvancedFilter]);

  useEffect(() => {
    const isPreset = (PRACTICE_BATCH_PRESETS as readonly number[]).includes(parsedQuery.count);
    if (!isPreset && parsedQuery.count > 0) {
      setCustomOpen(true);
      setCustomInput(String(parsedQuery.count));
    } else {
      setCustomOpen(false);
    }
  }, [parsedQuery.count]);

  const scopePool = useMemo(
    () =>
      resolvePracticePool(
        bank,
        state,
        {
          subjectId: subject?.id || '',
          chapterIds: parsedQuery.chapterIds,
          type: parsedQuery.type,
          status: parsedQuery.status,
          search: parsedQuery.search,
        },
        { applyExclusions: false },
      ),
    [bank, state, subject?.id, parsedQuery.chapterIds, parsedQuery.type, parsedQuery.status, parsedQuery.search],
  );

  const excludedSet = useMemo(() => new Set(excludedIds), [excludedIds]);
  const pool = useMemo(
    () => (excludedSet.size ? scopePool.filter((q: any) => !excludedSet.has(q.id)) : scopePool),
    [scopePool, excludedSet],
  );
  const excludedInScopeCount = scopePool.length - pool.length;

  const poolCounts = useMemo(() => questionCounts(pool), [pool]);

  const availableTypes = useMemo(() => {
    const set = new Set<string>();
    for (const q of bankIndex.subjectQuestions?.get(subject?.id) ?? []) {
      if (q.type) set.add(q.type);
    }
    if (parsedQuery.type) set.add(parsedQuery.type);
    return ['single', 'multiple', 'boolean', 'fill', 'solution'].filter(t => set.has(t));
  }, [bankIndex, subject?.id, parsedQuery.type]);

  const updateHubQuery = (
    patch: Partial<{
      subjectId: string;
      textbookId: string;
      focusedChapterId: string;
      chapterIds: string[];
      count: number;
      order: PracticeOrder;
      view: PracticeView;
      page: number;
      type: string;
      status: PracticeStatusFilter;
      search: string;
    }>,
  ) => {
    const nextSubjectId = patch.subjectId ?? subject?.id ?? '';
    const isSubjectSwitch = Boolean(patch.subjectId && patch.subjectId !== subject?.id);
    const nextTextbookId = isSubjectSwitch
      ? patch.textbookId
      : patch.textbookId ?? activeTextbookId;
    const nextFocusedChapterId =
      patch.focusedChapterId !== undefined
        ? patch.focusedChapterId
        : isSubjectSwitch || (patch.textbookId && patch.textbookId !== activeTextbookId)
          ? ''
          : parsedQuery.focusedChapterId;
    const nextHash = buildPracticeHubHash({
      subjectId: nextSubjectId,
      ...(nextTextbookId && (multiTextbook || nextFocusedChapterId || patch.textbookId)
        ? { textbookId: nextTextbookId }
        : {}),
      ...(nextFocusedChapterId ? { focusedChapterId: nextFocusedChapterId } : {}),
      chapterIds: patch.chapterIds ?? parsedQuery.chapterIds,
      allTopChapterIds: isSubjectSwitch || (patch.textbookId && patch.textbookId !== activeTextbookId)
        ? undefined
        : topChapterIds,
      count: patch.count ?? parsedQuery.count,
      order: patch.order ?? parsedQuery.order,
      view: patch.view ?? parsedQuery.view,
      page: patch.page ?? parsedQuery.page,
      type: patch.type ?? parsedQuery.type,
      status: patch.status ?? parsedQuery.status,
      search: patch.search ?? parsedQuery.search,
    });
    navigate(nextHash);
  };

  // Pagination for Question List view (shows scopePool so excluded questions can be toggled back in-place)
  const totalPages = Math.max(1, Math.ceil(scopePool.length / PRACTICE_PAGE_SIZE));
  const currentPage = Math.max(1, Math.min(totalPages, parsedQuery.page));
  const offset = (currentPage - 1) * PRACTICE_PAGE_SIZE;
  const [pageJumpInput, setPageJumpInput] = useState<string>(() => String(currentPage));

  useEffect(() => {
    setPageJumpInput(String(currentPage));
  }, [currentPage]);

  const applyPageJump = () => {
    const raw = pageJumpInput.trim();
    const n = Number(raw);
    if (!raw || !Number.isInteger(n) || n < 1 || n > totalPages) {
      showToast(`请输入 1–${totalPages} 之间的页码`);
      setPageJumpInput(String(currentPage));
      return;
    }
    if (n !== currentPage) {
      updateHubQuery({ page: n });
    }
  };
  const pageRows = useMemo(
    () => scopePool.slice(offset, offset + PRACTICE_PAGE_SIZE),
    [scopePool, offset],
  );

  const visiblePages = useMemo(
    () =>
      [...new Set([1, currentPage - 1, currentPage, currentPage + 1, totalPages].filter(n => n >= 1 && n <= totalPages))].sort(
        (a, b) => a - b,
      ),
    [currentPage, totalPages],
  );

  // Batch render KaTeX formulas for the visible question list excerpts
  useEffect(() => {
    const el = listRef.current;
    if (!el || parsedQuery.view !== 'questions' || !pageRows.length) return;
    let cancelled = false;
    void loadMath()
      .then(() => {
        if (!cancelled && el.isConnected) renderMathIn(el, { compact: true });
      })
      .catch(() => {
        /* KaTeX optional fallback */
      });
    return () => {
      cancelled = true;
    };
  }, [parsedQuery.view, pageRows, parsedQuery.search]);

  // Load full question when preview dialog opens
  useEffect(() => {
    if (!previewMeta) {
      setPreviewQuestion(null);
      setPreviewError('');
      setPreviewLoading(false);
      return;
    }
    const cached = loadedQuestion(bank, previewMeta.id);
    if (cached) {
      setPreviewQuestion(cached);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError('');
    loadQuestionContent(bank, [previewMeta.id])
      .then(() => {
        if (!cancelled) setPreviewQuestion(loadedQuestion(bank, previewMeta.id) ?? null);
      })
      .catch((err: any) => {
        if (!cancelled) setPreviewError(err?.message || '题目加载失败');
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bank, previewMeta]);

  const effectiveScopeSummary = useMemo(() => {
    if (noneSelected) return '未选择章节';
    if (allSelected) return '已全选全部章节';
    const chapterMap = bankIndex.chapters.get(subject?.id);
    if (parsedQuery.chapterIds.length === 1) {
      return chapterMap?.get(parsedQuery.chapterIds[0])?.name || '已选 1 项';
    }
    return `已选 ${parsedQuery.chapterIds.length} 项范围`;
  }, [bankIndex, subject?.id, parsedQuery.chapterIds, noneSelected, allSelected]);

  const startLabel = useMemo(() => {
    if (noneSelected) return '请先选择章节';
    if (scopePool.length > 0 && pool.length === 0) return '已全部减除，请恢复题目';
    if (!pool.length) return '当前范围暂无题目';
    const orderText = parsedQuery.order === 'random' ? '随机' : '顺序';
    if (parsedQuery.count === 0) {
      return `开始刷题（全部 ${pool.length.toLocaleString()} 题 · ${orderText}）`;
    }
    const actual = Math.min(parsedQuery.count, pool.length);
    return `开始刷题（${actual} 题 · ${orderText}）`;
  }, [noneSelected, scopePool.length, pool.length, parsedQuery.count, parsedQuery.order]);

  const buildCurrentScopeMeta = (chapterIdsOverride?: string[]) => {
    const activeExcluded = chapterIdsOverride
      ? undefined
      : scopePool.filter((q: any) => excludedSet.has(q.id)).map((q: any) => q.id);
    return {
      subjectId: subject?.id || '',
      chapterIds: chapterIdsOverride ?? parsedQuery.chapterIds,
      type: parsedQuery.type || undefined,
      search: parsedQuery.search || undefined,
      status: parsedQuery.status || undefined,
      ...(activeExcluded?.length ? { excludedIds: activeExcluded } : {}),
      order: parsedQuery.order,
      batchSize: parsedQuery.count,
    };
  };

  const handleStartConfigured = () => {
    if (!pool.length) {
      showToast('当前范围暂无可练习题目');
      return;
    }
    const session = buildPracticeSession(
      pool.map((q: any) => q.id),
      {
        order: parsedQuery.order,
        batchSize: parsedQuery.count,
        mode: parsedQuery.order,
        scope: buildCurrentScopeMeta(),
        title: `${subject?.name || ''} · ${effectiveScopeSummary}`,
      },
    );
    if (session) onStartSession(session);
  };

  const handleStartSingle = (q: any) => {
    navigate(
      buildPracticePath({
        subjectId: q.subjectId || subject?.id || '',
        textbookId: activeTextbookId,
        focusedChapterId: q.chapterId,
        focusedQuestionId: q.id,
      }),
    );
  };

  const handleStartChapter = (chapterId: string, chapterName: string) => {
    const chapterPool = resolvePracticePool(bank, state, {
      subjectId: subject?.id || '',
      chapterIds: [chapterId],
      type: parsedQuery.type,
      status: parsedQuery.status,
      search: parsedQuery.search,
    });
    if (!chapterPool.length) {
      showToast('该章节在当前筛选下暂无题目');
      return;
    }
    const session = buildPracticeSession(
      chapterPool.map((q: any) => q.id),
      {
        order: parsedQuery.order,
        batchSize: parsedQuery.count,
        mode: parsedQuery.order,
        scope: buildCurrentScopeMeta([chapterId]),
        title: `${subject?.name || ''} · ${chapterName}`,
      },
    );
    if (session) onStartSession(session);
  };

  const applyCustomCount = () => {
    const n = Math.floor(Number(customInput));
    if (!Number.isSafeInteger(n) || n < 1) {
      showToast('请输入大于 0 的整数题量');
      return;
    }
    updateHubQuery({ count: Math.min(n, Math.max(1, pool.length || n)), page: 1 });
  };

  const toggleExpandChapter = (chapterId: string) => {
    setExpandedChapters(prev =>
      prev.includes(chapterId) ? prev.filter(id => id !== chapterId) : [...prev, chapterId],
    );
  };

  return (
    <div class="space-y-6 md-enter">
      {(multiTextbook || focusedChapter) && (
        <PracticeBreadcrumb
          subject={subject}
          textbookId={activeTextbookId}
          focusedChapter={focusedChapter}
          navigate={navigate}
        />
      )}
      <PageHeader
        title="刷题练习"
        actions={
          (aiStatus.ready || resumableSession) ? (
            <div class="flex flex-wrap items-center gap-2">
              {aiStatus.ready && (
                <Button
                  variant="tonal"
                  size="sm"
                  icon="sparkle"
                  onClick={() => {
                    const params = new URLSearchParams();
                    if (subject?.id) params.set('subject', subject.id);
                    if (parsedQuery.chapterIds[0]) params.set('chapter', parsedQuery.chapterIds[0]);
                    const qs = params.toString();
                    navigate(qs ? `#/ai-practice?${qs}` : '#/ai-practice');
                  }}
                >
                  AI 出题
                </Button>
              )}
              {resumableSession && (
                <Button
                  variant="tonal"
                  icon="play"
                  onClick={() => navigate('#/practice?session=1')}
                >
                  继续上次练习（第 {resumableSession.index + 1}/{resumableSession.questionIds.length} 题）
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      {/* Formal Practice Launcher Card */}
      <Card tone="low" padding="lg" class="space-y-5" aria-label="配置并开始刷题">
        {/* Step 1: Subject & Same-Subject Chapter Scope */}
        <div class="space-y-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="flex items-center gap-2 text-[15px] font-semibold text-on-surface">
              <span class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[12px] font-bold text-on-primary">
                1
              </span>
              选择科目与章节范围
            </h2>
            <Chip wrap tone={parsedQuery.chapterIds.length ? 'primary' : 'neutral'}>{effectiveScopeSummary}</Chip>
          </div>

          {/* Subject Tabs */}
          <div class="flex flex-wrap gap-2" role="group" aria-label="选择科目">
            {(bank.subjects ?? []).map((s: any) => {
              const active = s.id === subject?.id;
              const sCount = bankIndex.subjectQuestions?.get(s.id)?.length ?? 0;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setActiveSubject(s.id);
                    setExpandedChapters([]);
                    updateHubQuery({
                      subjectId: s.id,
                      textbookId: '',
                      focusedChapterId: '',
                      chapterIds: [],
                      page: 1,
                    });
                  }}
                  class={`md-press inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-medium cursor-pointer ${
                    active
                      ? 'border-primary bg-primary-container text-on-primary-container'
                      : 'border-outline-variant/70 bg-surface-lowest text-on-surface hover:bg-surface-container'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    class={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                      active ? 'bg-primary text-on-primary' : 'bg-surface-container text-on-surface-variant'
                    }`}
                  >
                    {subjectSymbol(s)}
                  </span>
                  <span>{s.name}</span>
                  <span class="text-[11px] opacity-75 tabular-nums">{sCount.toLocaleString()}</span>
                </button>
              );
            })}
          </div>

          {/* Textbook Switcher (only shown when subject has >1 textbook) */}
          {multiTextbook && (
            <div class="flex flex-wrap items-center gap-2 pt-0.5" role="group" aria-label="选择教材">
              <span class="text-[12px] font-medium text-on-surface-variant">教材</span>
              {textbooks.map(tb => {
                const tbActive = tb.id === activeTextbookId;
                const tbChapters = chaptersForTextbook(subject, tb.id);
                const tbChapterSet = new Set(tbChapters.map(c => c.id));
                const tbCount = (bankIndex.subjectQuestions?.get(subject?.id) ?? []).filter(
                  (q: any) => q.textbookId === tb.id || (!q.textbookId && tbChapterSet.has(q.chapterId)),
                ).length;
                return (
                  <button
                    key={tb.id}
                    type="button"
                    aria-pressed={tbActive}
                    onClick={() => {
                      updateStudyState(
                        prev => ({
                          ...prev,
                          studySettings: {
                            ...(prev.studySettings ?? {}),
                            textbooks: {
                              ...(prev.studySettings?.textbooks ?? {}),
                              [subject.id]: tb.id,
                            },
                          },
                        }),
                        { immediate: true },
                      );
                      setExpandedChapters([]);
                      navigate(buildPracticePath({ subjectId: subject.id, textbookId: tb.id }));
                    }}
                    class={`md-press inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-medium cursor-pointer ${
                      tbActive
                        ? 'border-secondary bg-secondary-container text-on-secondary-container'
                        : 'border-outline-variant/60 bg-surface-lowest text-on-surface-variant hover:bg-surface-container'
                    }`}
                  >
                    <span>{tb.name}</span>
                    {tb.school && (
                      <span class="rounded bg-surface-container/80 px-1.5 py-0.5 text-[10.5px] leading-none">
                        {getSchoolLabel(tb.school)}
                      </span>
                    )}
                    <span class="text-[11px] opacity-75 tabular-nums">{tbCount.toLocaleString()}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Focused Chapter Header (Level 3: /科目/教材/章节) */}
          {focusedChapter && (
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-primary/35 bg-primary-container/20 px-3.5 py-2.5">
              <div class="min-w-0 flex items-center gap-2">
                <IconButton
                  icon="arrowLeft"
                  label="返回教材目录"
                  size={18}
                  class="!h-8 !w-8"
                  onClick={() =>
                    navigate(
                      buildPracticePath({
                        subjectId: subject?.id || '',
                        textbookId: activeTextbookId,
                      }),
                    )
                  }
                />
                <div class="min-w-0">
                  <div class="truncate text-[13.5px] font-semibold text-on-surface">{focusedChapter.name}</div>
                  <div class="text-[11.5px] text-on-surface-variant tabular-nums">
                    当前章节共 {scopePool.length.toLocaleString()} 题
                  </div>
                </div>
              </div>
              <Button
                variant="tonal"
                size="sm"
                icon="play"
                onClick={() => handleStartChapter(focusedChapter.id, focusedChapter.name)}
              >
                刷本章
              </Button>
            </div>
          )}

          {/* Chapter Multi-Select Controls */}
          <div class="space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-on-surface-variant">
              <label class="inline-flex items-center gap-2 font-medium text-on-surface cursor-pointer select-none">
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allSelected}
                  aria-label="全选章节"
                  onChange={() =>
                    updateHubQuery({
                      chapterIds: allSelected ? [] : topChapterIds,
                      page: 1,
                    })
                  }
                  class="h-4 w-4 rounded accent-primary cursor-pointer"
                />
                <span>{allSelected ? '全选章节（已全选）' : noneSelected ? '全选章节（未选）' : '全选章节（部分已选）'}</span>
              </label>
            </div>

            <div
              class={`grid items-start gap-2 ${
                chapterCols === 3 ? 'grid-cols-3' : chapterCols === 2 ? 'grid-cols-2' : 'grid-cols-1'
              }`}
              role="group"
              aria-label="选择章节范围"
            >
              {topChapterColumns.map((colItems, colIdx) => (
                <div key={colIdx} class="flex min-w-0 flex-col gap-2">
                  {colItems.map(({ ch }) => {
                    const selState = chapterSelectionState(allChapters, parsedQuery.chapterIds, ch.id);
                    const children = allChapters.filter((c: any) => c.parentId === ch.id);
                    const qCount = bankIndex.chapterQuestions?.get(subject?.id)?.get(ch.id)?.length ?? 0;
                    const isExpanded = expandedChapters.includes(ch.id);

                    return (
                      <div
                        key={ch.id}
                        class={`min-w-0 rounded-2xl border transition-colors ${
                          selState === 'checked'
                            ? 'border-primary bg-primary-container/35'
                            : selState === 'indeterminate'
                              ? 'border-primary/60 bg-primary-container/15'
                              : 'border-outline-variant/60 bg-surface-lowest'
                        }`}
                      >
                        <div class={`flex min-w-0 gap-2 px-3 py-2.5 ${isExpanded ? 'items-start' : 'items-center'}`}>
                          <button
                            type="button"
                            aria-pressed={selState === 'checked'}
                            onClick={() => {
                              const nextIds = toggleChapterSelection(allChapters, parsedQuery.chapterIds, ch.id);
                              updateHubQuery({ chapterIds: nextIds, page: 1 });
                            }}
                            class={`flex min-w-0 flex-1 gap-2.5 text-left cursor-pointer ${
                              isExpanded ? 'items-start' : 'items-center'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              class={`${isExpanded ? 'mt-[2px] ' : ''}inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[11px] font-bold ${
                                selState === 'checked'
                                  ? 'border-primary bg-primary text-on-primary'
                                  : selState === 'indeterminate'
                                    ? 'border-primary bg-primary/20 text-primary'
                                    : 'border-outline bg-surface-lowest'
                              }`}
                            >
                              {selState === 'checked' ? '✓' : selState === 'indeterminate' ? '–' : ''}
                            </span>
                            <span
                              title={ch.name}
                              class={`min-w-0 flex-1 text-[13px] font-medium text-on-surface ${
                                isExpanded ? 'whitespace-normal break-words leading-snug' : 'truncate'
                              }`}
                            >
                              {ch.name}
                            </span>
                            <span class={`${isExpanded ? 'mt-[2px] ' : ''}shrink-0 text-[11px] text-on-surface-variant tabular-nums`}>
                              {qCount}
                            </span>
                          </button>
                          <IconButton
                            icon="arrowRight"
                            label={`进入${ch.name}`}
                            size={15}
                            class={`${isExpanded ? '-mt-0.5 ' : ''}shrink-0 !h-7 !w-7`}
                            onClick={() =>
                              navigate(
                                buildPracticePath({
                                  subjectId: subject?.id || '',
                                  textbookId: activeTextbookId,
                                  focusedChapterId: ch.id,
                                }),
                              )
                            }
                          />
                          {children.length > 0 && (
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              aria-label={`${isExpanded ? '收起' : '展开'}${ch.name}的小节`}
                              onClick={() => toggleExpandChapter(ch.id)}
                              class={`${isExpanded ? '-mt-0.5 ' : ''}inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container cursor-pointer`}
                            >
                              <Icon
                                name="chevronDown"
                                size={15}
                                class={`md-chevron ${isExpanded ? 'rotate-180' : ''}`}
                              />
                            </button>
                          )}
                        </div>

                        {children.length > 0 && (
                          <Collapse open={isExpanded} lazy>
                            <div class="flex flex-wrap gap-1.5 border-t border-outline-variant/40 px-3 py-2.5">
                              {children.map((sub: any) => {
                                const subState = chapterSelectionState(allChapters, parsedQuery.chapterIds, sub.id);
                                const subCount = bankIndex.chapterQuestions?.get(subject?.id)?.get(sub.id)?.length ?? 0;
                                return (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    aria-pressed={subState === 'checked'}
                                    onClick={() => {
                                      const nextIds = toggleChapterSelection(allChapters, parsedQuery.chapterIds, sub.id);
                                      updateHubQuery({ chapterIds: nextIds, page: 1 });
                                    }}
                                    class={`inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-left text-[11.5px] cursor-pointer ${
                                      subState === 'checked'
                                        ? 'border-primary bg-primary-container text-on-primary-container font-medium'
                                        : 'border-outline-variant/60 bg-surface-low text-on-surface-variant hover:bg-surface-container'
                                    }`}
                                  >
                                    <span class="break-words">{sub.name}</span>
                                    <span class="shrink-0 opacity-70 tabular-nums">{subCount}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </Collapse>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Collapsible Advanced Filters */}
          <div>
            <button
              type="button"
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen(v => !v)}
              class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-medium text-on-surface-variant hover:bg-surface-container hover:text-on-surface cursor-pointer"
            >
              <Icon name="tune" size={15} />
              <span>更多筛选{hasAdvancedFilter ? '（已启用）' : ''}</span>
              <Icon name="chevronDown" size={14} class={`md-chevron ${filtersOpen ? 'rotate-180' : ''}`} />
            </button>

            <Collapse open={filtersOpen} lazy>
              <div class="pt-3">
              <div class="grid grid-cols-1 gap-3 rounded-2xl border border-outline-variant/50 bg-surface-lowest p-4 sm:grid-cols-3">
                <label class="flex flex-col gap-1 text-[12px] text-on-surface-variant">
                  题型
                  <select
                    aria-label="筛选题型"
                    value={parsedQuery.type}
                    onChange={e => updateHubQuery({ type: (e.target as HTMLSelectElement).value, page: 1 })}
                    class="h-9 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
                  >
                    <option value="">全部题型</option>
                    {availableTypes.map(t => (
                      <option key={t} value={t}>
                        {QUESTION_TYPE_LABELS[t] || t}
                      </option>
                    ))}
                  </select>
                </label>

                <label class="flex flex-col gap-1 text-[12px] text-on-surface-variant">
                  练习状态
                  <select
                    aria-label="筛选练习状态"
                    value={parsedQuery.status}
                    onChange={e =>
                      updateHubQuery({
                        status: (e.target as HTMLSelectElement).value as PracticeStatusFilter,
                        page: 1,
                      })
                    }
                    class="h-9 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
                  >
                    <option value="">全部题目</option>
                    <option value="unseen">只练未做题</option>
                    <option value="unmastered">只练未掌握题</option>
                    <option value="fragile">最近答错或拿不准</option>
                  </select>
                </label>

                <form
                  class="flex flex-col gap-1 text-[12px] text-on-surface-variant"
                  onSubmit={e => {
                    e.preventDefault();
                    updateHubQuery({ search: searchDraft.trim(), page: 1 });
                  }}
                >
                  关键词
                  <div class="flex gap-1.5">
                    <input
                      type="search"
                      aria-label="搜索题目关键词"
                      value={searchDraft}
                      placeholder="搜索题干、编号或知识点"
                      onInput={e => setSearchDraft((e.target as HTMLInputElement).value)}
                      class="h-9 min-w-0 flex-1 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
                    />
                    <Button variant="tonal" size="sm" type="submit" class="h-9">
                      搜索
                    </Button>
                  </div>
                </form>

                {hasAdvancedFilter && (
                  <div class="sm:col-span-3 flex justify-end">
                    <Button
                      variant="text"
                      size="sm"
                      onClick={() => {
                        setSearchDraft('');
                        updateHubQuery({ type: '', status: '', search: '', page: 1 });
                      }}
                    >
                      清除筛选条件
                    </Button>
                  </div>
                )}
              </div>
              </div>
            </Collapse>
          </div>
        </div>

        <hr class="border-outline-variant/50" />

        {/* Step 2: Batch Size, Order Mode & Start Button */}
        <div class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div class="space-y-3.5">
            <h2 class="flex items-center gap-2 text-[15px] font-semibold text-on-surface">
              <span class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[12px] font-bold text-on-primary">
                2
              </span>
              设置组题题量与顺序
            </h2>

            <div class="flex flex-wrap items-center gap-3">
              {/* Batch Size Picker */}
              <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="组题题量">
                <span class="mr-1 text-[12.5px] text-on-surface-variant">题量</span>
                {PRACTICE_BATCH_PRESETS.map(n => {
                  const active = !customOpen && parsedQuery.count === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setCustomOpen(false);
                        updateHubQuery({ count: n });
                      }}
                      class={`md-press rounded-full border px-3 py-1 text-[12.5px] font-medium cursor-pointer ${
                        active
                          ? 'border-primary bg-primary-container text-on-primary-container'
                          : 'border-outline-variant/70 bg-surface-lowest text-on-surface hover:bg-surface-container'
                      }`}
                    >
                      {n === 0 ? '全部' : `${n} 题`}
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-pressed={customOpen}
                  onClick={() => setCustomOpen(true)}
                  class={`md-press rounded-full border px-3 py-1 text-[12.5px] font-medium cursor-pointer ${
                    customOpen
                      ? 'border-primary bg-primary-container text-on-primary-container'
                      : 'border-outline-variant/70 bg-surface-lowest text-on-surface hover:bg-surface-container'
                  }`}
                >
                  自定义
                </button>
                {customOpen && (
                  <div class="inline-flex items-center gap-1.5">
                    <input
                      type="number"
                      min="1"
                      max={Math.max(1, pool.length)}
                      aria-label="自定义组题题量"
                      value={customInput}
                      onInput={e => setCustomInput((e.target as HTMLInputElement).value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') applyCustomCount();
                      }}
                      class="h-8 w-20 rounded-full border border-outline-variant bg-surface-lowest px-3 text-[12.5px] text-on-surface outline-none focus:border-primary"
                    />
                    <Button variant="tonal" size="sm" onClick={applyCustomCount}>
                      应用
                    </Button>
                  </div>
                )}
              </div>

              {/* Order Mode */}
              <div class="flex items-center gap-2">
                <span class="text-[12.5px] text-on-surface-variant">顺序</span>
                <SegmentedButton<PracticeOrder>
                  ariaLabel="出题顺序"
                  value={parsedQuery.order}
                  onChange={next => updateHubQuery({ order: next })}
                  options={[
                    { value: 'sequential', label: '顺序刷题', icon: 'formatListNumbered' },
                    { value: 'random', label: '随机抽题', icon: 'shuffle' },
                  ]}
                />
              </div>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="filled"
              icon="play"
              disabled={pool.length === 0}
              onClick={handleStartConfigured}
            >
              {startLabel}
            </Button>
          </div>
        </div>
      </Card>

      {/* Original Listing Views Switcher (题目列表 / 章节目录) */}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <SegmentedButton<PracticeView>
          ariaLabel="浏览练习内容"
          value={parsedQuery.view}
          onChange={next => updateHubQuery({ view: next, page: 1 })}
          options={[
            { value: 'questions', label: '题目列表', icon: 'fileText' },
            { value: 'chapters', label: '章节目录', icon: 'layers' },
          ]}
        />
        <div class="flex flex-wrap items-center gap-2 text-[13px] text-on-surface-variant tabular-nums">
          {parsedQuery.view === 'questions' && excludedInScopeCount > 0 && (
            <>
              <Chip tone="warning">已手工减除 {excludedInScopeCount} 题</Chip>
              <Button variant="text" size="sm" onClick={onClearExcluded}>
                恢复全部
              </Button>
            </>
          )}
          <span>
            {parsedQuery.view === 'chapters'
              ? `共 ${topChapters.length} 个大章`
              : scopePool.length > 0
                ? `第 ${offset + 1}–${offset + pageRows.length} 题 · 共 ${scopePool.length.toLocaleString()} 题（将练 ${pool.length.toLocaleString()} 题）`
                : '共 0 题'}
          </span>
        </div>
      </div>

      {/* View A: Paginated Question List */}
      {parsedQuery.view === 'questions' && (
        scopePool.length === 0 ? (
          <Card class="py-10 text-center space-y-3">
            <p class="text-[14px] text-on-surface-variant">
              {noneSelected
                ? '未选择章节，请勾选上方章节或勾选「全选章节」。'
                : '没有符合当前条件的题目。'}
            </p>
            <Button
              variant="outlined"
              size="sm"
              onClick={() => {
                setSearchDraft('');
                updateHubQuery({
                  chapterIds: noneSelected ? topChapterIds : parsedQuery.chapterIds,
                  type: '',
                  status: '',
                  search: '',
                  page: 1,
                });
              }}
            >
              {noneSelected ? '全选章节' : '清除筛选条件'}
            </Button>
          </Card>
        ) : (
          <Card padding="none" class="overflow-visible">
            <div ref={listRef} class="divide-y divide-outline-variant/50">
              {pageRows.map((q: any, i: number) => {
                const chapterName = bankIndex.chapters.get(q.subjectId)?.get(q.chapterId)?.name || '';
                const latest = attemptIndex.latest.get(q.id);
                const isExcluded = excludedSet.has(q.id);
                const isFav = favSet.has(q.id);
                const qLabel = q.sourceLabel || q.id;
                const excerpt = questionExcerpt(q, 200);
                const excerptHtml = highlightedText(excerpt || '本题包含题图，可打开预览查看。', parsedQuery.search);
                const seqNum = String(offset + i + 1).padStart(2, '0');

                return (
                  <article
                    key={q.id}
                    data-question-id={q.id}
                    class={`flex flex-col gap-3 px-4 py-3.5 first:rounded-t-2xl last:rounded-b-2xl sm:flex-row sm:items-start sm:gap-3.5 sm:px-5 transition-colors ${
                      isExcluded ? 'bg-surface-low/70 opacity-60' : 'hover:bg-surface-low/60'
                    }`}
                  >
                    <div class="flex shrink-0 items-center gap-2 pt-0.5">
                      <input
                        type="checkbox"
                        checked={!isExcluded}
                        aria-label={isExcluded ? `恢复 ${q.sourceLabel || q.id} 到本次练习` : `从本次练习减除 ${q.sourceLabel || q.id}`}
                        onChange={() => onToggleExclude(q.id)}
                        class="h-4 w-4 rounded accent-primary cursor-pointer"
                      />
                      <span class="font-mono text-[12px] text-on-surface-variant tabular-nums">
                        {seqNum}
                      </span>
                    </div>

                    <div class="min-w-0 flex-1 space-y-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewMeta(q)}
                        class={`text-left text-[13.5px] font-semibold transition-colors cursor-pointer ${
                          isExcluded
                            ? 'text-on-surface-variant line-through hover:text-primary'
                            : 'text-on-surface hover:text-primary'
                        }`}
                      >
                        {q.sourceLabel || q.id}
                      </button>

                      <div
                        class="rich-content rich-excerpt text-[13.5px] leading-relaxed text-on-surface-variant line-clamp-2 overflow-hidden"
                        dangerouslySetInnerHTML={{ __html: excerptHtml }}
                      />

                      <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {isExcluded && <Chip tone="warning">已减除</Chip>}
                        {chapterName && <Chip wrap>{chapterName}</Chip>}
                        <Chip tone={questionTypeChipTone(q.type)}>{QUESTION_TYPE_LABELS[q.type] || q.type}</Chip>
                        {q.difficulty && <Chip>{DIFFICULTY_LABELS[q.difficulty] || q.difficulty}</Chip>}
                        {q.previewHasImages && (
                          <Tooltip label="包含题图">
                            <span class="inline-flex items-center text-warning" aria-label="包含题图">
                              <Icon name="image" size={16} />
                            </span>
                          </Tooltip>
                        )}
                        {latest && (
                          <Chip tone={latest.correct && !latest.uncertain ? 'success' : 'error'}>
                            {latest.correct && !latest.uncertain ? '已答对' : latest.correct ? '拿不准' : '待巩固'}
                          </Chip>
                        )}
                      </div>
                    </div>

                    <div class="flex shrink-0 items-center gap-1 sm:pt-0.5">
                      <IconButton
                        icon={isFav ? 'bookmarkFill' : 'bookmark'}
                        label={isFav ? `取消收藏 ${qLabel}` : `收藏 ${qLabel}`}
                        active={isFav}
                        pressed={isFav}
                        size={18}
                        tooltipPlacement={i === 0 ? 'bottom' : 'top'}
                        class="!h-9 !w-9"
                        onClick={() => toggleQuestionFavorite(q.id)}
                      />
                      <IconButton
                        icon="visibility"
                        label="预览"
                        size={18}
                        tooltipPlacement={i === 0 ? 'bottom' : 'top'}
                        class="!h-9 !w-9"
                        onClick={() => setPreviewMeta(q)}
                      />
                      <IconButton
                        icon="playArrow"
                        label="练一练"
                        variant="tonal"
                        size={18}
                        tooltipPlacement={i === 0 ? 'bottom' : 'top'}
                        class="!h-9 !w-9"
                        onClick={() => handleStartSingle(q)}
                      />
                    </div>
                  </article>
                );
              })}
            </div>

            {totalPages > 1 && (
              <nav
                aria-label="题目分页"
                class="flex flex-wrap items-center justify-center gap-1.5 border-t border-outline-variant/50 bg-surface-low/50 px-4 py-3"
              >
                {currentPage > 1 && (
                  <Button
                    variant="outlined"
                    size="sm"
                    onClick={() => updateHubQuery({ page: currentPage - 1 })}
                  >
                    上一页
                  </Button>
                )}
                {visiblePages.map((p, idx) => (
                  <>
                    {idx > 0 && p - visiblePages[idx - 1] > 1 && (
                      <span key={`gap-${p}`} class="px-1 text-on-surface-variant" aria-hidden="true">
                        …
                      </span>
                    )}
                    <button
                      key={p}
                      type="button"
                      aria-current={p === currentPage ? 'page' : undefined}
                      onClick={() => updateHubQuery({ page: p })}
                      class={`h-8 min-w-8 rounded-full px-2.5 text-[12.5px] font-medium cursor-pointer ${
                        p === currentPage
                          ? 'bg-primary text-on-primary'
                          : 'border border-outline-variant/60 bg-surface-lowest text-on-surface hover:bg-surface-container'
                      }`}
                    >
                      {p}
                    </button>
                  </>
                ))}
                {currentPage < totalPages && (
                  <Button
                    variant="outlined"
                    size="sm"
                    onClick={() => updateHubQuery({ page: currentPage + 1 })}
                  >
                    下一页
                  </Button>
                )}
                <form
                  class="ml-1 inline-flex items-center gap-1.5 text-[12px] text-on-surface-variant"
                  onSubmit={e => {
                    e.preventDefault();
                    applyPageJump();
                  }}
                >
                  <span class="whitespace-nowrap">跳至</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={totalPages}
                    aria-label="跳转到指定页码"
                    value={pageJumpInput}
                    onFocus={e => (e.target as HTMLInputElement).select()}
                    onInput={e => setPageJumpInput((e.target as HTMLInputElement).value)}
                    onBlur={() => {
                      if (!pageJumpInput.trim()) setPageJumpInput(String(currentPage));
                    }}
                    class="h-8 w-16 rounded-full border border-outline-variant bg-surface-lowest px-2.5 text-center text-[12.5px] font-medium tabular-nums text-on-surface outline-none focus:border-primary [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <span class="whitespace-nowrap tabular-nums">/ {totalPages} 页</span>
                  <IconButton
                    type="submit"
                    icon="arrowRight"
                    label="跳转到指定页"
                    variant="tonal"
                    size={16}
                    class="!h-8 !w-8"
                  />
                </form>
                <span class="text-[12px] text-on-surface-variant tabular-nums">
                  · 共 {scopePool.length.toLocaleString()} 题
                </span>
              </nav>
            )}
          </Card>
        )
      )}

      {/* View B: Expandable Chapter Directory Cards */}
      {parsedQuery.view === 'chapters' && (
        <div
          class={`grid items-start gap-3 ${
            chapterCols === 3 ? 'grid-cols-3' : chapterCols === 2 ? 'grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {topChapterColumns.map((colItems, colIdx) => (
            <div key={colIdx} class="flex min-w-0 flex-col gap-3">
              {colItems.map(({ ch, idx }) => {
                const questions = bankIndex.chapterQuestions?.get(subject?.id)?.get(ch.id) ?? [];
                const eligible = questions.filter(isScorable);
                const done = eligible.filter((q: any) => attemptIndex.latest.has(q.id)).length;
                const children = allChapters.filter((c: any) => c.parentId === ch.id);
                const selState = chapterSelectionState(allChapters, parsedQuery.chapterIds, ch.id);

                return (
                  <Card key={ch.id} class="flex flex-col justify-between gap-3">
                    <div class="space-y-2.5">
                      <div class="flex items-start justify-between gap-2">
                        <h3 class="text-[15px] font-semibold text-on-surface leading-snug">{ch.name}</h3>
                        <Chip>{questions.length.toLocaleString()} 题</Chip>
                      </div>

                      <p class="text-[12px] text-on-surface-variant tabular-nums">
                        {children.length > 0 ? `${children.length} 个小节 · ` : ''}已练 {done} / {eligible.length} 题
                      </p>

                      <LinearProgress value={done} max={Math.max(1, eligible.length)} label={`${ch.name} 练习进度`} />
                    </div>

                    <div class="space-y-2 pt-1">
                      <div class="flex items-center gap-2">
                        <Button
                          variant={selState === 'checked' ? 'tonal' : 'outlined'}
                          size="sm"
                          onClick={() => {
                            const nextIds = toggleChapterSelection(allChapters, parsedQuery.chapterIds, ch.id);
                            updateHubQuery({ chapterIds: nextIds, page: 1 });
                          }}
                        >
                          {selState === 'checked' ? '已选入范围' : selState === 'indeterminate' ? '部分已选' : '选入范围'}
                        </Button>
                        <Button
                          variant="filled"
                          size="sm"
                          icon="play"
                          onClick={() => handleStartChapter(ch.id, ch.name)}
                        >
                          刷本章
                        </Button>
                      </div>

                      {children.length > 0 && (
                        <Disclosure
                          class="rounded-xl border border-outline-variant/50 bg-surface-low/50 px-3 py-2"
                          summaryClass="text-[12.5px] font-medium text-on-surface-variant"
                          bodyClass="mt-2 divide-y divide-outline-variant/40"
                          chevronSize={14}
                          summary={`查看章节目录（${children.length} 小节）`}
                        >
                          {children.map((sub: any) => {
                            const subQuestions = bankIndex.chapterQuestions?.get(subject?.id)?.get(sub.id) ?? [];
                            const subDone = subQuestions.filter((q: any) => attemptIndex.latest.has(q.id)).length;
                            const subSelected = chapterSelectionState(allChapters, parsedQuery.chapterIds, sub.id) === 'checked';
                            return (
                              <div key={sub.id} class="flex items-center justify-between gap-2 py-2 text-[12px]">
                                <div class="min-w-0 flex-1">
                                  <div class="truncate font-medium text-on-surface">{sub.name}</div>
                                  <div class="text-[11px] text-on-surface-variant tabular-nums">
                                    {subDone}/{subQuestions.length} 题
                                  </div>
                                </div>
                                <div class="flex shrink-0 items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextIds = toggleChapterSelection(allChapters, parsedQuery.chapterIds, sub.id);
                                      updateHubQuery({ chapterIds: nextIds, page: 1 });
                                    }}
                                    class={`rounded-full border px-2 py-0.5 text-[11px] cursor-pointer ${
                                      subSelected
                                        ? 'border-primary bg-primary-container text-on-primary-container font-medium'
                                        : 'border-outline-variant/60 text-on-surface-variant hover:bg-surface-container'
                                    }`}
                                  >
                                    {subSelected ? '已选' : '选'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleStartChapter(sub.id, sub.name)}
                                    class="rounded-full bg-secondary-container px-2 py-0.5 text-[11px] font-medium text-on-secondary-container cursor-pointer hover:brightness-95"
                                  >
                                    练
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </Disclosure>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {/* Question Preview Dialog */}
      <Dialog
        open={Boolean(previewMeta)}
        title={previewMeta?.sourceLabel || '题目预览'}
        onClose={() => setPreviewMeta(null)}
      >
        {previewLoading ? (
          <p class="py-8 text-center text-[14px] text-on-surface-variant">正在加载题目内容…</p>
        ) : previewError ? (
          <p class="py-4 text-[14px] text-error">{previewError}</p>
        ) : previewQuestion ? (
          <div class="space-y-4" data-question-id={previewQuestion.id}>
            <div class="flex flex-wrap items-center gap-2">
              <Chip tone={questionTypeChipTone(previewQuestion.type)}>
                {QUESTION_TYPE_LABELS[previewQuestion.type] || previewQuestion.type}
              </Chip>
              {previewQuestion.difficulty && (
                <Chip>{DIFFICULTY_LABELS[previewQuestion.difficulty] || previewQuestion.difficulty}</Chip>
              )}
            </div>

            <div class="overflow-x-auto text-[15px] leading-relaxed text-on-surface">
              <RichHtml html={previewQuestion.stem} />
            </div>

            {Array.isArray(previewQuestion.options) && previewQuestion.options.length > 0 && (
              <ChoiceOptionList
                preview
                mode={previewQuestion.type === 'multiple' ? 'multiple' : 'single'}
                options={previewQuestion.options.map((opt: any, i: number) => {
                  const value = opt.id ?? opt.label ?? OPTION_KEYS[i] ?? String(i);
                  return {
                    value,
                    label: OPTION_KEYS[i] ?? opt.id ?? value,
                    content: <RichHtml html={opt.text} class="text-[14px]" mathMode="option" />,
                  };
                })}
                selectedValues={[]}
              />
            )}

            <div class="flex flex-wrap items-center justify-end gap-2 border-t border-outline-variant/50 pt-3">
              {(() => {
                const isFav = favSet.has(previewQuestion.id);
                const pLabel = previewMeta?.sourceLabel || previewQuestion.id;
                return (
                  <IconButton
                    icon={isFav ? 'bookmarkFill' : 'bookmark'}
                    label={isFav ? `取消收藏 ${pLabel}` : `收藏 ${pLabel}`}
                    active={isFav}
                    pressed={isFav}
                    size={18}
                    class="!h-9 !w-9"
                    onClick={() => toggleQuestionFavorite(previewQuestion.id)}
                  />
                );
              })()}
              <Button variant="outlined" size="sm" onClick={() => setPreviewMeta(null)}>
                关闭
              </Button>
              <Button
                variant="filled"
                size="sm"
                icon="play"
                onClick={() => {
                  const target = previewMeta;
                  setPreviewMeta(null);
                  if (target) handleStartSingle(target);
                }}
              >
                立即练习此题
              </Button>
            </div>
          </div>
        ) : (
          <p class="py-6 text-center text-[14px] text-on-surface-variant">未找到题目内容。</p>
        )}
      </Dialog>
    </div>
  );
}
