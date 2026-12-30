import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  chapterTextbookId,
  getAttemptIndex,
  getBankIndex,
  hasMultipleTextbooks,
  highlightedText,
  questionCounts,
  questionExcerpt,
  questionTextbookId,
  resolveActiveTextbookId,
  resolveSubjectTextbooks,
  subjectSymbol,
  topLevelChapters,
} from '@/domain/bank';
import { getSchoolLabel } from '@/domain/schools';
import {
  PRACTICE_BATCH_PRESETS,
  PRACTICE_PAGE_SIZE,
  QUESTION_TYPE_LABELS,
  buildComposeHash,
  buildPracticePath,
  buildPracticeSession,
  chapterSelectionState,
  isRandomPracticeSession,
  isValidPracticeSession,
  normalizeSelectedChapters,
  resolvePracticePool,
  toggleChapterSelection,
  toggleTextbookChapters,
  type PracticeOrder,
  type PracticeSession,
  type PracticeStatusFilter,
} from '@/domain/practice';
import { loadMath, renderMathIn } from '@/infra/resources';
import {
  Button,
  Card,
  Chip,
  Collapse,
  IconButton,
  PageHeader,
  SegmentedButton,
  Tooltip,
  questionTypeChipTone,
} from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import {
  setActiveSubject,
  showToast,
  toggleQuestionFavorite,
  updateStudyState,
  useAppState,
} from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';
import { QuestionPreviewDialog } from '@/features/practice/QuestionPreviewDialog';
import { stashRandomPracticeSession } from '@/features/practice/ephemeral-session';

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: '简单',
  medium: '中等',
  hard: '较难',
};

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
    const update = () => setCols(mqLg.matches ? 3 : mqSm.matches ? 2 : 1);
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

function splitIntoColumns<T>(items: T[], colCount: 1 | 2 | 3): T[][] {
  const cols: T[][] = Array.from({ length: colCount }, () => []);
  items.forEach((item, idx) => cols[idx % colCount].push(item));
  return cols;
}

export default function ComposePage({ query, navigate }: FeaturePageProps) {
  const { bank, state, activeSubjectId } = useAppState();
  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);
  const attemptIndex = useMemo(() => getAttemptIndex(state, bank), [state, bank]);
  const favSet = useMemo(() => new Set<string>(state.favorites ?? []), [state.favorites]);
  const chapterCols = useResponsiveColumns();

  const subjects: any[] = bank?.subjects ?? [];
  const requestedSubject = query.get('subject') || '';
  const subject = useMemo(
    () =>
      subjects.find(s => s.id === requestedSubject) ??
      subjects.find(s => s.id === activeSubjectId) ??
      subjects[0],
    [subjects, requestedSubject, activeSubjectId],
  );
  const subjectId = subject?.id || '';

  useEffect(() => {
    if (requestedSubject && subject?.id === requestedSubject && requestedSubject !== activeSubjectId) {
      setActiveSubject(requestedSubject);
    }
  }, [requestedSubject, subject?.id, activeSubjectId]);

  const allChapters: any[] = useMemo(() => subject?.chapters ?? [], [subject]);
  const textbooks = useMemo(() => resolveSubjectTextbooks(subject), [subject]);
  const multiTextbook = hasMultipleTextbooks(subject);
  const textbookMap = useMemo(
    () => new Map(textbooks.map(tb => [tb.id, tb])),
    [textbooks],
  );

  const defaultTextbookId = useMemo(
    () => resolveActiveTextbookId(subject, state.studySettings?.textbooks, state.studySettings?.school),
    [subject, state.studySettings?.textbooks, state.studySettings?.school],
  );

  const allSubjectTopChapters = useMemo(() => topLevelChapters(subject), [subject]);
  const allSubjectTopIds = useMemo(
    () => allSubjectTopChapters.map((c: any) => c.id),
    [allSubjectTopChapters],
  );

  const selectedChapterIds = useMemo(() => {
    if (query.get('chapters') === 'none') return [];
    const hasExplicit = query.has('chapter') || query.has('chapters');
    if (hasExplicit) {
      const raw: string[] = [];
      const single = query.get('chapter');
      if (single) raw.push(single);
      const multi = query.get('chapters');
      if (multi) raw.push(...multi.split(',').map(s => s.trim()).filter(Boolean));
      return normalizeSelectedChapters(allChapters, raw);
    }
    return allSubjectTopIds;
  }, [query, allChapters, allSubjectTopIds]);

  const countParam = query.get('count') ?? query.get('batch');
  const count = useMemo(() => {
    if (countParam !== null && countParam !== '') {
      const n = Number(countParam);
      if (Number.isSafeInteger(n) && n >= 0) return n;
    }
    return 10;
  }, [countParam]);

  const order: PracticeOrder = query.get('order') === 'random' ? 'random' : 'sequential';
  const pageParam = Number(query.get('page'));
  const rawPage = Number.isSafeInteger(pageParam) && pageParam >= 1 ? pageParam : 1;
  const typeFilter = query.get('type') || '';
  const rawStatus = query.get('status') || '';
  const statusFilter: PracticeStatusFilter =
    rawStatus === 'unseen' || rawStatus === 'unmastered' || rawStatus === 'fragile' ? rawStatus : '';
  const searchQuery = query.get('q') || '';

  const [excludedBySubject, setExcludedBySubject] = useState<Record<string, string[]>>({});
  const excludedIds = excludedBySubject[subjectId] ?? [];
  const excludedSet = useMemo(() => new Set(excludedIds), [excludedIds]);

  const [expandedChapters, setExpandedChapters] = useState<string[]>([]);
  const [customOpen, setCustomOpen] = useState<boolean>(
    () => count > 0 && !(PRACTICE_BATCH_PRESETS as readonly number[]).includes(count),
  );
  const [customInput, setCustomInput] = useState<string>(() =>
    count > 0 && !(PRACTICE_BATCH_PRESETS as readonly number[]).includes(count) ? String(count) : '15',
  );
  const hasAdvancedFilter = Boolean(typeFilter || statusFilter || searchQuery);
  const [filtersOpen, setFiltersOpen] = useState<boolean>(hasAdvancedFilter);
  const [searchDraft, setSearchDraft] = useState<string>(searchQuery);
  const [previewMeta, setPreviewMeta] = useState<any>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const subjectSelectAllRef = useRef<HTMLInputElement>(null);

  const allSubjectSelected =
    allSubjectTopIds.length > 0 &&
    allSubjectTopIds.every(id => chapterSelectionState(allChapters, selectedChapterIds, id) === 'checked');
  const noneSelected = selectedChapterIds.length === 0;
  const subjectIndeterminate = !allSubjectSelected && !noneSelected;

  useEffect(() => {
    if (subjectSelectAllRef.current) {
      subjectSelectAllRef.current.indeterminate = subjectIndeterminate;
    }
  }, [subjectIndeterminate]);

  useEffect(() => {
    setSearchDraft(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    if (hasAdvancedFilter) setFiltersOpen(true);
  }, [hasAdvancedFilter]);

  useEffect(() => {
    const isPreset = (PRACTICE_BATCH_PRESETS as readonly number[]).includes(count);
    if (!isPreset && count > 0) {
      setCustomOpen(true);
      setCustomInput(String(count));
    } else {
      setCustomOpen(false);
    }
  }, [count]);

  const toggleExclude = (questionId: string) => {
    if (!subjectId) return;
    setExcludedBySubject(prev => {
      const current = prev[subjectId] ?? [];
      const next = current.includes(questionId)
        ? current.filter(id => id !== questionId)
        : [...current, questionId];
      return { ...prev, [subjectId]: next };
    });
  };

  const clearExcluded = () => {
    if (!subjectId) return;
    setExcludedBySubject(prev => (prev[subjectId]?.length ? { ...prev, [subjectId]: [] } : prev));
  };

  const updateComposeQuery = (
    patch: Partial<{
      subjectId: string;
      chapterIds: string[];
      count: number;
      order: PracticeOrder;
      page: number;
      type: string;
      status: PracticeStatusFilter;
      search: string;
    }>,
  ) => {
    const nextSubjectId = patch.subjectId ?? subjectId;
    const isSubjectSwitch = Boolean(patch.subjectId && patch.subjectId !== subjectId);
    const nextHash = buildComposeHash({
      subjectId: nextSubjectId,
      chapterIds: isSubjectSwitch ? undefined : (patch.chapterIds ?? selectedChapterIds),
      allTopChapterIds: isSubjectSwitch ? undefined : allSubjectTopIds,
      count: patch.count ?? count,
      order: patch.order ?? order,
      page: patch.page ?? rawPage,
      type: patch.type ?? typeFilter,
      status: patch.status ?? statusFilter,
      search: patch.search ?? searchQuery,
    });
    navigate(nextHash);
  };

  const scopePool = useMemo(
    () =>
      resolvePracticePool(
        bank,
        state,
        {
          subjectId,
          chapterIds: selectedChapterIds,
          type: typeFilter,
          status: statusFilter,
          search: searchQuery,
        },
        { applyExclusions: false },
      ),
    [bank, state, subjectId, selectedChapterIds, typeFilter, statusFilter, searchQuery],
  );

  const pool = useMemo(
    () => (excludedSet.size ? scopePool.filter((q: any) => !excludedSet.has(q.id)) : scopePool),
    [scopePool, excludedSet],
  );
  const excludedInScopeCount = scopePool.length - pool.length;
  const poolCounts = useMemo(() => questionCounts(pool), [pool]);

  const availableTypes = useMemo(() => {
    const set = new Set<string>();
    for (const q of bankIndex.subjectQuestions?.get(subjectId) ?? []) {
      if (q.type) set.add(q.type);
    }
    if (typeFilter) set.add(typeFilter);
    return ['single', 'multiple', 'boolean', 'fill', 'solution'].filter(t => set.has(t));
  }, [bankIndex, subjectId, typeFilter]);

  const effectiveScopeSummary = useMemo(() => {
    if (noneSelected) return '未选章节';
    if (allSubjectSelected) {
      return multiTextbook ? `全科目（${textbooks.length} 本教材）` : '全科目章节';
    }
    return `已选 ${selectedChapterIds.length} 项范围`;
  }, [noneSelected, allSubjectSelected, multiTextbook, textbooks.length, selectedChapterIds.length]);

  const startLabel = useMemo(() => {
    if (noneSelected) return '请先选择章节';
    if (!pool.length) return '暂无可练习题目';
    const orderText = order === 'random' ? '随机' : '顺序';
    if (count === 0 || count >= pool.length) {
      return `开始刷题（全部 ${pool.length} 题 · ${orderText}）`;
    }
    return `开始刷题（${count} 题 · ${orderText}）`;
  }, [noneSelected, pool.length, count, order]);

  const totalPages = Math.max(1, Math.ceil(scopePool.length / PRACTICE_PAGE_SIZE));
  const currentPage = Math.max(1, Math.min(totalPages, rawPage));
  const offset = (currentPage - 1) * PRACTICE_PAGE_SIZE;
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

  useEffect(() => {
    const el = listRef.current;
    if (!el || !pageRows.length) return;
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
  }, [pageRows, searchQuery]);

  const handleStartConfigured = () => {
    if (!pool.length) {
      showToast('当前范围暂无可练习题目');
      return;
    }
    const activeExcluded = scopePool.filter((q: any) => excludedSet.has(q.id)).map((q: any) => q.id);
    const session = buildPracticeSession(
      pool.map((q: any) => q.id),
      {
        order,
        batchSize: count,
        mode: order,
        scope: {
          origin: 'compose',
          subjectId,
          chapterIds: selectedChapterIds,
          type: typeFilter || undefined,
          search: searchQuery || undefined,
          status: statusFilter || undefined,
          ...(activeExcluded.length ? { excludedIds: activeExcluded } : {}),
          order,
          batchSize: count,
        },
        title: `${subject?.name || ''} · 自定义组题`,
      },
    );
    if (session) {
      if (isRandomPracticeSession(session)) {
        stashRandomPracticeSession(session);
        navigate('#/practice?session=random');
      } else {
        updateStudyState(prev => ({ ...prev, practice: session }), { immediate: true });
        navigate('#/practice?session=1');
      }
    }
  };

  const applyCustomCount = () => {
    const n = Math.floor(Number(customInput));
    if (!Number.isSafeInteger(n) || n < 1) {
      showToast('请输入大于 0 的整数题量');
      return;
    }
    updateComposeQuery({ count: Math.min(n, Math.max(1, pool.length || n)), page: 1 });
  };

  const toggleExpandChapter = (chapterId: string) => {
    setExpandedChapters(prev =>
      prev.includes(chapterId) ? prev.filter(id => id !== chapterId) : [...prev, chapterId],
    );
  };

  const handlePracticeSingle = (q: any) => {
    const qTb = questionTextbookId(q, bankIndex);
    navigate(
      buildPracticePath({
        subjectId: q.subjectId || subjectId,
        textbookId: qTb,
        focusedChapterId: q.chapterId,
        focusedQuestionId: q.id,
      }),
    );
  };

  const resumableSession = isValidPracticeSession(state.practice, bank)
    ? (state.practice as PracticeSession)
    : null;

  const renderChapterGrid = (chaptersToRender: any[]) => {
    const cols = splitIntoColumns(chaptersToRender, chapterCols);
    return (
      <div
        class={`grid items-start gap-2 ${
          chapterCols === 3 ? 'grid-cols-3' : chapterCols === 2 ? 'grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {cols.map((colItems, colIdx) => (
          <div key={colIdx} class="flex min-w-0 flex-col gap-2">
            {colItems.map((ch: any) => {
              const selState = chapterSelectionState(allChapters, selectedChapterIds, ch.id);
              const children = allChapters.filter((c: any) => c.parentId === ch.id);
              const qCount = bankIndex.chapterQuestions?.get(subjectId)?.get(ch.id)?.length ?? 0;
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
                        const nextIds = toggleChapterSelection(allChapters, selectedChapterIds, ch.id);
                        updateComposeQuery({ chapterIds: nextIds, page: 1 });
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
                          const subState = chapterSelectionState(allChapters, selectedChapterIds, sub.id);
                          const subCount = bankIndex.chapterQuestions?.get(subjectId)?.get(sub.id)?.length ?? 0;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              aria-pressed={subState === 'checked'}
                              onClick={() => {
                                const nextIds = toggleChapterSelection(allChapters, selectedChapterIds, sub.id);
                                updateComposeQuery({ chapterIds: nextIds, page: 1 });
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
    );
  };

  if (!bank.questions?.length) {
    return (
      <div class="space-y-4">
        <PageHeader title="自定义组题" subtitle="尚未加载题库" />
        <Card>
          <p class="text-[14px] text-on-surface-variant">题库索引暂未加载完成，请先返回概览或检查数据目录。</p>
          <div class="mt-4">
            <Button variant="filled" onClick={() => navigate('#/')}>
              返回概览
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="自定义组题"
        subtitle="跨章节或跨教材自由组合练习池"
        actions={
          <div class="flex flex-wrap items-center gap-2">
            <Button
              variant="outlined"
              size="sm"
              icon="play"
              onClick={() =>
                navigate(
                  buildPracticePath({
                    subjectId,
                    textbookId: multiTextbook ? defaultTextbookId : undefined,
                  }),
                )
              }
            >
              按目录刷题
            </Button>
            {resumableSession && (
              <Button
                variant="tonal"
                size="sm"
                icon="play"
                onClick={() => navigate('#/practice?session=1')}
              >
                继续上次练习（第 {resumableSession.index + 1}/{resumableSession.questionIds.length} 题）
              </Button>
            )}
          </div>
        }
      />

      <Card tone="low" padding="lg" class="space-y-5" aria-label="自定义组题配置">
        {/* Step 1: Subject & Grouped Multi-Textbook Chapter Scope */}
        <div class="space-y-3.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="flex items-center gap-2 text-[15px] font-semibold text-on-surface">
              <span class="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[12px] font-bold text-on-primary">
                1
              </span>
              选择科目与章节范围
            </h2>
            <Chip wrap tone={selectedChapterIds.length ? 'primary' : 'neutral'}>{effectiveScopeSummary}</Chip>
          </div>

          <div class="flex flex-wrap gap-2" role="group" aria-label="选择科目">
            {subjects.map((s: any) => {
              const active = s.id === subjectId;
              const sCount = bankIndex.subjectQuestions?.get(s.id)?.length ?? 0;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setActiveSubject(s.id);
                    setExpandedChapters([]);
                    updateComposeQuery({ subjectId: s.id, page: 1 });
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

          {/* Subject-level Select All */}
          <div class="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-on-surface-variant">
            <label class="inline-flex items-center gap-2 font-medium text-on-surface cursor-pointer select-none">
              <input
                ref={subjectSelectAllRef}
                type="checkbox"
                checked={allSubjectSelected}
                aria-label="全选本科目章节"
                onChange={() =>
                  updateComposeQuery({
                    chapterIds: allSubjectSelected ? [] : allSubjectTopIds,
                    page: 1,
                  })
                }
                class="h-4 w-4 rounded accent-primary cursor-pointer"
              />
              <span>
                {multiTextbook
                  ? allSubjectSelected
                    ? '全选本科目全部教材（已全选）'
                    : noneSelected
                      ? '全选本科目全部教材（未选）'
                      : '全选本科目全部教材（部分已选）'
                  : allSubjectSelected
                    ? '全选章节（已全选）'
                    : noneSelected
                      ? '全选章节（未选）'
                      : '全选章节（部分已选）'}
              </span>
            </label>
          </div>

          {/* Single-textbook direct grid OR Multi-textbook grouped sections */}
          {!multiTextbook ? (
            renderChapterGrid(allSubjectTopChapters)
          ) : (
            <div class="space-y-4">
              {textbooks.map(tb => {
                const tbTopChapters = allSubjectTopChapters.filter(
                  (ch: any) => chapterTextbookId(ch) === tb.id,
                );
                const tbTopIds = tbTopChapters.map((ch: any) => ch.id);
                const tbAllChecked =
                  tbTopIds.length > 0 &&
                  tbTopIds.every(id => chapterSelectionState(allChapters, selectedChapterIds, id) === 'checked');
                const tbSomeChecked =
                  !tbAllChecked &&
                  tbTopIds.some(id => chapterSelectionState(allChapters, selectedChapterIds, id) !== 'unchecked');
                const tbCount = (bankIndex.subjectQuestions?.get(subjectId) ?? []).filter(
                  (q: any) => questionTextbookId(q, bankIndex) === tb.id,
                ).length;

                return (
                  <div
                    key={tb.id}
                    class="rounded-2xl border border-outline-variant/60 bg-surface-lowest/60 p-3.5 space-y-3"
                  >
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <label class="inline-flex items-center gap-2 font-semibold text-[13.5px] text-on-surface cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={tbAllChecked}
                          ref={el => {
                            if (el) el.indeterminate = tbSomeChecked;
                          }}
                          aria-label={`全选教材 ${tb.name}`}
                          onChange={() => {
                            const nextIds = toggleTextbookChapters(allChapters, selectedChapterIds, tbTopIds);
                            updateComposeQuery({ chapterIds: nextIds, page: 1 });
                          }}
                          class="h-4 w-4 rounded accent-primary cursor-pointer"
                        />
                        <span>{tb.name}</span>
                        {tb.school && (
                          <span class="rounded bg-surface-container px-1.5 py-0.5 text-[10.5px] font-medium text-on-surface-variant">
                            {getSchoolLabel(tb.school)}
                          </span>
                        )}
                      </label>
                      <span class="text-[12px] text-on-surface-variant tabular-nums">
                        {tbTopChapters.length} 章 · {tbCount.toLocaleString()} 题
                      </span>
                    </div>
                    {renderChapterGrid(tbTopChapters)}
                  </div>
                );
              })}
            </div>
          )}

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
                      value={typeFilter}
                      onChange={e => updateComposeQuery({ type: (e.target as HTMLSelectElement).value, page: 1 })}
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
                      value={statusFilter}
                      onChange={e =>
                        updateComposeQuery({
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
                      updateComposeQuery({ search: searchDraft.trim(), page: 1 });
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
                          updateComposeQuery({ type: '', status: '', search: '', page: 1 });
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
              <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="组题题量">
                <span class="mr-1 text-[12.5px] text-on-surface-variant">题量</span>
                {PRACTICE_BATCH_PRESETS.map(n => {
                  const active = !customOpen && count === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setCustomOpen(false);
                        updateComposeQuery({ count: n });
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

              <div class="flex items-center gap-2">
                <span class="text-[12.5px] text-on-surface-variant">顺序</span>
                <SegmentedButton<PracticeOrder>
                  ariaLabel="出题顺序"
                  value={order}
                  onChange={next => updateComposeQuery({ order: next })}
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

      {/* Pool Preview Header */}
      <div class="flex flex-wrap items-center justify-between gap-2 text-[13px] text-on-surface-variant tabular-nums">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-medium text-on-surface">题池预览</span>
          {pool.length > 0 && (
            <span class="text-[12px]">
              （已纳入 {pool.length.toLocaleString()} 题
              {poolCounts.scorable !== undefined && poolCounts.scorable !== pool.length
                ? ` · 可评分 ${poolCounts.scorable}`
                : ''}
              ）
            </span>
          )}
          {excludedInScopeCount > 0 && (
            <>
              <Chip tone="warning">已手工减除 {excludedInScopeCount} 题</Chip>
              <Button variant="text" size="sm" onClick={clearExcluded}>
                恢复全部
              </Button>
            </>
          )}
        </div>
        <span>
          {scopePool.length > 0
            ? `第 ${offset + 1}–${offset + pageRows.length} 题 · 共 ${scopePool.length.toLocaleString()} 题`
            : '共 0 题'}
        </span>
      </div>

      {/* Pool Question List with manual exclusion checkboxes */}
      {scopePool.length === 0 ? (
        <Card class="py-10 text-center space-y-3">
          <p class="text-[14px] text-on-surface-variant">
            {noneSelected
              ? '未选择章节，请勾选上方章节或勾选「全选本科目」。'
              : '没有符合当前条件的题目。'}
          </p>
          <Button
            variant="outlined"
            size="sm"
            onClick={() => {
              setSearchDraft('');
              updateComposeQuery({
                chapterIds: noneSelected ? allSubjectTopIds : selectedChapterIds,
                type: '',
                status: '',
                search: '',
                page: 1,
              });
            }}
          >
            {noneSelected ? '全选本科目' : '清除筛选条件'}
          </Button>
        </Card>
      ) : (
        <Card padding="none" class="overflow-visible">
          <div ref={listRef} class="divide-y divide-outline-variant/50">
            {pageRows.map((q: any, i: number) => {
              const chapterName = bankIndex.chapters.get(q.subjectId)?.get(q.chapterId)?.name || '';
              const qTbId = questionTextbookId(q, bankIndex);
              const qTbName = multiTextbook ? textbookMap.get(qTbId)?.shortName || textbookMap.get(qTbId)?.name || '' : '';
              const latest = attemptIndex.latest.get(q.id);
              const isExcluded = excludedSet.has(q.id);
              const isFav = favSet.has(q.id);
              const qLabel = q.sourceLabel || q.id;
              const excerpt = questionExcerpt(q, 200);
              const excerptHtml = highlightedText(excerpt || '本题包含题图，可打开预览查看。', searchQuery);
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
                      aria-label={isExcluded ? `恢复 ${qLabel} 到本次练习` : `从本次练习减除 ${qLabel}`}
                      onChange={() => toggleExclude(q.id)}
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
                      {qLabel}
                    </button>

                    <div
                      class="rich-content rich-excerpt text-[13.5px] leading-relaxed text-on-surface-variant line-clamp-2 overflow-hidden"
                      dangerouslySetInnerHTML={{ __html: excerptHtml }}
                    />

                    <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {isExcluded && <Chip tone="warning">已减除</Chip>}
                      {qTbName && <Chip tone="primary">{qTbName}</Chip>}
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
                      onClick={() => handlePracticeSingle(q)}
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
                  onClick={() => updateComposeQuery({ page: currentPage - 1 })}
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
                    onClick={() => updateComposeQuery({ page: p })}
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
                  onClick={() => updateComposeQuery({ page: currentPage + 1 })}
                >
                  下一页
                </Button>
              )}
            </nav>
          )}
        </Card>
      )}

      <QuestionPreviewDialog
        bank={bank}
        questionMeta={previewMeta}
        isFavorite={Boolean(previewMeta && favSet.has(previewMeta.id))}
        onClose={() => setPreviewMeta(null)}
        onToggleFavorite={toggleQuestionFavorite}
        onPracticeSingle={handlePracticeSingle}
      />
    </div>
  );
}
