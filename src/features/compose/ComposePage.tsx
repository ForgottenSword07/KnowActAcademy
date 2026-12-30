import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  chapterTextbookId,
  getBankIndex,
  hasMultipleTextbooks,
  questionTextbookId,
  resolveActiveTextbookId,
  resolveSubjectTextbooks,
  subjectSymbol,
  topLevelChapters,
} from '@/domain/bank';
import { getSchoolLabel } from '@/domain/schools';
import {
  PRACTICE_BATCH_PRESETS,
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
import { normalizeTimeLimitMinutes } from '@/domain/practice-options';
import {
  Button,
  Card,
  Chip,
  Collapse,
  PageHeader,
  PracticeSettingsControls,
  SegmentedButton,
} from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { setActiveSubject, showToast, updateStudyState, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';
import ComposeSessionView from './ComposeSessionView';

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
  const typeFilter = query.get('type') || '';
  const rawStatus = query.get('status') || '';
  const statusFilter: PracticeStatusFilter =
    rawStatus === 'unseen' || rawStatus === 'unmastered' || rawStatus === 'fragile' ? rawStatus : '';
  const searchQuery = query.get('q') || '';
  const timeLimitMinutes = normalizeTimeLimitMinutes(query.get('minutes'));
  const aiDisabled = query.get('ai') === 'off';
  const sessionParam = query.get('session') || '';

  const [randomSession, setRandomSession] = useState<PracticeSession | null>(null);
  const savedSession = useMemo(
    () =>
      isValidPracticeSession(state.composeSession, bank)
        ? (state.composeSession as PracticeSession)
        : null,
    [state.composeSession, bank],
  );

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

  const updateComposeQuery = (
    patch: Partial<{
      subjectId: string;
      chapterIds: string[];
      count: number;
      order: PracticeOrder;
      type: string;
      status: PracticeStatusFilter;
      search: string;
      timeLimitMinutes: number | null;
      aiDisabled: boolean;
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
      type: patch.type ?? typeFilter,
      status: patch.status ?? statusFilter,
      search: patch.search ?? searchQuery,
      timeLimitMinutes: 'timeLimitMinutes' in patch ? patch.timeLimitMinutes : timeLimitMinutes,
      aiDisabled: patch.aiDisabled ?? aiDisabled,
    });
    navigate(nextHash);
  };

  const pool = useMemo(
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

  const buildCurrentComposeHash = () =>
    buildComposeHash({
      subjectId,
      chapterIds: selectedChapterIds,
      allTopChapterIds: allSubjectTopIds,
      count,
      order,
      type: typeFilter,
      status: statusFilter,
      search: searchQuery,
      timeLimitMinutes: timeLimitMinutes ?? null,
      aiDisabled,
    });

  const withSessionParam = (hash: string, kind: '1' | 'random') =>
    `${hash}${hash.includes('?') ? '&' : '?'}session=${kind}`;

  const buildExitHash = (session: PracticeSession) => {
    const scope = session.scope;
    const scopeSubjectId = scope?.subjectId || subjectId;
    const scopeSubject = subjects.find((s: any) => s.id === scopeSubjectId);
    return buildComposeHash({
      subjectId: scopeSubjectId,
      chapterIds: scope?.chapterIds,
      allTopChapterIds: topLevelChapters(scopeSubject).map((c: any) => c.id),
      count: scope?.batchSize,
      order: scope?.order,
      type: scope?.type,
      status: scope?.status,
      search: scope?.search,
      timeLimitMinutes: scope?.timeLimitMinutes ?? null,
      aiDisabled: Boolean(scope?.aiDisabled),
    });
  };

  const handleStartConfigured = () => {
    if (!pool.length) {
      showToast('当前范围暂无可练习题目');
      return;
    }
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
          order,
          batchSize: count,
          ...(timeLimitMinutes ? { timeLimitMinutes } : {}),
          ...(aiDisabled ? { aiDisabled: true } : {}),
        },
        title: `${subject?.name || ''} · 自定义组题`,
      },
    );
    if (!session) return;
    const random = isRandomPracticeSession(session);
    if (random) {
      setRandomSession(session);
    } else {
      updateStudyState(prev => ({ ...prev, composeSession: session }), { immediate: true });
    }
    navigate(withSessionParam(buildCurrentComposeHash(), random ? 'random' : '1'));
  };

  const applyCustomCount = () => {
    const n = Math.floor(Number(customInput));
    if (!Number.isSafeInteger(n) || n < 1) {
      showToast('请输入大于 0 的整数题量');
      return;
    }
    updateComposeQuery({ count: Math.min(n, Math.max(1, pool.length || n)) });
  };

  const toggleExpandChapter = (chapterId: string) => {
    setExpandedChapters(prev =>
      prev.includes(chapterId) ? prev.filter(id => id !== chapterId) : [...prev, chapterId],
    );
  };

  const resumableSession = savedSession;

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
                        updateComposeQuery({ chapterIds: nextIds });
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
                                updateComposeQuery({ chapterIds: nextIds });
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

  if (sessionParam === 'random' && randomSession) {
    return (
      <ComposeSessionView
        bank={bank}
        state={state}
        session={randomSession}
        onUpdateSession={updater => setRandomSession(prev => (prev ? updater(prev) : prev))}
        onReplaceSession={next => setRandomSession(next)}
        onExit={() => {
          const href = buildExitHash(randomSession);
          setRandomSession(null);
          navigate(href);
        }}
        navigate={navigate}
      />
    );
  }

  if (sessionParam === '1' && savedSession) {
    return (
      <ComposeSessionView
        bank={bank}
        state={state}
        session={savedSession}
        onUpdateSession={(updater, immediate = false) => {
          updateStudyState(
            prev => {
              if (!prev.composeSession) return prev;
              return { ...prev, composeSession: updater(prev.composeSession as PracticeSession) };
            },
            { immediate },
          );
        }}
        onReplaceSession={next => {
          updateStudyState(prev => ({ ...prev, composeSession: next }), { immediate: true });
        }}
        onExit={() => navigate(buildExitHash(savedSession))}
        navigate={navigate}
      />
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
                onClick={() =>
                  navigate(withSessionParam(buildCurrentComposeHash(), '1'))
                }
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
                    updateComposeQuery({ subjectId: s.id });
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
                            updateComposeQuery({ chapterIds: nextIds });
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
                      onChange={e => updateComposeQuery({ type: (e.target as HTMLSelectElement).value })}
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
                      updateComposeQuery({ search: searchDraft.trim() });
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
                          updateComposeQuery({ type: '', status: '', search: '' });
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

            <PracticeSettingsControls
              timeLimitMinutes={timeLimitMinutes}
              onTimeLimitChange={next => updateComposeQuery({ timeLimitMinutes: next ?? null })}
              aiDisabled={aiDisabled}
              onAiDisabledChange={next => updateComposeQuery({ aiDisabled: next })}
            />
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

    </div>
  );
}
