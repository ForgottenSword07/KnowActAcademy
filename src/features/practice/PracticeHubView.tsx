import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  chaptersForTextbook,
  getAttemptIndex,
  getBankIndex,
  hasMultipleTextbooks,
  highlightedText,
  questionExcerpt,
  questionTextbookId,
  resolveSubjectTextbooks,
  subjectSymbol,
  topLevelChapters,
} from '@/domain/bank';
import { getSchoolLabel } from '@/domain/schools';
import {
  PRACTICE_PAGE_SIZE,
  QUESTION_TYPE_LABELS,
  buildComposeHash,
  buildPracticePath,
  buildPracticeSession,
  resolvePracticePool,
  type ParsedPracticeQuery,
  type PracticeOrder,
  type PracticeSession,
  type PracticeStatusFilter,
} from '@/domain/practice';
import { loadMath, renderMathIn } from '@/infra/resources';
import { useAiStatus } from '@/infra/ai-config';
import {
  Button,
  Card,
  Chip,
  Collapse,
  IconButton,
  LinearProgress,
  PageHeader,
  Tooltip,
  questionTypeChipTone,
} from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { setActiveSubject, showToast, toggleQuestionFavorite, updateStudyState } from '@/state/store';
import { PracticeBreadcrumb } from './PracticeBreadcrumb';
import { QuestionPreviewDialog } from './QuestionPreviewDialog';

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

interface PracticeHubViewProps {
  bank: any;
  state: any;
  parsedQuery: ParsedPracticeQuery;
  resumableSession: PracticeSession | null;
  navigate: (href: string) => void;
  onStartSession: (session: PracticeSession) => void;
}

export default function PracticeHubView({
  bank,
  state,
  parsedQuery,
  resumableSession,
  navigate,
  onStartSession,
}: PracticeHubViewProps) {
  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);
  const attemptIndex = useMemo(() => getAttemptIndex(state, bank), [state, bank]);
  const favSet = useMemo(() => new Set<string>(state.favorites ?? []), [state.favorites]);
  const aiStatus = useAiStatus();
  const chapterCols = useResponsiveColumns();

  const subject = useMemo(
    () => bank.subjects?.find((s: any) => s.id === parsedQuery.subjectId) ?? bank.subjects?.[0],
    [bank.subjects, parsedQuery.subjectId],
  );
  const subjectId = subject?.id || '';
  const textbooks = useMemo(() => resolveSubjectTextbooks(subject), [subject]);
  const multiTextbook = hasMultipleTextbooks(subject);
  const activeTextbookId = parsedQuery.textbookId;
  const activeTextbook = useMemo(
    () => textbooks.find(tb => tb.id === activeTextbookId) ?? textbooks[0],
    [textbooks, activeTextbookId],
  );

  const tbChapters = useMemo<any[]>(
    () => chaptersForTextbook(subject, activeTextbookId),
    [subject, activeTextbookId],
  );
  const topChapters = useMemo(
    () => topLevelChapters(subject, activeTextbookId),
    [subject, activeTextbookId],
  );
  const focusedChapter = useMemo(
    () =>
      parsedQuery.focusedChapterId
        ? (subject?.chapters ?? []).find((c: any) => c.id === parsedQuery.focusedChapterId) ?? null
        : null,
    [subject?.chapters, parsedQuery.focusedChapterId],
  );

  const topChapterColumns = useMemo(() => {
    const cols: Array<any[]> = Array.from({ length: chapterCols }, () => []);
    topChapters.forEach((ch: any, idx: number) => cols[idx % chapterCols].push(ch));
    return cols;
  }, [topChapters, chapterCols]);

  const [expandedChapters, setExpandedChapters] = useState<string[]>([]);
  const [searchDraft, setSearchDraft] = useState<string>(parsedQuery.search);
  const [previewMeta, setPreviewMeta] = useState<any>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSearchDraft(parsedQuery.search);
  }, [parsedQuery.search]);

  const textbookQuestionCount = useMemo(() => {
    const allSubjQs = bankIndex.subjectQuestions?.get(subjectId) ?? [];
    if (!multiTextbook) return allSubjQs.length;
    return allSubjQs.filter((q: any) => questionTextbookId(q, bankIndex) === activeTextbookId).length;
  }, [bankIndex, subjectId, multiTextbook, activeTextbookId]);

  const startPracticeFromScope = (
    chapterIds: string[],
    order: PracticeOrder,
    title: string,
  ) => {
    const pool = resolvePracticePool(
      bank,
      state,
      {
        subjectId,
        textbookId: activeTextbookId,
        chapterIds,
        type: focusedChapter ? parsedQuery.type : undefined,
        status: focusedChapter ? parsedQuery.status : undefined,
        search: focusedChapter ? parsedQuery.search : undefined,
      },
      { applyExclusions: false },
    );
    if (!pool.length) {
      showToast('当前范围暂无可练习题目');
      return;
    }
    const session = buildPracticeSession(
      pool.map((q: any) => q.id),
      {
        order,
        batchSize: 0,
        mode: order,
        scope: {
          origin: 'practice',
          subjectId,
          textbookId: activeTextbookId,
          chapterIds,
          order,
          batchSize: 0,
          ...(focusedChapter && parsedQuery.type ? { type: parsedQuery.type } : {}),
          ...(focusedChapter && parsedQuery.status ? { status: parsedQuery.status } : {}),
          ...(focusedChapter && parsedQuery.search ? { search: parsedQuery.search } : {}),
        },
        title,
      },
    );
    if (session) onStartSession(session);
  };

  // Level 3: Focused chapter question list
  const chapterPool = useMemo(() => {
    if (!focusedChapter) return [];
    return resolvePracticePool(
      bank,
      state,
      {
        subjectId,
        textbookId: activeTextbookId,
        chapterIds: [focusedChapter.id],
        type: parsedQuery.type,
        status: parsedQuery.status,
        search: parsedQuery.search,
      },
      { applyExclusions: false },
    );
  }, [bank, state, focusedChapter, subjectId, activeTextbookId, parsedQuery.type, parsedQuery.status, parsedQuery.search]);

  const availableTypes = useMemo(() => {
    if (!focusedChapter) return [];
    const set = new Set<string>();
    for (const q of bankIndex.chapterQuestions?.get(subjectId)?.get(focusedChapter.id) ?? []) {
      if (q.type) set.add(q.type);
    }
    if (parsedQuery.type) set.add(parsedQuery.type);
    return ['single', 'multiple', 'boolean', 'fill', 'solution'].filter(t => set.has(t));
  }, [bankIndex, focusedChapter, subjectId, parsedQuery.type]);

  const totalPages = Math.max(1, Math.ceil(chapterPool.length / PRACTICE_PAGE_SIZE));
  const currentPage = Math.max(1, Math.min(totalPages, parsedQuery.page));
  const offset = (currentPage - 1) * PRACTICE_PAGE_SIZE;
  const pageRows = useMemo(
    () => chapterPool.slice(offset, offset + PRACTICE_PAGE_SIZE),
    [chapterPool, offset],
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
    if (!el || !focusedChapter || !pageRows.length) return;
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
  }, [focusedChapter, pageRows, parsedQuery.search]);

  const updateChapterFilter = (
    patch: Partial<{ type: string; status: PracticeStatusFilter; search: string; page: number }>,
  ) => {
    if (!focusedChapter) return;
    navigate(
      buildPracticePath({
        subjectId,
        textbookId: activeTextbookId,
        focusedChapterId: focusedChapter.id,
        type: patch.type ?? parsedQuery.type,
        status: patch.status ?? parsedQuery.status,
        search: patch.search ?? parsedQuery.search,
        page: patch.page ?? parsedQuery.page,
      }),
    );
  };

  const handleOpenQuestion = (q: any) => {
    navigate(
      buildPracticePath({
        subjectId: q.subjectId || subjectId,
        textbookId: activeTextbookId,
        focusedChapterId: q.chapterId,
        focusedQuestionId: q.id,
      }),
    );
  };

  const toggleExpandChapter = (chapterId: string) => {
    setExpandedChapters(prev =>
      prev.includes(chapterId) ? prev.filter(id => id !== chapterId) : [...prev, chapterId],
    );
  };

  // Sibling / child subsection navigation for Level 3
  const childSubsections = focusedChapter
    ? tbChapters.filter((c: any) => c.parentId === focusedChapter.id)
    : [];
  const parentChapter = focusedChapter?.parentId
    ? tbChapters.find((c: any) => c.id === focusedChapter.parentId) ?? null
    : null;
  const hasFilter = Boolean(parsedQuery.type || parsedQuery.status || parsedQuery.search);

  return (
    <div class="space-y-5 md-enter">
      <PracticeBreadcrumb
        subject={subject}
        textbookId={activeTextbookId}
        focusedChapter={focusedChapter}
        navigate={navigate}
      />

      <PageHeader
        title="刷题练习"
        actions={
          <div class="flex flex-wrap items-center gap-2">
            <Button
              variant="tonal"
              size="sm"
              icon="tune"
              onClick={() =>
                navigate(
                  buildComposeHash({
                    subjectId,
                    chapterIds: focusedChapter ? [focusedChapter.id] : undefined,
                  }),
                )
              }
            >
              自定义组题
            </Button>
            {aiStatus.ready && (
              <Button
                variant="outlined"
                size="sm"
                icon="sparkle"
                onClick={() => {
                  const params = new URLSearchParams();
                  if (subjectId) params.set('subject', subjectId);
                  if (focusedChapter?.id) params.set('chapter', focusedChapter.id);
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

      {/* Subject & Textbook Navigation Bar */}
      <div class="space-y-3">
        <div class="flex flex-wrap gap-2" role="group" aria-label="选择科目">
          {(bank.subjects ?? []).map((s: any) => {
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
                  navigate(buildPracticePath({ subjectId: s.id }));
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
          <div class="flex flex-wrap items-center gap-2" role="group" aria-label="选择教材">
            <span class="text-[12px] font-medium text-on-surface-variant">教材</span>
            {textbooks.map(tb => {
              const tbActive = tb.id === activeTextbookId;
              const tbCount = (bankIndex.subjectQuestions?.get(subjectId) ?? []).filter(
                (q: any) => questionTextbookId(q, bankIndex) === tb.id,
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
                            [subjectId]: tb.id,
                          },
                        },
                      }),
                      { immediate: true },
                    );
                    setExpandedChapters([]);
                    navigate(buildPracticePath({ subjectId, textbookId: tb.id }));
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
      </div>

      {/* Level 1 & 2: Textbook Chapter Directory */}
      {!focusedChapter ? (
        <div class="space-y-4">
          <Card tone="low" class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0 space-y-0.5">
              <div class="text-[15px] font-semibold text-on-surface">
                {subject?.name} · {activeTextbook?.name}
              </div>
              <div class="text-[12.5px] text-on-surface-variant tabular-nums">
                {topChapters.length} 个大章 · 共 {textbookQuestionCount.toLocaleString()} 题
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <Button
                variant="tonal"
                size="sm"
                icon="formatListNumbered"
                onClick={() =>
                  startPracticeFromScope(
                    topChapters.map((c: any) => c.id),
                    'sequential',
                    `${subject?.name || ''} · ${activeTextbook?.name || ''}`,
                  )
                }
              >
                顺序刷本教材
              </Button>
              <Button
                variant="outlined"
                size="sm"
                icon="shuffle"
                onClick={() =>
                  startPracticeFromScope(
                    topChapters.map((c: any) => c.id),
                    'random',
                    `${subject?.name || ''} · ${activeTextbook?.name || ''}`,
                  )
                }
              >
                随机刷本教材
              </Button>
            </div>
          </Card>

          <div
            class={`grid items-start gap-2.5 ${
              chapterCols === 3 ? 'grid-cols-3' : chapterCols === 2 ? 'grid-cols-2' : 'grid-cols-1'
            }`}
          >
            {topChapterColumns.map((colItems, colIdx) => (
              <div key={colIdx} class="flex min-w-0 flex-col gap-2.5">
                {colItems.map((ch: any) => {
                  const chQuestions = bankIndex.chapterQuestions?.get(subjectId)?.get(ch.id) ?? [];
                  const qCount = chQuestions.length;
                  const doneCount = chQuestions.filter((q: any) => attemptIndex.latest.has(q.id)).length;
                  const pct = qCount > 0 ? Math.round((doneCount / qCount) * 100) : 0;
                  const children = tbChapters.filter((c: any) => c.parentId === ch.id);
                  const isExpanded = expandedChapters.includes(ch.id);

                  return (
                    <div
                      key={ch.id}
                      class="min-w-0 rounded-2xl border border-outline-variant/60 bg-surface-lowest transition-colors hover:border-primary/45"
                    >
                      <div class="flex min-w-0 items-center gap-2 px-3.5 py-3">
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              buildPracticePath({
                                subjectId,
                                textbookId: activeTextbookId,
                                focusedChapterId: ch.id,
                              }),
                            )
                          }
                          class="flex min-w-0 flex-1 flex-col gap-1 text-left cursor-pointer group"
                        >
                          <span
                            title={ch.name}
                            class={`text-[13.5px] font-medium text-on-surface group-hover:text-primary transition-colors ${
                              isExpanded ? 'whitespace-normal break-words leading-snug' : 'truncate'
                            }`}
                          >
                            {ch.name}
                          </span>
                          <span class="text-[11.5px] text-on-surface-variant tabular-nums">
                            {qCount.toLocaleString()} 题
                            {doneCount > 0 ? ` · 已练 ${doneCount}（${pct}%）` : ''}
                          </span>
                          {doneCount > 0 && (
                            <div class="mt-0.5">
                              <LinearProgress value={pct} max={100} label={`${ch.name} 练习进度`} />
                            </div>
                          )}
                        </button>
                        <IconButton
                          icon="playArrow"
                          label={`刷${ch.name}`}
                          variant="tonal"
                          size={16}
                          class="shrink-0 !h-8 !w-8"
                          onClick={() =>
                            startPracticeFromScope(
                              [ch.id],
                              'sequential',
                              `${subject?.name || ''} · ${ch.name}`,
                            )
                          }
                        />
                        {children.length > 0 && (
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            aria-label={`${isExpanded ? '收起' : '展开'}${ch.name}的小节`}
                            onClick={() => toggleExpandChapter(ch.id)}
                            class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container cursor-pointer"
                          >
                            <Icon
                              name="chevronDown"
                              size={16}
                              class={`md-chevron ${isExpanded ? 'rotate-180' : ''}`}
                            />
                          </button>
                        )}
                      </div>

                      {children.length > 0 && (
                        <Collapse open={isExpanded} lazy>
                          <div class="flex flex-wrap gap-1.5 border-t border-outline-variant/40 px-3.5 py-2.5">
                            {children.map((sub: any) => {
                              const subCount = bankIndex.chapterQuestions?.get(subjectId)?.get(sub.id)?.length ?? 0;
                              return (
                                <button
                                  key={sub.id}
                                  type="button"
                                  onClick={() =>
                                    navigate(
                                      buildPracticePath({
                                        subjectId,
                                        textbookId: activeTextbookId,
                                        focusedChapterId: sub.id,
                                      }),
                                    )
                                  }
                                  class="inline-flex max-w-full items-center gap-1 rounded-full border border-outline-variant/60 bg-surface-low px-2.5 py-1 text-left text-[11.5px] text-on-surface-variant hover:bg-surface-container hover:text-on-surface cursor-pointer"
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
      ) : (
        /* Level 3: Focused Chapter Header & Paginated Question List */
        <div class="space-y-4">
          <Card tone="low" class="space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex min-w-0 items-center gap-2.5">
                <IconButton
                  icon="arrowLeft"
                  label={parentChapter ? `返回${parentChapter.name}` : '返回教材目录'}
                  size={18}
                  class="!h-9 !w-9 shrink-0"
                  onClick={() =>
                    navigate(
                      parentChapter
                        ? buildPracticePath({
                            subjectId,
                            textbookId: activeTextbookId,
                            focusedChapterId: parentChapter.id,
                          })
                        : buildPracticePath({
                            subjectId,
                            textbookId: activeTextbookId,
                          }),
                    )
                  }
                />
                <div class="min-w-0">
                  <div class="truncate text-[15px] font-semibold text-on-surface">{focusedChapter.name}</div>
                  <div class="text-[12px] text-on-surface-variant tabular-nums">
                    共 {chapterPool.length.toLocaleString()} 题
                    {hasFilter ? '（已筛选）' : ''}
                  </div>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <Button
                  variant="filled"
                  size="sm"
                  icon="formatListNumbered"
                  disabled={chapterPool.length === 0}
                  onClick={() =>
                    startPracticeFromScope(
                      [focusedChapter.id],
                      'sequential',
                      `${subject?.name || ''} · ${focusedChapter.name}`,
                    )
                  }
                >
                  顺序刷本章
                </Button>
                <Button
                  variant="outlined"
                  size="sm"
                  icon="shuffle"
                  disabled={chapterPool.length === 0}
                  onClick={() =>
                    startPracticeFromScope(
                      [focusedChapter.id],
                      'random',
                      `${subject?.name || ''} · ${focusedChapter.name}`,
                    )
                  }
                >
                  随机刷本章
                </Button>
              </div>
            </div>

            {childSubsections.length > 0 && (
              <div class="flex flex-wrap gap-1.5 border-t border-outline-variant/40 pt-3">
                {childSubsections.map((sub: any) => {
                  const subCount = bankIndex.chapterQuestions?.get(subjectId)?.get(sub.id)?.length ?? 0;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() =>
                        navigate(
                          buildPracticePath({
                            subjectId,
                            textbookId: activeTextbookId,
                            focusedChapterId: sub.id,
                          }),
                        )
                      }
                      class="inline-flex max-w-full items-center gap-1 rounded-full border border-outline-variant/60 bg-surface-lowest px-2.5 py-1 text-left text-[11.5px] text-on-surface-variant hover:bg-surface-container hover:text-on-surface cursor-pointer"
                    >
                      <span class="break-words">{sub.name}</span>
                      <span class="shrink-0 opacity-70 tabular-nums">{subCount}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Compact Chapter-Local Filter Bar */}
          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-[150px_160px_1fr]">
            <select
              aria-label="筛选题型"
              value={parsedQuery.type}
              onChange={e => updateChapterFilter({ type: (e.target as HTMLSelectElement).value, page: 1 })}
              class="h-9 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
            >
              <option value="">全部题型</option>
              {availableTypes.map(t => (
                <option key={t} value={t}>
                  {QUESTION_TYPE_LABELS[t] || t}
                </option>
              ))}
            </select>

            <select
              aria-label="筛选练习状态"
              value={parsedQuery.status}
              onChange={e =>
                updateChapterFilter({
                  status: (e.target as HTMLSelectElement).value as PracticeStatusFilter,
                  page: 1,
                })
              }
              class="h-9 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
            >
              <option value="">全部题目</option>
              <option value="unseen">只看未做题</option>
              <option value="unmastered">只看未掌握题</option>
              <option value="fragile">最近答错或拿不准</option>
            </select>

            <form
              class="flex gap-1.5"
              onSubmit={e => {
                e.preventDefault();
                updateChapterFilter({ search: searchDraft.trim(), page: 1 });
              }}
            >
              <input
                type="search"
                aria-label="在本章内搜索题目"
                value={searchDraft}
                placeholder="在本章内搜索题干、编号或知识点"
                onInput={e => setSearchDraft((e.target as HTMLInputElement).value)}
                class="h-9 min-w-0 flex-1 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
              />
              <Button variant="tonal" size="sm" type="submit" class="h-9">
                搜索
              </Button>
              {hasFilter && (
                <Button
                  variant="text"
                  size="sm"
                  onClick={() => {
                    setSearchDraft('');
                    updateChapterFilter({ type: '', status: '', search: '', page: 1 });
                  }}
                >
                  清除
                </Button>
              )}
            </form>
          </div>

          {/* Question List (Clean rows -> Level 4 direct URL) */}
          {chapterPool.length === 0 ? (
            <Card class="py-10 text-center space-y-3">
              <p class="text-[14px] text-on-surface-variant">本章在当前筛选条件下暂无题目。</p>
              {hasFilter && (
                <Button
                  variant="outlined"
                  size="sm"
                  onClick={() => {
                    setSearchDraft('');
                    updateChapterFilter({ type: '', status: '', search: '', page: 1 });
                  }}
                >
                  清除筛选条件
                </Button>
              )}
            </Card>
          ) : (
            <Card padding="none" class="overflow-visible">
              <div ref={listRef} class="divide-y divide-outline-variant/50">
                {pageRows.map((q: any, i: number) => {
                  const subName =
                    q.chapterId !== focusedChapter.id
                      ? bankIndex.chapters.get(q.subjectId)?.get(q.chapterId)?.name || ''
                      : '';
                  const latest = attemptIndex.latest.get(q.id);
                  const isFav = favSet.has(q.id);
                  const qLabel = q.sourceLabel || q.id;
                  const excerpt = questionExcerpt(q, 200);
                  const excerptHtml = highlightedText(
                    excerpt || '本题包含题图，可打开预览查看。',
                    parsedQuery.search,
                  );
                  const seqNum = String(offset + i + 1).padStart(2, '0');

                  return (
                    <article
                      key={q.id}
                      data-question-id={q.id}
                      class="flex flex-col gap-3 px-4 py-3.5 first:rounded-t-2xl last:rounded-b-2xl sm:flex-row sm:items-start sm:gap-3.5 sm:px-5 hover:bg-surface-low/60 transition-colors"
                    >
                      <span class="shrink-0 pt-0.5 font-mono text-[12px] text-on-surface-variant tabular-nums">
                        {seqNum}
                      </span>

                      <div class="min-w-0 flex-1 space-y-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenQuestion(q)}
                          class="text-left text-[13.5px] font-semibold text-on-surface hover:text-primary transition-colors cursor-pointer"
                        >
                          {qLabel}
                        </button>

                        <div
                          class="rich-content rich-excerpt text-[13.5px] leading-relaxed text-on-surface-variant line-clamp-2 overflow-hidden"
                          dangerouslySetInnerHTML={{ __html: excerptHtml }}
                        />

                        <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
                          {subName && <Chip wrap>{subName}</Chip>}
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
                          label="作答"
                          variant="tonal"
                          size={18}
                          tooltipPlacement={i === 0 ? 'bottom' : 'top'}
                          class="!h-9 !w-9"
                          onClick={() => handleOpenQuestion(q)}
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
                      onClick={() => updateChapterFilter({ page: currentPage - 1 })}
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
                        onClick={() => updateChapterFilter({ page: p })}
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
                      onClick={() => updateChapterFilter({ page: currentPage + 1 })}
                    >
                      下一页
                    </Button>
                  )}
                </nav>
              )}
            </Card>
          )}
        </div>
      )}

      <QuestionPreviewDialog
        bank={bank}
        questionMeta={previewMeta}
        isFavorite={Boolean(previewMeta && favSet.has(previewMeta.id))}
        onClose={() => setPreviewMeta(null)}
        onToggleFavorite={toggleQuestionFavorite}
        onPracticeSingle={handleOpenQuestion}
      />
    </div>
  );
}
