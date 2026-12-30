import { Suspense, lazy } from 'preact/compat';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  finishExam,
  getBankIndex,
  hasMultipleTextbooks,
  resolveActiveTextbookId,
  resolveSubjectTextbooks,
  shuffle,
  topLevelChapters,
} from '@/domain/bank';
import { getSchoolLabel } from '@/domain/schools';
import {
  chapterPoolCounts,
  createAiExam,
  createStandardExam,
  examInkKey,
  examPoolSummary,
  finalizeAiExam,
  overrideExamQuestionResult,
  toChapterRefs,
  type CompactAiGrade,
  type FinalizedQuestionGradeInput,
} from '@/domain/exam';
import {
  gradeExamQuestionsWithAi,
  type AiExamGradingProgress,
  type AiExamItemProgress,
} from '@/infra/ai-exam-grader';
import { resolveModelTarget, useAiStatus } from '@/infra/ai-config';
import { Icon } from '@/design-system/Icon';
import { loadInk } from '@/infra/ink-store';
import { loadQuestionContent, loadedQuestion } from '@/infra/question-content';
import {
  Button,
  Card,
  Chip,
  ChoiceOptionList,
  Dialog,
  IconButton,
  LinearProgress,
  PageHeader,
  SegmentedButton,
  questionTypeChipTone,
} from '@/design-system/components';
import { RichHtml } from '@/features/practice/RichHtml';
import { SafeAiText, useKatexReady } from '@/features/practice/SafeAiText';
import { showToast, updateStudyState, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';

const HandwritingPad = lazy(() => import('@/features/practice/HandwritingPad'));

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const AI_COUNT_PRESETS = [1, 2, 3, 5, 8, 10, 15, 20];

const QUESTION_TYPE_LABELS: Record<string, string> = {
  single: '单选题',
  multiple: '多选题',
  boolean: '判断题',
  fill: '填空题',
  solution: '解答题',
};

const ROUTE_KIND_LABELS: Record<string, string> = {
  'text-only': '纯文本判分',
  'multimodal-direct': '多模态直传',
  'two-stage-ocr': 'OCR 转写后判分',
  'local-blank': '未作答本地判分',
  manual: '人工复核',
};

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function hasTextAnswer(value: unknown): boolean {
  return Array.isArray(value) ? value.length > 0 : !!String(value ?? '').trim();
}

function buildAiCountOptions(defaultCount: number, maxAvailable: number): number[] {
  const set = new Set<number>();
  for (const n of AI_COUNT_PRESETS) {
    if (n <= maxAvailable) set.add(n);
  }
  const clamped = Math.min(Math.max(1, defaultCount), maxAvailable);
  if (clamped >= 1) set.add(clamped);
  if (maxAvailable >= 1 && set.size === 0) set.add(maxAvailable);
  return Array.from(set).sort((a, b) => a - b);
}

type SubmitModalStep = 'confirm' | 'running' | 'review-failures';

export default function ExamsPage({ navigate }: FeaturePageProps) {
  const { bank, state } = useAppState();
  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);
  const aiStatus = useAiStatus();
  const activeMainTarget = useMemo(
    () => resolveModelTarget(aiStatus.settings, 'default'),
    [aiStatus.settings],
  );
  const katexReady = useKatexReady();

  const [subjectId, setSubjectId] = useState(bank.subjects?.[0]?.id || '');
  const [selectedChapters, setSelectedChapters] = useState<string[]>([]);
  const [count, setCount] = useState(10);
  const [minutes, setMinutes] = useState(30);
  const [activeExamId, setActiveExamId] = useState<string | null>(() => {
    const running = (state.exams ?? []).find((e: any) => e.status === 'active');
    return running?.id ?? null;
  });
  const [question, setQuestion] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Subjective input & handwriting presence tracking for active AI exams
  const [solutionMode, setSolutionMode] = useState<'text' | 'handwriting'>('text');
  const [inkPresence, setInkPresence] = useState<Record<string, boolean>>({});

  // Opt-in AI exam confirmation modal (setup view)
  const [aiConfirmOpen, setAiConfirmOpen] = useState(false);
  const [aiConfirmCount, setAiConfirmCount] = useState(3);

  // AI submission & grading progress modal (active view)
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [submitStep, setSubmitStep] = useState<SubmitModalStep>('confirm');
  const [gradingStatusNote, setGradingStatusNote] = useState('');
  const [gradingProgress, setGradingProgress] = useState<AiExamGradingProgress | null>(null);
  const gradingAbortRef = useRef<AbortController | null>(null);

  // Expanded result item in submitted AI exam review
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const subject = useMemo(
    () => bank.subjects?.find((s: any) => s.id === subjectId) ?? bank.subjects?.[0],
    [bank.subjects, subjectId],
  );
  const activeTextbookId = useMemo(
    () => resolveActiveTextbookId(subject, state.studySettings?.textbooks, state.studySettings?.school),
    [subject, state.studySettings?.textbooks, state.studySettings?.school],
  );
  const textbooks = useMemo(() => resolveSubjectTextbooks(subject), [subject]);
  const multiTextbook = hasMultipleTextbooks(subject);
  const chapters = useMemo(() => topLevelChapters(subject, activeTextbookId), [subject, activeTextbookId]);

  const chapterCounts = useMemo(
    () =>
      chapterPoolCounts(
        bank,
        subject?.id || '',
        chapters.map((c: any) => c.id),
      ),
    [bank, subject?.id, chapters],
  );

  const poolSummary = useMemo(
    () => examPoolSummary(bank, subject?.id || '', selectedChapters),
    [bank, subject?.id, selectedChapters],
  );

  const activeExam = useMemo(
    () => (activeExamId ? (state.exams ?? []).find((e: any) => e.id === activeExamId) ?? null : null),
    [state.exams, activeExamId],
  );

  // Live countdown timer when an exam is active
  useEffect(() => {
    if (!activeExam || activeExam.status !== 'active') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activeExam?.id, activeExam?.status]);

  // Abort any in-flight AI grading on unmount
  useEffect(() => {
    return () => {
      gradingAbortRef.current?.abort();
    };
  }, []);

  // Load handwriting presence for active AI exams
  useEffect(() => {
    if (!activeExam || activeExam.status !== 'active' || activeExam.gradingMode !== 'ai') {
      setInkPresence({});
      return;
    }
    let cancelled = false;
    const ids: string[] = activeExam.questionIds ?? [];
    void Promise.all(
      ids.map(async id => {
        const doc = await loadInk(examInkKey(activeExam.id, id));
        return [id, Boolean(doc && doc.strokes.length > 0)] as const;
      }),
    ).then(entries => {
      if (cancelled) return;
      const next: Record<string, boolean> = {};
      for (const [id, hasInk] of entries) next[id] = hasInk;
      setInkPresence(next);
    });
    return () => {
      cancelled = true;
    };
  }, [activeExam?.id, activeExam?.status, activeExam?.gradingMode]);

  const currentQuestionId = activeExam?.questionIds?.[activeExam.index ?? 0];

  useEffect(() => {
    setSolutionMode('text');
  }, [currentQuestionId]);

  useEffect(() => {
    setExpandedId(null);
  }, [activeExam?.id, activeExam?.status]);

  useEffect(() => {
    if (!activeExam || activeExam.status !== 'active' || !currentQuestionId) {
      setQuestion(null);
      return;
    }
    const cached = loadedQuestion(bank, currentQuestionId);
    if (cached) {
      setQuestion(cached);
      return;
    }
    let cancelled = false;
    setLoading(true);
    loadQuestionContent(bank, [currentQuestionId])
      .then(() => {
        if (!cancelled) setQuestion(loadedQuestion(bank, currentQuestionId) ?? null);
      })
      .catch(() => {
        if (!cancelled) showToast('题目加载失败，请重试');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bank, activeExam?.id, activeExam?.status, currentQuestionId]);

  const startExam = () => {
    if (!subject) return;
    if (poolSummary.autoQuestions.length > 0) {
      const picked = shuffle(poolSummary.autoQuestions)
        .slice(0, Math.min(count, poolSummary.autoQuestions.length))
        .map((q: any) => q.id);
      const startedAt = Date.now();
      const exam = createStandardExam(
        picked,
        minutes,
        subject.id,
        toChapterRefs(subject.id, selectedChapters),
        startedAt,
      );
      updateStudyState(
        prev => ({ ...prev, exams: [...(prev.exams ?? []), exam] }),
        { immediate: true },
      );
      setNow(startedAt);
      setActiveExamId(exam.id);
      return;
    }

    if (poolSummary.solutionQuestions.length > 0) {
      if (aiStatus.ready) {
        setAiConfirmCount(Math.min(count, 5, poolSummary.solutionQuestions.length));
        setAiConfirmOpen(true);
      } else {
        showToast('当前范围仅含主观解答题，请先在「AI设置」启用模型或前往专项练习自评');
      }
      return;
    }

    showToast('所选范围暂无可评分的题目');
  };

  const confirmStartAiExam = () => {
    if (!subject || !poolSummary.solutionQuestions.length) return;
    const safeCount = Math.max(1, Math.min(aiConfirmCount, poolSummary.solutionQuestions.length));
    const picked = shuffle(poolSummary.solutionQuestions)
      .slice(0, safeCount)
      .map((q: any) => q.id);
    const startedAt = Date.now();
    const exam = createAiExam(
      picked,
      minutes,
      subject.id,
      toChapterRefs(subject.id, selectedChapters),
      startedAt,
    );
    updateStudyState(
      prev => ({ ...prev, exams: [...(prev.exams ?? []), exam] }),
      { immediate: true },
    );
    setAiConfirmOpen(false);
    setNow(startedAt);
    setActiveExamId(exam.id);
  };

  const patchExam = (updater: (exam: any) => any, immediate = false) => {
    if (!activeExam) return;
    updateStudyState(
      prev => ({
        ...prev,
        exams: (prev.exams ?? []).map((e: any) => (e.id === activeExam.id ? updater({ ...e }) : e)),
      }),
      { immediate },
    );
  };

  const finalizeWithItems = (
    items: Record<string, AiExamItemProgress>,
    toastMessage: string,
  ) => {
    if (!activeExam || activeExam.status === 'submitted') return;
    const gradedEntries: Record<string, FinalizedQuestionGradeInput> = {};
    for (const id of activeExam.questionIds) {
      const item = items[id];
      if (item?.status === 'done' && item.grade) {
        gradedEntries[id] = { grade: item.grade, correct: item.correct };
      }
    }
    updateStudyState(
      prev => {
        const next = {
          ...prev,
          attempts: [...(prev.attempts ?? [])],
          mistakes: { ...(prev.mistakes ?? {}) },
          exams: (prev.exams ?? []).map((e: any) => ({ ...e })),
        };
        const target = next.exams.find((e: any) => e.id === activeExam.id);
        if (target) finalizeAiExam(next, bank, target, gradedEntries, Date.now());
        return next;
      },
      { immediate: true },
    );
    setSubmitModalOpen(false);
    setGradingProgress(null);
    setGradingStatusNote('');
    showToast(toastMessage);
  };

  const runAiGrading = async (opts?: { retryFailedOnly?: boolean }) => {
    if (!activeExam || activeExam.status === 'submitted') return;
    if (!aiStatus.ready) {
      showToast('当前 AI 不可用，请检查网络或前往「AI设置」');
      return;
    }

    gradingAbortRef.current?.abort();
    const controller = new AbortController();
    gradingAbortRef.current = controller;

    setSubmitStep('running');
    setGradingStatusNote('正在加载完整题干与参考解析…');

    const prevItems = opts?.retryFailedOnly ? gradingProgress?.items : undefined;
    const onlyQuestionIds =
      opts?.retryFailedOnly && prevItems
        ? activeExam.questionIds.filter((id: string) => prevItems[id]?.status !== 'done')
        : undefined;

    try {
      await loadQuestionContent(bank, activeExam.questionIds);
      if (controller.signal.aborted) {
        setSubmitStep('review-failures');
        setGradingStatusNote('已停止判卷');
        return;
      }

      const questionsById = new Map<string, any>();
      for (const id of activeExam.questionIds) {
        const q = loadedQuestion(bank, id) ?? bankIndex.questions.get(id);
        if (q) questionsById.set(id, q);
      }

      setGradingStatusNote('正在逐题调用 AI 批改（空白题自动本地判 0 分）…');
      const finalProgress = await gradeExamQuestionsWithAi({
        exam: activeExam,
        questionsById,
        bankIndex,
        settings: aiStatus.settings,
        concurrency: 2,
        signal: controller.signal,
        onlyQuestionIds,
        initialItems: prevItems,
        onProgress: p => setGradingProgress(p),
      });

      setGradingProgress(finalProgress);
      if (controller.signal.aborted) {
        setSubmitStep('review-failures');
        setGradingStatusNote('已停止判卷，已完成的题目结果已保留');
        return;
      }
      if (finalProgress.failed === 0 && finalProgress.succeeded === finalProgress.total) {
        finalizeWithItems(finalProgress.items, 'AI 判卷完成，已保存成绩');
      } else {
        setSubmitStep('review-failures');
        setGradingStatusNote(`已完成 ${finalProgress.succeeded} / ${finalProgress.total} 题，${finalProgress.failed} 题失败`);
      }
    } catch (err: any) {
      setSubmitStep('review-failures');
      setGradingStatusNote(err?.message || '题目内容加载失败，请重试或选择人工复核交卷');
    } finally {
      if (gradingAbortRef.current === controller) gradingAbortRef.current = null;
    }
  };

  const submitExam = () => {
    if (!activeExam || activeExam.status === 'submitted') return;
    if (activeExam.gradingMode === 'ai') {
      setSubmitStep('confirm');
      setGradingProgress(null);
      setGradingStatusNote('');
      setSubmitModalOpen(true);
      return;
    }
    if (!confirm('确认交卷并立即判分？')) return;
    updateStudyState(
      prev => {
        const next = {
          ...prev,
          attempts: [...(prev.attempts ?? [])],
          mistakes: { ...(prev.mistakes ?? {}) },
          exams: (prev.exams ?? []).map((e: any) => ({ ...e })),
        };
        const target = next.exams.find((e: any) => e.id === activeExam.id);
        if (target) finishExam(next, bank, target, Date.now());
        return next;
      },
      { immediate: true },
    );
    showToast('已交卷并保存成绩');
  };

  const handleOverride = (questionId: string, correct: boolean) => {
    if (!activeExam || activeExam.status !== 'submitted') return;
    updateStudyState(
      prev => {
        const next = {
          ...prev,
          attempts: (prev.attempts ?? []).map((a: any) => ({ ...a })),
          mistakes: { ...(prev.mistakes ?? {}) },
          exams: (prev.exams ?? []).map((e: any) => ({ ...e })),
        };
        const target = next.exams.find((e: any) => e.id === activeExam.id);
        if (target) overrideExamQuestionResult(next, bank, target, questionId, correct, Date.now());
        return next;
      },
      { immediate: true },
    );
    showToast(correct ? '已改判为正确' : '已改判为错误');
  };

  // Active exam runner view
  if (activeExam && activeExam.status === 'active') {
    const remaining = activeExam.endsAt - now;
    const currentIdx = activeExam.index ?? 0;
    const currentAns = activeExam.answers?.[currentQuestionId];
    const uncertainList: string[] = activeExam.uncertainIds ?? [];
    const isAiExam = activeExam.gradingMode === 'ai';
    const currentHasInk = Boolean(currentQuestionId && inkPresence[currentQuestionId]);
    const currentHasText = hasTextAnswer(currentAns);
    const answeredCount = activeExam.questionIds.filter(
      (id: string) => hasTextAnswer(activeExam.answers?.[id]) || Boolean(inkPresence[id]),
    ).length;
    const blankCount = activeExam.questionIds.length - answeredCount;
    const activeModelLabel = activeMainTarget
      ? `${activeMainTarget.provider.name} / ${activeMainTarget.model.id}`
      : '未配置';

    return (
      <div class="space-y-5 md-enter">
        <PageHeader
          title="模拟考试进行中"
          subtitle={`第 ${currentIdx + 1} / ${activeExam.questionIds.length} 题`}
          actions={
            <div class="flex flex-wrap items-center gap-2">
              {isAiExam && <Chip tone="primary">AI 判题</Chip>}
              <Chip tone={remaining < 180000 ? 'error' : 'primary'}>
                剩余 {formatRemaining(remaining)}
              </Chip>
              <Button variant="filled" size="sm" onClick={submitExam}>
                交卷
              </Button>
            </div>
          }
        />

        {/* Question Palette */}
        <Card tone="low" padding="sm">
          <div class="flex flex-wrap gap-1.5">
            {activeExam.questionIds.map((id: string, i: number) => {
              const answered = hasTextAnswer(activeExam.answers?.[id]) || Boolean(inkPresence[id]);
              const isCurrent = i === currentIdx;
              const isUncertain = uncertainList.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => patchExam(e => ({ ...e, index: i }))}
                  class={`h-8 w-8 rounded-full text-[12px] font-semibold cursor-pointer border ${
                    isCurrent
                      ? 'bg-primary text-on-primary border-primary'
                      : isUncertain
                        ? 'bg-warning-container text-on-warning-container border-warning/40'
                        : answered
                          ? 'bg-secondary-container text-on-secondary-container border-transparent'
                          : 'bg-surface-lowest text-on-surface-variant border-outline-variant/60'
                  }`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </Card>

        <Card padding="lg" class="space-y-5" data-question-id={question?.id}>
          {loading || !question ? (
            <p class="py-10 text-center text-[14px] text-on-surface-variant">正在加载题目…</p>
          ) : (
            <>
              <div class="flex flex-wrap items-center gap-2">
                <Chip tone={questionTypeChipTone(question.type)}>
                  {QUESTION_TYPE_LABELS[question.type] || '题目'}
                </Chip>
              </div>
              <div class="min-w-0 max-w-full overflow-x-auto">
                <RichHtml html={question.stem} class="text-[16px] leading-relaxed" />
              </div>

              {Array.isArray(question.options) && question.options.length > 0 && (() => {
                const isMultiple = question.type === 'multiple';
                const selectedValues = isMultiple
                  ? Array.isArray(currentAns)
                    ? currentAns
                    : []
                  : currentAns
                    ? [currentAns]
                    : [];
                return (
                  <ChoiceOptionList
                    mode={isMultiple ? 'multiple' : 'single'}
                    modeLabel={QUESTION_TYPE_LABELS[question.type] || (isMultiple ? '多选题' : '单选题')}
                    options={question.options.map((opt: any, idx: number) => {
                      const value = opt.id ?? opt.label ?? OPTION_KEYS[idx];
                      return {
                        value,
                        label: OPTION_KEYS[idx] ?? value,
                        content: <RichHtml html={opt.text} class="text-[15px]" mathMode="option" />,
                      };
                    })}
                    selectedValues={selectedValues}
                    onSelect={value => {
                      if (isMultiple) {
                        const prevArr = Array.isArray(currentAns) ? currentAns : [];
                        const nextArr = prevArr.includes(value)
                          ? prevArr.filter((v: string) => v !== value)
                          : [...prevArr, value];
                        patchExam(e => ({ ...e, answers: { ...e.answers, [question.id]: nextArr } }));
                      } else {
                        patchExam(e => ({ ...e, answers: { ...e.answers, [question.id]: value } }));
                      }
                    }}
                  />
                );
              })()}

              {question.type === 'fill' && (
                <input
                  value={typeof currentAns === 'string' ? currentAns : ''}
                  placeholder="输入填空答案"
                  onInput={e =>
                    patchExam(ex => ({
                      ...ex,
                      answers: { ...ex.answers, [question.id]: (e.target as HTMLInputElement).value },
                    }))
                  }
                  class="h-11 w-full max-w-md rounded-xl border border-outline-variant bg-surface-lowest px-4 text-[15px] text-on-surface outline-none focus:border-primary"
                />
              )}

              {question.type === 'solution' && (
                <div class="space-y-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="inline-flex rounded-full bg-surface-container p-0.5 gap-0.5">
                      <IconButton
                        icon="editNote"
                        label="文字作答"
                        size={18}
                        active={solutionMode === 'text'}
                        pressed={solutionMode === 'text'}
                        class={`!h-8 !w-8 ${solutionMode === 'text' ? '!bg-surface-lowest !text-on-surface shadow-sm' : ''}`}
                        onClick={() => setSolutionMode('text')}
                      />
                      <IconButton
                        icon="draw"
                        label="手写板"
                        size={18}
                        active={solutionMode === 'handwriting'}
                        pressed={solutionMode === 'handwriting'}
                        class={`!h-8 !w-8 ${solutionMode === 'handwriting' ? '!bg-surface-lowest !text-on-surface shadow-sm' : ''}`}
                        onClick={() => setSolutionMode('handwriting')}
                      />
                    </div>
                    <div class="flex flex-wrap items-center gap-2 text-[12px] text-on-surface-variant">
                      {solutionMode === 'text' && currentHasInk && <Chip tone="success">已保存手写稿</Chip>}
                      {solutionMode === 'handwriting' && currentHasText && <Chip tone="success">已填写文字答案</Chip>}
                    </div>
                  </div>

                  {solutionMode === 'text' ? (
                    <textarea
                      rows={7}
                      value={typeof currentAns === 'string' ? currentAns : ''}
                      placeholder="写下解题步骤与结论（支持 LaTeX 行内公式 $...$）…"
                      onInput={e =>
                        patchExam(ex => ({
                          ...ex,
                          answers: { ...ex.answers, [question.id]: (e.target as HTMLTextAreaElement).value },
                        }))
                      }
                      class="w-full rounded-2xl border border-outline-variant bg-surface-lowest px-4 py-3 text-[15px] leading-relaxed text-on-surface outline-none focus:border-primary"
                    />
                  ) : (
                    <div class="space-y-2.5">
                      {aiStatus.visionMode === 'none' && (
                        <div class="rounded-xl border border-warning/40 bg-warning-container/40 px-3.5 py-2.5 text-[13px] text-on-warning-container">
                          当前 AI 模型未开启视觉能力且未配置独立 OCR 模型，交卷时将无法识别手写图片。建议在「AI设置」启用支持视觉的模型，或改用文字作答。
                        </div>
                      )}
                      <Suspense
                        fallback={
                          <div class="py-10 text-center text-[13px] text-on-surface-variant">
                            正在加载手写画板…
                          </div>
                        }
                      >
                        <HandwritingPad
                          questionId={examInkKey(activeExam.id, question.id)}
                          height={320}
                          placeholder="手写区"
                          onInkChange={hasInk =>
                            setInkPresence(prev =>
                              prev[question.id] === hasInk ? prev : { ...prev, [question.id]: hasInk },
                            )
                          }
                        />
                      </Suspense>
                    </div>
                  )}
                </div>
              )}

              <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-outline-variant/50">
                <div class="flex items-center gap-2">
                  <Button
                    variant="outlined"
                    size="sm"
                    disabled={currentIdx === 0}
                    onClick={() => patchExam(e => ({ ...e, index: Math.max(0, currentIdx - 1) }))}
                  >
                    上一题
                  </Button>
                  <IconButton
                    icon={uncertainList.includes(question.id) ? 'flagFill' : 'flag'}
                    label={uncertainList.includes(question.id) ? '取消拿不准标记' : '标记为拿不准'}
                    active={uncertainList.includes(question.id)}
                    pressed={uncertainList.includes(question.id)}
                    size={18}
                    class={`!h-9 !w-9 ${
                      uncertainList.includes(question.id) ? '!bg-warning-container !text-on-warning-container' : ''
                    }`}
                    onClick={() => {
                      const nextChecked = !uncertainList.includes(question.id);
                      patchExam(ex => ({
                        ...ex,
                        uncertainIds: nextChecked
                          ? [...new Set([...(ex.uncertainIds ?? []), question.id])]
                          : (ex.uncertainIds ?? []).filter((id: string) => id !== question.id),
                      }));
                    }}
                  />
                </div>
                <Button
                  variant="tonal"
                  size="sm"
                  disabled={currentIdx + 1 >= activeExam.questionIds.length}
                  onClick={() =>
                    patchExam(e => ({ ...e, index: Math.min(activeExam.questionIds.length - 1, currentIdx + 1) }))
                  }
                >
                  下一题
                </Button>
              </div>
            </>
          )}
        </Card>

        {/* AI Grading Submission Modal */}
        <Dialog
          open={submitModalOpen}
          title="交卷与 AI 判卷"
          onClose={() => {
            if (submitStep === 'running') return;
            setSubmitModalOpen(false);
          }}
        >
          {submitStep === 'confirm' && (
            <div class="space-y-4">
              <div class="grid gap-3 sm:grid-cols-2">
                <div class="rounded-xl bg-surface-low p-3 text-center">
                  <div class="text-[12px] text-on-surface-variant">已作答</div>
                  <div class="mt-0.5 text-[22px] font-semibold tabular-nums text-primary">
                    {answeredCount} / {activeExam.questionIds.length}
                  </div>
                </div>
                <div class="rounded-xl bg-surface-low p-3 text-center">
                  <div class="text-[12px] text-on-surface-variant">未作答（自动 0 分）</div>
                  <div class="mt-0.5 text-[22px] font-semibold tabular-nums text-on-surface">
                    {blankCount}
                  </div>
                </div>
              </div>

              <div class="rounded-xl border border-outline-variant/60 bg-surface-lowest px-3.5 py-2.5 text-[13px] text-on-surface-variant space-y-1">
                <div>当前模型：<span class="font-medium text-on-surface">{activeModelLabel}</span></div>
                <div>将仅对已作答题目发起 AI 批改，空白题目本地直接判 0 分，不消耗调用额度。</div>
              </div>

              {!aiStatus.ready && (
                <div class="rounded-xl border border-warning/40 bg-warning-container/40 px-3.5 py-2.5 text-[13px] text-on-warning-container">
                  {aiStatus.configured && !aiStatus.online
                    ? '当前处于离线状态，无法调用 AI 判卷。你可以先跳过 AI 直接交卷，随后在结果页人工复核。'
                    : 'AI 模型当前不可用，请前往「AI设置」检查配置，或先跳过 AI 直接交卷后人工复核。'}
                </div>
              )}

              <div class="flex flex-col gap-2 pt-1">
                <Button
                  variant="filled"
                  icon="sparkle"
                  disabled={!aiStatus.ready}
                  onClick={() => void runAiGrading()}
                >
                  开始 AI 判卷
                </Button>
                <Button
                  variant="outlined"
                  onClick={() => finalizeWithItems({}, '已交卷，待人工复核')}
                >
                  跳过 AI，直接交卷（人工复核）
                </Button>
                <Button
                  variant="text"
                  onClick={() => setSubmitModalOpen(false)}
                >
                  返回继续作答
                </Button>
              </div>
            </div>
          )}

          {submitStep === 'running' && (
            <div class="space-y-4">
              <div class="space-y-2">
                <div class="flex items-center justify-between text-[13px]">
                  <span class="text-on-surface-variant">{gradingStatusNote || '正在批改…'}</span>
                  {gradingProgress && (
                    <span class="font-semibold tabular-nums">
                      {gradingProgress.completed} / {gradingProgress.total}
                    </span>
                  )}
                </div>
                <LinearProgress
                  value={gradingProgress?.completed ?? 0}
                  max={gradingProgress?.total ?? Math.max(1, activeExam.questionIds.length)}
                  label="AI 判卷进度"
                />
              </div>

              {gradingProgress && (
                <div class="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                  {activeExam.questionIds.map((id: string, i: number) => {
                    const item = gradingProgress.items[id];
                    return (
                      <div
                        key={id}
                        class="flex items-center justify-between gap-2 rounded-xl bg-surface-low px-3 py-2 text-[13px]"
                      >
                        <span class="truncate">第 {i + 1} 题 · {id}</span>
                        <Chip
                          tone={
                            item?.status === 'done'
                              ? 'success'
                              : item?.status === 'failed'
                                ? 'error'
                                : item?.status === 'grading'
                                  ? 'primary'
                                  : 'neutral'
                          }
                        >
                          {item?.status === 'done'
                            ? `${item.grade?.score ?? 0} 分`
                            : item?.status === 'failed'
                              ? '失败'
                              : item?.status === 'grading'
                                ? '判卷中…'
                                : '等待中'}
                        </Chip>
                      </div>
                    );
                  })}
                </div>
              )}

              <div class="flex justify-end">
                <Button
                  variant="outlined"
                  tone="danger"
                  onClick={() => gradingAbortRef.current?.abort()}
                >
                  停止判卷
                </Button>
              </div>
            </div>
          )}

          {submitStep === 'review-failures' && (
            <div class="space-y-4">
              <div class="rounded-xl border border-warning/40 bg-warning-container/40 px-3.5 py-2.5 text-[13px] text-on-warning-container">
                {gradingStatusNote || '部分题目未能完成 AI 判卷，已成功的结果已保留。'}
              </div>

              {gradingProgress && (
                <div class="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {activeExam.questionIds.map((id: string, i: number) => {
                    const item = gradingProgress.items[id];
                    return (
                      <div
                        key={id}
                        class="rounded-xl border border-outline-variant/50 bg-surface-low px-3 py-2 text-[13px] space-y-1"
                      >
                        <div class="flex items-center justify-between gap-2">
                          <span class="truncate font-medium">第 {i + 1} 题 · {id}</span>
                          <Chip tone={item?.status === 'done' ? 'success' : 'error'}>
                            {item?.status === 'done' ? `${item.grade?.score ?? 0} 分` : '未完成'}
                          </Chip>
                        </div>
                        {item?.status !== 'done' && item?.error && (
                          <div class="text-[12px] text-error">
                            {item.error}
                            {item.hint ? `（${item.hint}）` : ''}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div class="flex flex-col gap-2 pt-1">
                <Button
                  variant="filled"
                  icon="refresh"
                  disabled={!aiStatus.ready}
                  onClick={() => void runAiGrading({ retryFailedOnly: true })}
                >
                  重试失败题目
                </Button>
                <Button
                  variant="tonal"
                  onClick={() =>
                    finalizeWithItems(
                      gradingProgress?.items ?? {},
                      '已按当前结果完成交卷，未判题目可人工复核',
                    )
                  }
                >
                  按当前结果完成交卷（未判题可稍后人工复核）
                </Button>
                <Button
                  variant="text"
                  onClick={() => setSubmitModalOpen(false)}
                >
                  返回继续作答
                </Button>
              </div>
            </div>
          )}
        </Dialog>
      </div>
    );
  }

  // Submitted exam result view
  if (activeExam && activeExam.status === 'submitted') {
    const isAiExam = activeExam.gradingMode === 'ai';
    const aiGrades: Record<string, CompactAiGrade | undefined> = activeExam.aiGrades ?? {};

    return (
      <div class="space-y-6 md-enter">
        <PageHeader
          title="考试结果"
          subtitle={`交卷时间：${new Date(activeExam.submittedAt ?? Date.now()).toLocaleString('zh-CN')}`}
          actions={
            <div class="flex flex-wrap items-center gap-2">
              {isAiExam && <Chip tone="primary">AI 判题</Chip>}
              <Button variant="outlined" size="sm" onClick={() => setActiveExamId(null)}>
                返回考试列表
              </Button>
            </div>
          }
        />

        <Card tone="low" class="grid gap-4 sm:grid-cols-3 text-center">
          <div>
            <div class="text-[12px] text-on-surface-variant">得分</div>
            <div class="mt-1 text-[32px] font-bold tabular-nums text-primary">{activeExam.score ?? 0}</div>
          </div>
          <div>
            <div class="text-[12px] text-on-surface-variant">答对题数</div>
            <div class="mt-1 text-[28px] font-semibold tabular-nums">
              {activeExam.correct ?? 0} / {activeExam.questionIds.length}
            </div>
          </div>
          <div>
            <div class="text-[12px] text-on-surface-variant">用时上限</div>
            <div class="mt-1 text-[24px] font-semibold tabular-nums">{activeExam.minutes} 分钟</div>
          </div>
        </Card>

        {isAiExam && (
          <div class="rounded-2xl border border-outline-variant/60 bg-surface-low px-4 py-3 text-[13px] text-on-surface-variant">
            AI 评分与评语仅供参考，展开任意题目可查看错误定位、建议或手动改判对错。
          </div>
        )}

        <Card class="space-y-2.5">
          <h2 class="text-[16px] font-semibold">答题明细</h2>
          <div class="divide-y divide-outline-variant/50">
            {activeExam.questionIds.map((id: string, i: number) => {
              const result = activeExam.results?.[id];
              const grade = aiGrades[id];
              const q = bankIndex.questions.get(id);
              const chapter = q ? bankIndex.chapters.get(q.subjectId)?.get(q.chapterId)?.name : '';

              if (!isAiExam) {
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => navigate(`#/practice?ids=${encodeURIComponent(id)}`)}
                    class="flex w-full items-center justify-between gap-3 py-2.5 px-2 rounded-xl hover:bg-surface-low text-left cursor-pointer"
                  >
                    <div class="flex items-center gap-2.5 min-w-0">
                      <Chip tone={result === true ? 'success' : result === false ? 'error' : 'neutral'}>
                        {i + 1} · {result === true ? '正确' : result === false ? '错误' : '未判分'}
                      </Chip>
                      <span class="truncate text-[13px] text-on-surface">{chapter || id}</span>
                    </div>
                    <span class="font-mono text-[11px] text-on-surface-variant">{id}</span>
                  </button>
                );
              }

              const expanded = expandedId === id;
              const verdictTone =
                result === true
                  ? 'success'
                  : grade?.verdict === 'partial' && !grade?.manualOverride
                    ? 'warning'
                    : result === false
                      ? 'error'
                      : 'neutral';
              const verdictLabel =
                result === true
                  ? '正确'
                  : grade?.verdict === 'partial' && !grade?.manualOverride
                    ? '部分正确'
                    : result === false
                      ? '错误'
                      : '待人工复核';
              const studentText = String(activeExam.answers?.[id] ?? '').trim();

              return (
                <div key={id} class="py-2">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : id)}
                    class="flex w-full flex-wrap items-center justify-between gap-2 py-1.5 px-2 rounded-xl hover:bg-surface-low text-left cursor-pointer"
                  >
                    <div class="flex flex-wrap items-center gap-2 min-w-0">
                      <Chip tone={verdictTone}>
                        {i + 1} · {verdictLabel}
                      </Chip>
                      {grade && !grade.parseFailed && (
                        <span class="text-[12px] font-semibold tabular-nums text-on-surface">
                          {grade.score} 分
                        </span>
                      )}
                      {grade?.manualOverride && <Chip tone="neutral">已人工改判</Chip>}
                      {grade?.referenceDisputed && <Chip tone="warning">参考答案存疑</Chip>}
                      <span class="truncate text-[13px] text-on-surface">{chapter || id}</span>
                    </div>
                    <span class="font-mono text-[11px] text-on-surface-variant">
                      {expanded ? '收起 ▲' : '展开详情 ▼'}
                    </span>
                  </button>

                  {expanded && (
                    <div class="mt-2 ml-1 space-y-3 rounded-2xl border border-outline-variant/50 bg-surface-low/60 p-4 text-[13px]">
                      {studentText && (
                        <div class="space-y-1">
                          <div class="text-[12px] font-semibold text-on-surface-variant">你的文字作答</div>
                          <div class="whitespace-pre-wrap rounded-xl bg-surface-lowest px-3 py-2 text-on-surface">
                            {studentText}
                          </div>
                        </div>
                      )}

                      {grade?.referenceDisputed && (
                        <div class="rounded-xl border border-warning/40 bg-warning-container/40 px-3 py-2 text-[12px] text-on-warning-container">
                          AI 提示你的推导与题库参考答案可能存在分歧，请结合原题解析独立核验。
                        </div>
                      )}

                      {grade ? (
                        <div class="space-y-2.5">
                          <div>
                            <div class="text-[12px] font-semibold text-on-surface-variant mb-1">AI 总评</div>
                            <SafeAiText text={grade.summary} katexReady={katexReady} />
                          </div>

                          {grade.errors.length > 0 && (
                            <div class="space-y-1.5">
                              <div class="text-[12px] font-semibold text-on-surface-variant">定位到的问题</div>
                              <ul class="space-y-1.5">
                                {grade.errors.map((err, idx) => (
                                  <li key={idx} class="rounded-xl bg-surface-lowest px-3 py-2 space-y-1">
                                    {err.step && (
                                      <div>
                                        <span class="font-semibold">步骤：</span>
                                        <SafeAiText text={err.step} katexReady={katexReady} />
                                      </div>
                                    )}
                                    {err.reason && (
                                      <div>
                                        <span class="font-semibold text-error">原因：</span>
                                        <SafeAiText text={err.reason} katexReady={katexReady} />
                                      </div>
                                    )}
                                    {err.fix && (
                                      <div>
                                        <span class="font-semibold text-primary">修正方向：</span>
                                        <SafeAiText text={err.fix} katexReady={katexReady} />
                                      </div>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {grade.suggestion && (
                            <div>
                              <span class="font-semibold text-on-surface-variant">建议：</span>
                              <SafeAiText text={grade.suggestion} katexReady={katexReady} />
                            </div>
                          )}

                          <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-on-surface-variant">
                            {grade.routeKind && <span>方式：{ROUTE_KIND_LABELS[grade.routeKind] || grade.routeKind}</span>}
                            {grade.modelLabel && <span>模型：{grade.modelLabel}</span>}
                          </div>
                        </div>
                      ) : (
                        <div class="text-on-surface-variant">本题尚无 AI 判分结果，请查看原题解析并手动判定。</div>
                      )}

                      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/50">
                        <div class="flex flex-wrap items-center gap-2">
                          <Button
                            variant={result === true ? 'filled' : 'outlined'}
                            size="sm"
                            icon="check"
                            onClick={() => handleOverride(id, true)}
                          >
                            改判正确
                          </Button>
                          <Button
                            variant={result === false ? 'filled' : 'outlined'}
                            tone={result === false ? 'danger' : 'default'}
                            size="sm"
                            onClick={() => handleOverride(id, false)}
                          >
                            改判错误
                          </Button>
                        </div>
                        <Button
                          variant="text"
                          size="sm"
                          onClick={() => navigate(`#/practice?ids=${encodeURIComponent(id)}`)}
                        >
                          在练习页查看原题与解析
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    );
  }

  // Exam setup + history view
  const history = [...(state.exams ?? [])].reverse();
  const hasAuto = poolSummary.autoQuestions.length > 0;
  const hasSolution = poolSummary.solutionQuestions.length > 0;
  const aiCountOptions = hasSolution
    ? buildAiCountOptions(Math.min(count, 5), poolSummary.solutionQuestions.length)
    : [1];
  const scopeLabel = selectedChapters.length
    ? `已选 ${selectedChapters.length} 个章节`
    : '全科目';
  const activeModelLabel = activeMainTarget
    ? `${activeMainTarget.provider.name} / ${activeMainTarget.model.id}`
    : '未配置';

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="模拟考试"
        info={{
          title: '模拟考试说明',
          content: (
            <ul class="space-y-1.5 list-disc pl-5">
              <li>按科目与章节随机组卷，交卷自动判分并写入考试日志。</li>
              <li>主观解答题支持文字与手写画板同时使用，开启 AI 判题时交卷会一并提交批改。</li>
              <li>题目内部编号仅保留在 DOM 的 <code class="font-mono text-[12px]">data-question-id</code> 属性中供调试使用。</li>
            </ul>
          ),
        }}
      />

      <Card class="space-y-5">
        <h2 class="text-[16px] font-semibold text-on-surface">新建模拟考试</h2>

        <div class="grid gap-4 sm:grid-cols-3">
          <label class="flex flex-col gap-1.5 text-[13px] text-on-surface-variant">
            科目
            <select
              value={subject?.id || ''}
              onChange={e => {
                setSubjectId((e.target as HTMLSelectElement).value);
                setSelectedChapters([]);
              }}
              class="h-10 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[14px] text-on-surface outline-none focus:border-primary"
            >
              {(bank.subjects ?? []).map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label class="flex flex-col gap-1.5 text-[13px] text-on-surface-variant">
            题量
            <select
              value={String(count)}
              onChange={e => setCount(Number((e.target as HTMLSelectElement).value))}
              class="h-10 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[14px] text-on-surface outline-none focus:border-primary"
            >
              {[5, 10, 15, 20, 30].map(n => (
                <option key={n} value={String(n)}>
                  {n} 题
                </option>
              ))}
            </select>
          </label>
          <label class="flex flex-col gap-1.5 text-[13px] text-on-surface-variant">
            时长
            <select
              value={String(minutes)}
              onChange={e => setMinutes(Number((e.target as HTMLSelectElement).value))}
              class="h-10 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[14px] text-on-surface outline-none focus:border-primary"
            >
              {[10, 20, 30, 45, 60, 90, 120].map(m => (
                <option key={m} value={String(m)}>
                  {m} 分钟
                </option>
              ))}
            </select>
          </label>
        </div>

        <div class="space-y-2">
          {multiTextbook && (
            <div class="flex flex-wrap items-center gap-2 pb-1" role="group" aria-label="选择教材">
              <span class="text-[12.5px] text-on-surface-variant">教材：</span>
              {textbooks.map(tb => {
                const tbActive = tb.id === activeTextbookId;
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
                      setSelectedChapters([]);
                    }}
                    class={`md-press inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-medium cursor-pointer ${
                      tbActive
                        ? 'border-primary bg-primary-container text-on-primary-container'
                        : 'border-outline-variant/60 bg-surface-low text-on-surface-variant hover:bg-surface-container'
                    }`}
                  >
                    <span>{tb.shortName || tb.name}</span>
                    {tb.school && <span class="text-[10.5px] opacity-75">· {getSchoolLabel(tb.school)}</span>}
                  </button>
                );
              })}
            </div>
          )}
          <div class="text-[13px] text-on-surface-variant">
            限定章节（不选则覆盖全科目，已选 {selectedChapters.length} 章）
          </div>
          <div class="flex flex-wrap gap-2">
            {chapters.map((ch: any) => {
              const checked = selectedChapters.includes(ch.id);
              const chCount = chapterCounts.get(ch.id) ?? { auto: 0, solution: 0 };
              const badgeText =
                chCount.auto > 0
                  ? String(chCount.auto)
                  : chCount.solution > 0
                    ? `${chCount.solution} 解答`
                    : '0';
              return (
                <button
                  key={ch.id}
                  type="button"
                  aria-pressed={checked}
                  onClick={() =>
                    setSelectedChapters(prev =>
                      prev.includes(ch.id) ? prev.filter(id => id !== ch.id) : [...prev, ch.id],
                    )
                  }
                  class={`md-press inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium cursor-pointer ${
                    checked
                      ? 'border-primary bg-primary-container text-on-primary-container'
                      : 'border-outline-variant/60 bg-surface-low text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  <span>{ch.name}</span>
                  <span class="opacity-70 tabular-nums">{badgeText}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scope availability status panel */}
        {hasAuto ? (
          <div class="rounded-2xl border border-outline-variant/60 bg-surface-low px-4 py-3 text-[13px] text-on-surface-variant">
            当前范围可用客观自动判分题 <strong class="text-on-surface tabular-nums">{poolSummary.autoQuestions.length}</strong> 道
            {hasSolution && (
              <span>（另有主观解答题 <strong class="text-on-surface tabular-nums">{poolSummary.solutionQuestions.length}</strong> 道，常规组卷不抽取）</span>
            )}
            。
          </div>
        ) : hasSolution ? (
          aiStatus.ready ? (
            <div class="rounded-2xl border border-primary/35 bg-primary-container/35 px-4 py-3 text-[13px] text-on-primary-container space-y-1">
              <div class="font-medium">
                当前范围暂无客观自动判分题，包含 <strong>{poolSummary.solutionQuestions.length}</strong> 道主观解答题。
              </div>
              <div class="opacity-90">
                已检测到 AI 就绪（{activeModelLabel}），点击「开始模拟考试」后可确认强制接入 AI 判题。
              </div>
            </div>
          ) : (
            <div class="rounded-2xl border border-warning/40 bg-warning-container/40 px-4 py-3 text-[13px] text-on-warning-container space-y-2.5">
              <div>
                当前范围仅含 <strong>{poolSummary.solutionQuestions.length}</strong> 道主观解答题，暂无法自动判分。
                {aiStatus.configured && !aiStatus.online && ' 当前处于离线状态，联网后可使用 AI 判题。'}
              </div>
              <div class="flex flex-wrap gap-2">
                <Button
                  variant="tonal"
                  size="sm"
                  onClick={() => navigate(`#/practice?subject=${encodeURIComponent(subject?.id || '')}`)}
                >
                  前往专项练习（自评）
                </Button>
                <Button
                  variant="outlined"
                  size="sm"
                  onClick={() => navigate('#/ai-settings')}
                >
                  前往 AI 设置
                </Button>
              </div>
            </div>
          )
        ) : (
          <div class="rounded-2xl border border-outline-variant/60 bg-surface-low px-4 py-3 text-[13px] text-on-surface-variant">
            当前范围暂无可评分题目。
          </div>
        )}

        <div>
          <Button
            variant="filled"
            icon={hasAuto ? 'play' : hasSolution && aiStatus.ready ? 'sparkle' : 'play'}
            onClick={startExam}
          >
            {!hasAuto && hasSolution && aiStatus.ready ? '启用 AI 判题开始考试' : '开始模拟考试'}
          </Button>
        </div>
      </Card>

      <Card>
        <h2 class="mb-3 text-[16px] font-semibold text-on-surface">考试记录（{history.length}）</h2>
        {history.length === 0 ? (
          <p class="py-6 text-center text-[14px] text-on-surface-variant">暂无模拟考试记录。</p>
        ) : (
          <div class="divide-y divide-outline-variant/50">
            {history.map((exam: any) => {
              const s = bankIndex.subjects.get(exam.subjectId);
              return (
                <div key={exam.id} class="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div class="space-y-0.5">
                    <div class="flex flex-wrap items-center gap-2">
                      <Chip tone={exam.status === 'active' ? 'warning' : 'success'}>
                        {exam.status === 'active' ? '进行中' : `${exam.score ?? 0} 分`}
                      </Chip>
                      {exam.gradingMode === 'ai' && <Chip tone="primary">AI 判题</Chip>}
                      <span class="text-[14px] font-medium">
                        {s?.name || exam.subjectId || '综合'} · {exam.questionIds.length} 题
                      </span>
                    </div>
                    <div class="text-[12px] text-on-surface-variant">
                      {new Date(exam.startedAt).toLocaleString('zh-CN')} · {exam.minutes} 分钟
                    </div>
                  </div>
                  <Button variant="tonal" size="sm" onClick={() => setActiveExamId(exam.id)}>
                    {exam.status === 'active' ? '继续作答' : '查看详情'}
                  </Button>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* AI Grading Force-Enable Confirmation Dialog */}
      <Dialog
        open={aiConfirmOpen}
        title="确认强制接入 AI 判题"
        onClose={() => setAiConfirmOpen(false)}
      >
        <div class="space-y-4 text-[14px]">
          <p class="text-on-surface-variant">
            当前范围（<strong class="text-on-surface">{subject?.name}</strong> · {scopeLabel}）暂无可自动评分的客观题，但包含{' '}
            <strong class="text-on-surface">{poolSummary.solutionQuestions.length}</strong> 道主观解答题。是否强制抽取解答题并在交卷时调用 AI 批改？
          </p>

          <div class="grid gap-3 sm:grid-cols-2">
            <label class="flex flex-col gap-1.5 text-[13px] text-on-surface-variant">
              本次抽取题量
              <select
                value={String(aiConfirmCount)}
                onChange={e => setAiConfirmCount(Number((e.target as HTMLSelectElement).value))}
                class="h-10 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[14px] text-on-surface outline-none focus:border-primary"
              >
                {aiCountOptions.map(n => (
                  <option key={n} value={String(n)}>
                    {n} 题
                  </option>
                ))}
              </select>
            </label>
            <div class="rounded-xl bg-surface-low px-3 py-2 text-[12px] text-on-surface-variant flex flex-col justify-center gap-0.5">
              <span>预计调用次数</span>
              <strong class="text-[14px] text-on-surface">
                {aiStatus.visionMode === 'ocr'
                  ? `最多 ${aiConfirmCount * 2} 次（含 OCR）`
                  : `最多 ${aiConfirmCount} 次`}
              </strong>
            </div>
          </div>

          <div class="rounded-xl border border-outline-variant/60 bg-surface-lowest px-3.5 py-2.5 text-[12px] text-on-surface-variant space-y-1">
            <div>当前模型：<span class="font-medium text-on-surface">{activeModelLabel}</span></div>
            <div>空白作答将在本地直接判 0 分，不发起 API 请求；建议题量控制在 3–5 题以降低耗时与限流风险。</div>
          </div>

          {aiStatus.visionMode === 'none' && (
            <div class="rounded-xl border border-warning/40 bg-warning-container/40 px-3.5 py-2.5 text-[12px] text-on-warning-container">
              当前主模型未启用「视觉（vision）」能力且未配置独立 OCR 模型。若抽到的题目含题干插图或你提交手写草稿，AI 将无法读取图片内容。
            </div>
          )}

          <p class="text-[12px] text-on-surface-variant">
            AI 评分与评语仅供参考，交卷后可在考试结果中查看详情并手动改判对错。
          </p>

          <div class="flex flex-wrap justify-end gap-2 pt-1">
            <Button variant="outlined" onClick={() => setAiConfirmOpen(false)}>
              取消
            </Button>
            <Button variant="filled" icon="sparkle" onClick={confirmStartAiExam}>
              确认并开启 AI 判题考试
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
