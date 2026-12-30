import { Suspense, lazy } from 'preact/compat';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { isScorable, judge } from '@/domain/bank';
import { QUESTION_TYPE_LABELS } from '@/domain/practice';
import {
  clearFinalExamProgress,
  finalExamInkId,
  loadFinalExamProgress,
  saveFinalExamProgress,
  summarizeFinalExamProgress,
  type FinalExamPaperMeta,
  type FinalExamQuestion,
  type FinalExamQuestionResponse,
} from '@/domain/final-exams';
import {
  formatTimeRemaining,
  normalizeTimeLimitMinutes,
} from '@/domain/practice-options';
import { deleteInk, loadInk } from '@/infra/ink-store';
import {
  AI_REASONING_EFFORT_OPTIONS,
  decodeModelRef,
  encodeModelRef,
  listUsableModelGroups,
  resolveModelTarget,
  saveAiSettings,
  useAiStatus,
  type AiReasoningEffort,
} from '@/infra/ai-config';
import {
  Button,
  Card,
  Chip,
  ChoiceOptionList,
  Collapse,
  IconButton,
  InfoDialogButton,
  LinearProgress,
  PracticeSettingsControls,
  Tooltip,
  questionTypeChipTone,
} from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { showToast } from '@/state/store';
import type { AiMode } from '@/domain/ai-prompts';
import type { AiTriggerRequest } from '@/shared/AiAssistantPanel';
import { RichHtml } from '@/shared/RichHtml';

const HandwritingPad = lazy(() => import('@/shared/HandwritingPad'));
const AiAssistantPanel = lazy(() => import('@/shared/AiAssistantPanel'));

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const NAV_PAGE_SIZE = 40;

const DIFFICULTY_LABELS: Record<'easy' | 'medium' | 'hard', string> = {
  easy: '简单',
  medium: '中等',
  hard: '困难',
};

// Session-only tracker for questions that opened an AI thread in this tab
const aiActiveInkIds = new Set<string>();

interface FinalExamPracticeViewProps {
  paper: FinalExamPaperMeta;
  paperTitle: string;
  schoolName?: string;
  subjectLabel?: string;
  questions: FinalExamQuestion[];
  hasReaderFallback: boolean;
  onSwitchToReader?: () => void;
  onBack: () => void;
  onNavigate: (href: string) => void;
}

export default function FinalExamPracticeView({
  paper,
  paperTitle,
  schoolName,
  subjectLabel,
  questions,
  hasReaderFallback,
  onSwitchToReader,
  onBack,
  onNavigate,
}: FinalExamPracticeViewProps) {
  const questionIds = useMemo(() => questions.map(q => q.id), [questions]);

  const [currentIdx, setCurrentIdx] = useState(() => {
    const saved = loadFinalExamProgress(paper.id, paper.revision, questionIds);
    return saved?.index ?? 0;
  });
  const [responses, setResponses] = useState<Record<string, FinalExamQuestionResponse>>(() => {
    const saved = loadFinalExamProgress(paper.id, paper.revision, questionIds);
    return saved?.responses ?? {};
  });
  const [sessionDone, setSessionDone] = useState(false);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number | undefined>(() => {
    const saved = loadFinalExamProgress(paper.id, paper.revision, questionIds);
    return saved?.timeLimitMinutes;
  });
  const [timeStartedAt, setTimeStartedAt] = useState<number | undefined>(() => {
    const saved = loadFinalExamProgress(paper.id, paper.revision, questionIds);
    return saved?.timeStartedAt;
  });
  const [aiDisabled, setAiDisabled] = useState<boolean>(() => {
    const saved = loadFinalExamProgress(paper.id, paper.revision, questionIds);
    return Boolean(saved?.aiDisabled);
  });
  const [now, setNow] = useState(() => Date.now());
  const [timeUp, setTimeUp] = useState(false);

  const [selected, setSelected] = useState('');
  const [multiSelected, setMultiSelected] = useState<string[]>([]);
  const [fillValue, setFillValue] = useState('');
  const [solutionDraft, setSolutionDraft] = useState('');
  const [solutionMode, setSolutionMode] = useState<'text' | 'handwriting'>('text');
  const [scratchpadOpen, setScratchpadOpen] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [feedback, setFeedback] = useState<{
    correct: boolean | null;
    revealed?: boolean;
  } | null>(null);
  const [hasHandwriting, setHasHandwriting] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiTrigger, setAiTrigger] = useState<AiTriggerRequest | null>(null);
  const aiTriggerSeqRef = useRef(0);

  // Re-hydrate isolated progress whenever switching papers/revisions
  const loadedKeyRef = useRef(`${paper.id}:${paper.revision}`);
  useEffect(() => {
    const key = `${paper.id}:${paper.revision}`;
    if (loadedKeyRef.current === key) return;
    loadedKeyRef.current = key;
    const saved = loadFinalExamProgress(paper.id, paper.revision, questionIds);
    setCurrentIdx(saved?.index ?? 0);
    setResponses(saved?.responses ?? {});
    setTimeLimitMinutes(saved?.timeLimitMinutes);
    setTimeStartedAt(saved?.timeStartedAt);
    setAiDisabled(Boolean(saved?.aiDisabled));
    setSessionDone(false);
    setTimeUp(false);
    setNow(Date.now());
  }, [paper.id, paper.revision, questionIds]);

  const safeIdx = Math.min(Math.max(0, currentIdx), Math.max(0, questions.length - 1));
  const question = questions[safeIdx] ?? null;
  const inkId = useMemo(
    () => (question ? finalExamInkId(paper.id, question.id) : ''),
    [paper.id, question?.id],
  );
  const savedResponse = question ? responses[question.id] : undefined;
  const savedResponseRef = useRef<FinalExamQuestionResponse | undefined>(savedResponse);
  savedResponseRef.current = savedResponse;

  const summary = useMemo(
    () => summarizeFinalExamProgress(questions, responses),
    [questions, responses],
  );

  const persistProgress = useCallback(
    (
      nextIndex: number,
      nextResponses: Record<string, FinalExamQuestionResponse>,
      overrides?: {
        timeLimitMinutes?: number | null;
        timeStartedAt?: number | null;
        aiDisabled?: boolean;
      },
    ) => {
      const rawLimit =
        overrides && 'timeLimitMinutes' in overrides ? overrides.timeLimitMinutes : timeLimitMinutes;
      const nextLimit = normalizeTimeLimitMinutes(rawLimit);
      const rawStart =
        overrides && 'timeStartedAt' in overrides ? overrides.timeStartedAt : timeStartedAt;
      const nextStart =
        nextLimit !== undefined
          ? typeof rawStart === 'number' && Number.isFinite(rawStart) && rawStart > 0
            ? rawStart
            : Date.now()
          : undefined;
      const nextAiDisabled =
        overrides && 'aiDisabled' in overrides ? Boolean(overrides.aiDisabled) : aiDisabled;
      saveFinalExamProgress(paper.id, {
        revision: paper.revision,
        index: nextIndex,
        responses: nextResponses,
        updatedAt: Date.now(),
        ...(nextLimit !== undefined ? { timeLimitMinutes: nextLimit, timeStartedAt: nextStart } : {}),
        ...(nextAiDisabled ? { aiDisabled: true } : {}),
      });
    },
    [paper.id, paper.revision, timeLimitMinutes, timeStartedAt, aiDisabled],
  );

  const deadlineAt =
    timeLimitMinutes !== undefined && timeStartedAt !== undefined
      ? timeStartedAt + timeLimitMinutes * 60000
      : 0;

  useEffect(() => {
    if (!deadlineAt || sessionDone) return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= deadlineAt) {
        setTimeUp(true);
        setSessionDone(true);
        showToast('限时已到，本卷练习结束');
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [deadlineAt, sessionDone]);

  // Restore local draft / feedback when switching question
  useEffect(() => {
    if (!question) return;
    const r = savedResponseRef.current;
    if (r) {
      if (question.type === 'multiple') {
        setMultiSelected(Array.isArray(r.answer) ? r.answer : []);
        setSelected('');
        setFillValue('');
        setSolutionDraft('');
      } else if (question.type === 'fill') {
        setFillValue(typeof r.answer === 'string' ? r.answer : '');
        setSelected('');
        setMultiSelected([]);
        setSolutionDraft('');
      } else if (question.type === 'solution') {
        setSolutionDraft(typeof r.answer === 'string' ? r.answer : '');
        setSelected('');
        setMultiSelected([]);
        setFillValue('');
      } else {
        setSelected(typeof r.answer === 'string' ? r.answer : '');
        setMultiSelected([]);
        setFillValue('');
        setSolutionDraft('');
      }
      setUncertain(Boolean(r.uncertain));
      setFeedback(r.graded ? { correct: r.correct, revealed: r.revealed } : null);
    } else {
      setSelected('');
      setMultiSelected([]);
      setFillValue('');
      setSolutionDraft('');
      setUncertain(false);
      setFeedback(null);
    }

    setHasHandwriting(false);
    setAiTrigger(null);
    setAiPanelOpen(Boolean(inkId && aiActiveInkIds.has(inkId)));

    let alive = true;
    if (inkId) {
      void loadInk(inkId).then(doc => {
        if (alive) setHasHandwriting(Boolean(doc?.strokes?.length));
      });
    }
    return () => {
      alive = false;
    };
  }, [paper.id, paper.revision, question?.id, inkId]);

  const aiStatus = useAiStatus();
  const aiReady = aiStatus.ready;
  const showAi = aiReady && !aiDisabled;
  const aiModelGroups = useMemo(
    () => (showAi ? listUsableModelGroups(aiStatus.settings) : []),
    [showAi, aiStatus.settings],
  );
  const activeAiTarget = useMemo(
    () => (showAi ? resolveModelTarget(aiStatus.settings, 'default') : null),
    [showAi, aiStatus.settings],
  );
  const activeAiHasReasoning = Boolean(activeAiTarget?.model.capabilities.includes('reasoning'));

  const triggerAi = useCallback(
    (mode: AiMode) => {
      if (!question || !inkId) return;
      if (mode === 'grade' ? !aiReady : !showAi) return;
      aiActiveInkIds.add(inkId);
      aiTriggerSeqRef.current += 1;
      setAiPanelOpen(true);
      setAiTrigger({ mode, seq: aiTriggerSeqRef.current });
    },
    [aiReady, showAi, question, inkId],
  );

  const captureCurrentDraft = (): string | string[] => {
    if (!question) return '';
    if (question.type === 'multiple') return multiSelected;
    if (question.type === 'fill') return fillValue;
    if (question.type === 'solution') return solutionDraft;
    return selected;
  };

  const scorable = question ? isScorable(question) : false;

  const commitResponse = (
    qid: string,
    nextResp: FinalExamQuestionResponse,
    nextIndex = safeIdx,
  ) => {
    setResponses(prev => {
      const updated = { ...prev, [qid]: nextResp };
      persistProgress(nextIndex, updated);
      return updated;
    });
  };

  const jumpToIndex = (nextIdx: number) => {
    if (timeUp) return;
    if (nextIdx < 0 || nextIdx >= questions.length) return;
    setSessionDone(false);
    setCurrentIdx(nextIdx);
    persistProgress(nextIdx, responses);
  };

  const goPrev = () => {
    if (safeIdx > 0) jumpToIndex(safeIdx - 1);
  };

  const goNext = () => {
    if (!question) return;
    const isGradedBoolean = Boolean(feedback && typeof feedback.correct === 'boolean');
    const draft = captureCurrentDraft();
    const isLast = safeIdx + 1 >= questions.length;
    const nextIdx = isLast ? safeIdx : safeIdx + 1;

    let nextResponses = responses;
    if (!isGradedBoolean) {
      const existing = responses[question.id];
      const marked: FinalExamQuestionResponse = {
        ...(existing ?? { answer: '', graded: false, correct: null }),
        answer: draft,
        graded: existing?.graded ?? false,
        correct: null,
        uncertain,
        unanswered: true,
      };
      nextResponses = { ...responses, [question.id]: marked };
      setResponses(nextResponses);
    }

    if (!isLast) {
      setCurrentIdx(nextIdx);
    } else {
      setSessionDone(true);
    }
    persistProgress(nextIdx, nextResponses);
  };

  const submitAnswer = () => {
    if (!question || feedback) return;
    if (!scorable || question.type === 'solution') {
      setFeedback({ correct: null, revealed: true });
      commitResponse(question.id, {
        answer: captureCurrentDraft(),
        graded: true,
        correct: null,
        uncertain,
        unanswered: false,
        revealed: true,
      });
      return;
    }

    let userAnswer: string | string[];
    if (question.type === 'multiple') {
      if (!multiSelected.length) {
        showToast('请先选择至少一个选项');
        return;
      }
      userAnswer = multiSelected;
    } else if (question.type === 'fill') {
      const trimmed = fillValue.trim();
      if (!trimmed) {
        showToast('请先输入答案');
        return;
      }
      userAnswer = trimmed;
    } else {
      if (!selected) {
        showToast('请先选择一个选项');
        return;
      }
      userAnswer = selected;
    }

    const correct = judge(question, userAnswer);
    setFeedback({ correct, revealed: false });
    commitResponse(question.id, {
      answer: userAnswer,
      graded: true,
      correct,
      uncertain,
      unanswered: false,
      revealed: false,
    });
  };

  const revealAnswer = () => {
    if (!question || feedback) return;
    setFeedback({ correct: null, revealed: true });
    commitResponse(question.id, {
      answer: captureCurrentDraft(),
      graded: true,
      correct: null,
      uncertain,
      unanswered: false,
      revealed: true,
    });
  };

  const selfGrade = (correct: boolean) => {
    if (!question) return;
    setFeedback({ correct, revealed: false });
    commitResponse(question.id, {
      answer: solutionDraft,
      graded: true,
      correct,
      uncertain,
      unanswered: false,
      revealed: false,
    });
  };

  const redoCurrent = () => {
    if (!question) return;
    setSelected('');
    setMultiSelected([]);
    setFillValue('');
    setSolutionDraft('');
    setUncertain(false);
    setFeedback(null);
    setAiPanelOpen(false);
    setResponses(prev => {
      const next = { ...prev };
      delete next[question.id];
      persistProgress(safeIdx, next);
      return next;
    });
  };

  const handleTimeLimitChange = (minutes: number | undefined) => {
    const nextLimit = normalizeTimeLimitMinutes(minutes);
    const wasTimed = timeLimitMinutes !== undefined;
    const nextStart =
      nextLimit !== undefined ? (wasTimed && timeStartedAt ? timeStartedAt : Date.now()) : undefined;
    setTimeLimitMinutes(nextLimit);
    setTimeStartedAt(nextStart);
    setNow(Date.now());
    persistProgress(safeIdx, responses, {
      timeLimitMinutes: nextLimit ?? null,
      timeStartedAt: nextStart ?? null,
    });
  };

  const handleAiDisabledChange = (disabled: boolean) => {
    setAiDisabled(disabled);
    if (disabled) {
      setAiPanelOpen(false);
      setAiTrigger(null);
    }
    persistProgress(safeIdx, responses, { aiDisabled: disabled });
  };

  const retryWholePaper = () => {
    if (summary.answered > 0 && !confirm('确定清空本卷作答进度与草稿并重新开始？')) {
      return;
    }
    for (const q of questions) {
      const id = finalExamInkId(paper.id, q.id);
      aiActiveInkIds.delete(id);
      void deleteInk(id);
    }
    clearFinalExamProgress(paper.id);
    const nextStart = timeLimitMinutes !== undefined ? Date.now() : undefined;
    setResponses({});
    setCurrentIdx(0);
    setSessionDone(false);
    setTimeUp(false);
    setNow(Date.now());
    setTimeStartedAt(nextStart);
    setSelected('');
    setMultiSelected([]);
    setFillValue('');
    setSolutionDraft('');
    setUncertain(false);
    setFeedback(null);
    setHasHandwriting(false);
    setAiPanelOpen(false);
    if (timeLimitMinutes !== undefined || aiDisabled) {
      persistProgress(0, {}, {
        timeLimitMinutes: timeLimitMinutes ?? null,
        timeStartedAt: nextStart ?? null,
        aiDisabled,
      });
    }
    showToast('已重置本卷作答记录');
  };

  // Keyboard shortcuts (A-H, Enter, ArrowLeft/ArrowRight)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (!question || sessionDone) return;
      const key = e.key.toUpperCase();
      if ((question.type === 'single' || question.type === 'boolean') && !feedback) {
        const idx = OPTION_KEYS.indexOf(key);
        const opt = question.options[idx];
        if (opt) {
          e.preventDefault();
          setSelected(opt.id);
          return;
        }
      }
      if (question.type === 'multiple' && !feedback) {
        const idx = OPTION_KEYS.indexOf(key);
        const opt = question.options[idx];
        if (opt) {
          e.preventDefault();
          setMultiSelected(prev =>
            prev.includes(opt.id) ? prev.filter(v => v !== opt.id) : [...prev, opt.id],
          );
          return;
        }
      }
      if (e.key === 'Enter') {
        if (!feedback) submitAnswer();
        else goNext();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [question, feedback, selected, multiSelected, fillValue, solutionDraft, uncertain, sessionDone, safeIdx]);

  if (!question) {
    return (
      <Card>
        <p class="py-8 text-center text-[14px] text-on-surface-variant">该试卷暂无可练习的题目。</p>
      </Card>
    );
  }

  const navStart = Math.floor(safeIdx / NAV_PAGE_SIZE) * NAV_PAGE_SIZE;
  const navEnd = Math.min(questions.length, navStart + NAV_PAGE_SIZE);
  const navSlice = questions.slice(navStart, navEnd);

  const isLastQuestion = safeIdx + 1 >= questions.length;
  const isCurrentUnansweredFlag = Boolean(
    savedResponse?.unanswered && (!feedback || feedback.correct === null),
  );
  const answerDisplay = Array.isArray(question.answer)
    ? question.answer.join('、')
    : question.answer;
  const showSolutionReference =
    question.type === 'solution' &&
    typeof question.answer === 'string' &&
    question.answer.trim().length > 0 &&
    question.answer.trim() !== question.analysis.trim();

  const assistantQuestion = useMemo(
    () => ({
      ...question,
      id: inkId,
    }),
    [question, inkId],
  );

  return (
    <div class="space-y-5 md-enter">
      {!sessionDone && (
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-outline-variant/50 bg-surface-low/60 px-3 py-2">
          <PracticeSettingsControls
            timeLimitMinutes={timeLimitMinutes}
            onTimeLimitChange={handleTimeLimitChange}
            aiDisabled={aiDisabled}
            onAiDisabledChange={handleAiDisabledChange}
          />
          <div class="flex flex-wrap items-center gap-2">
            {deadlineAt > 0 && (
              <span
                data-timer
                role="timer"
                class={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium tabular-nums ${
                  deadlineAt - now <= 60000
                    ? 'border-error/50 bg-error-container/40 text-on-error-container'
                    : 'border-warning/50 bg-warning-container/35 text-on-warning-container'
                }`}
              >
                <Icon name="clock" size={14} />
                剩余 {formatTimeRemaining(deadlineAt - now)}
              </span>
            )}
            {aiDisabled && <Chip>AI 已禁用 · 保留批改</Chip>}
          </div>
        </div>
      )}

      {/* Progress & Question Navigator */}
      <div class="space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2 text-[12px] text-on-surface-variant">
          <span class="tabular-nums">
            第 {safeIdx + 1} / {questions.length} 题
            {paperTitle ? ` · ${paperTitle}` : ''}
          </span>
          <div class="flex flex-wrap items-center gap-3 tabular-nums">
            <Tooltip label={`答对 ${summary.correct} 题`}>
              <span class="inline-flex items-center gap-1 text-success" aria-label={`答对 ${summary.correct} 题`}>
                <Icon name="checkCircle" size={15} />
                {summary.correct}
              </span>
            </Tooltip>
            <Tooltip label={`答错 ${summary.wrong} 题`}>
              <span class="inline-flex items-center gap-1 text-error" aria-label={`答错 ${summary.wrong} 题`}>
                <Icon name="cancel" size={15} />
                {summary.wrong}
              </span>
            </Tooltip>
            <Tooltip label={`未答 ${summary.unanswered} 题`}>
              <span class="inline-flex items-center gap-1 text-on-surface-variant" aria-label={`未答 ${summary.unanswered} 题`}>
                <Icon name="radioButtonUnchecked" size={15} />
                {summary.unanswered}
              </span>
            </Tooltip>
            {summary.hasScores && (
              <span>得分 {summary.earnedScore} / {summary.totalScore}</span>
            )}
            <InfoDialogButton title="真题练习说明" size={16} class="!h-6 !w-6">
              <ul class="space-y-1.5 list-disc pl-5">
                <li>真题作答进度与草稿仅保存在本机浏览器，不写入主题库统计与云端同步。</li>
                <li>可在答题页开启限时或禁用 AI 辅助（仍保留 AI 批改）；限时结束时自动结束本卷作答，设置随本卷进度保存在本机。</li>
                <li>快捷键：<code class="font-mono text-[12px]">A–H</code> 选选项，<code class="font-mono text-[12px]">Enter</code> 提交 / 下一题，<code class="font-mono text-[12px]">← / →</code> 切题，<code class="font-mono text-[12px]">Ctrl/Cmd + Enter</code> 展开解析。</li>
                <li>标有「AI 参考」的题目，其参考答案与解析为 AI 推导内容，请结合教材或原卷核实。</li>
                <li>题目内部编号仅保留在 DOM 的 <code class="font-mono text-[12px]">data-question-id</code> 属性中供调试使用。</li>
              </ul>
            </InfoDialogButton>
          </div>
        </div>
        <LinearProgress
          value={sessionDone ? questions.length : summary.answered}
          max={questions.length}
          label="本卷已答进度"
        />

        {!sessionDone && questions.length > 1 && (
          <div class="flex flex-wrap items-center gap-1.5" role="navigation" aria-label="真题题号导航">
            {navSlice.map((q, offsetIdx) => {
              const idx = navStart + offsetIdx;
              const r = responses[q.id];
              const isActive = idx === safeIdx;
              let pillTone = isActive
                ? 'border border-transparent bg-primary text-on-primary font-semibold'
                : 'border border-outline-variant/60 bg-surface-lowest text-on-surface-variant font-medium hover:bg-surface-container';
              let statusLabel = '未看';
              if (r?.graded && r.correct === true) {
                pillTone = isActive
                  ? 'border-2 border-success bg-success-container text-on-success-container font-semibold'
                  : 'border border-success/50 bg-success-container text-on-success-container font-medium';
                statusLabel = '答对';
              } else if (r?.graded && r.correct === false) {
                pillTone = isActive
                  ? 'border-2 border-error bg-error-container text-on-error-container font-semibold'
                  : 'border border-error/50 bg-error-container text-on-error-container font-medium';
                statusLabel = '答错';
              } else if (r?.unanswered) {
                pillTone = isActive
                  ? 'border-2 border-dashed border-warning bg-warning-container/60 text-on-warning-container font-semibold'
                  : 'border border-dashed border-warning bg-warning-container/40 text-on-warning-container font-medium';
                statusLabel = '未答';
              }
              return (
                <button
                  key={q.id}
                  type="button"
                  aria-label={`第 ${q.number || idx + 1} 题（${statusLabel}）`}
                  aria-current={isActive ? 'true' : undefined}
                  onClick={() => jumpToIndex(idx)}
                  class={`h-7 min-w-7 rounded-full px-1.5 text-[11.5px] tabular-nums cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${pillTone}`}
                >
                  {q.number || idx + 1}
                </button>
              );
            })}
            {questions.length > NAV_PAGE_SIZE && (
              <div class="ml-1 inline-flex items-center gap-1 text-[11px] text-on-surface-variant">
                <button
                  type="button"
                  disabled={navStart === 0}
                  onClick={() => jumpToIndex(Math.max(0, navStart - NAV_PAGE_SIZE))}
                  class="rounded-full border border-outline-variant/60 px-2 py-0.5 cursor-pointer disabled:opacity-40"
                >
                  上页
                </button>
                <button
                  type="button"
                  disabled={navEnd >= questions.length}
                  onClick={() => jumpToIndex(navEnd)}
                  class="rounded-full border border-outline-variant/60 px-2 py-0.5 cursor-pointer disabled:opacity-40"
                >
                  下页
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {sessionDone ? (
        <Card tone="low" padding="lg" class="space-y-5 md-enter">
          <div class="text-center space-y-2">
            <div class="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-success-container text-on-success-container">
              <Icon name="check" size={28} />
            </div>
            <h2 class="text-[22px] font-bold text-on-surface">
              {timeUp ? '时间到 · 本卷练习结束' : '本卷练习结束'}
            </h2>
            <p class="text-[13.5px] text-on-surface-variant">
              {timeUp
                ? '限时已到，本卷作答已自动结束。真题作答进度仅保存在本机浏览器，不写入主题库统计与云端同步。'
                : summary.answered > 0
                  ? `已答正确率 ${summary.accuracy}%。真题作答进度仅保存在本机浏览器，不写入主题库统计与云端同步。`
                  : '本卷暂无已评作答。真题作答进度仅保存在本机浏览器，不写入主题库统计与云端同步。'}
            </p>
            {summary.hasScores && (
              <div class="pt-1">
                <Chip tone="primary">
                  客观与自评得分：{summary.earnedScore} / {summary.totalScore} 分
                </Chip>
              </div>
            )}
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div class="rounded-2xl border border-outline-variant/60 bg-surface-lowest p-3.5 text-center">
              <div class="text-[12px] text-on-surface-variant">总题数</div>
              <div class="mt-1 text-[22px] font-semibold tabular-nums">{summary.total}</div>
            </div>
            <div class="rounded-2xl border border-success/40 bg-success-container/30 p-3.5 text-center">
              <div class="text-[12px] text-on-success-container">答对</div>
              <div class="mt-1 text-[22px] font-semibold tabular-nums text-on-success-container">
                {summary.correct}
              </div>
            </div>
            <div class="rounded-2xl border border-error/40 bg-error-container/30 p-3.5 text-center">
              <div class="text-[12px] text-on-error-container">答错</div>
              <div class="mt-1 text-[22px] font-semibold tabular-nums text-on-error-container">
                {summary.wrong}
              </div>
            </div>
            <div class="rounded-2xl border border-warning/40 bg-warning-container/35 p-3.5 text-center">
              <div class="text-[12px] text-on-warning-container">未答</div>
              <div class="mt-1 text-[22px] font-semibold tabular-nums text-on-warning-container">
                {summary.unanswered}
              </div>
            </div>
          </div>

          {(summary.wrongIndices.length > 0 || summary.unansweredIndices.length > 0) && (
            <div class="space-y-2.5 rounded-2xl border border-outline-variant/50 bg-surface-lowest p-4">
              {summary.wrongIndices.length > 0 && (
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-[12px] font-medium text-error">答错题：</span>
                  {summary.wrongIndices.map(i => (
                    <button
                      key={`w-${i}`}
                      type="button"
                      disabled={timeUp}
                      onClick={() => jumpToIndex(i)}
                      class="rounded-full border border-error/50 bg-error-container/50 px-2.5 py-0.5 text-[12px] font-medium text-on-error-container cursor-pointer hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      第 {questions[i]?.number || i + 1} 题
                    </button>
                  ))}
                </div>
              )}
              {summary.unansweredIndices.length > 0 && (
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-[12px] font-medium text-on-warning-container">未答题：</span>
                  {summary.unansweredIndices.map(i => (
                    <button
                      key={`u-${i}`}
                      type="button"
                      disabled={timeUp}
                      onClick={() => jumpToIndex(i)}
                      class="rounded-full border border-dashed border-warning bg-warning-container/40 px-2.5 py-0.5 text-[12px] font-medium text-on-warning-container cursor-pointer hover:brightness-95 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      第 {questions[i]?.number || i + 1} 题
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div class="flex flex-wrap justify-center gap-2.5 pt-1">
            {!timeUp && summary.unansweredIndices.length > 0 && (
              <Button
                variant="filled"
                icon="play"
                onClick={() => jumpToIndex(summary.unansweredIndices[0])}
              >
                补做未答题（{summary.unansweredIndices.length}）
              </Button>
            )}
            <Button variant="tonal" icon="refresh" onClick={retryWholePaper}>
              重做本卷
            </Button>
            {hasReaderFallback && onSwitchToReader && (
              <Button variant="outlined" onClick={onSwitchToReader}>
                切换原卷阅读
              </Button>
            )}
            <Button variant="outlined" onClick={onBack}>
              返回真题列表
            </Button>
          </div>
        </Card>
      ) : (
        <Card padding="lg" class="space-y-5" data-question-id={question.id}>
          {/* Question Meta Header */}
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              {question.section && <Chip>{question.section}</Chip>}
              <Chip tone={questionTypeChipTone(question.type)}>
                {QUESTION_TYPE_LABELS[question.type] || '单选题'}
              </Chip>
              {question.score !== undefined && <Chip>{question.score} 分</Chip>}
              {question.difficulty && <Chip>{DIFFICULTY_LABELS[question.difficulty]}</Chip>}
              {question.answerOrigin === 'ai' && <Chip tone="warning">AI 参考</Chip>}
              {isCurrentUnansweredFlag && <Chip tone="warning">未答</Chip>}
            </div>
          </div>

          {/* Stem */}
          <div class="min-w-0 max-w-full overflow-x-auto text-[16px] leading-relaxed text-on-surface">
            <RichHtml html={question.stem} />
          </div>

          {/* Options (single / multiple / boolean) */}
          {question.options.length > 0 && (() => {
            const isMultiple = question.type === 'multiple';
            const answerList = (Array.isArray(question.answer) ? question.answer : [question.answer]).filter(
              (v: unknown): v is string => v != null,
            );
            return (
              <ChoiceOptionList
                mode={isMultiple ? 'multiple' : 'single'}
                modeLabel={QUESTION_TYPE_LABELS[question.type] || (isMultiple ? '多选题' : '单选题')}
                options={question.options.map((opt, idx) => ({
                  value: opt.id,
                  label: OPTION_KEYS[idx] ?? opt.id,
                  content: <RichHtml html={opt.text} class="text-[15px]" mathMode="option" />,
                }))}
                selectedValues={isMultiple ? multiSelected : selected ? [selected] : []}
                correctValues={answerList}
                graded={Boolean(feedback)}
                disabled={Boolean(feedback)}
                onSelect={value => {
                  if (isMultiple) {
                    setMultiSelected(prev =>
                      prev.includes(value) ? prev.filter(v => v !== value) : [...prev, value],
                    );
                  } else {
                    setSelected(value);
                  }
                }}
              />
            );
          })()}

          {/* Fill Input */}
          {question.type === 'fill' && (
            <label class="block">
              <span class="sr-only">输入答案</span>
              <input
                value={fillValue}
                disabled={Boolean(feedback)}
                placeholder="输入答案后按 Enter 或点击提交"
                onInput={e => setFillValue((e.target as HTMLInputElement).value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') submitAnswer();
                }}
                class="h-11 w-full max-w-md rounded-xl border border-outline-variant bg-surface-lowest px-4 text-[15px] text-on-surface outline-none focus:border-primary"
              />
            </label>
          )}

          {/* Solution Answering Area */}
          {question.type === 'solution' && (
            <div class="space-y-3">
              <div class="flex items-center justify-end gap-1">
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
              </div>

              {solutionMode === 'text' ? (
                <>
                  <textarea
                    value={solutionDraft}
                    readOnly={Boolean(feedback && feedback.correct !== null)}
                    rows={5}
                    placeholder="写下解题步骤或结论…"
                    onInput={e => setSolutionDraft((e.target as HTMLTextAreaElement).value)}
                    onKeyDown={e => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !feedback) {
                        e.preventDefault();
                        submitAnswer();
                      }
                    }}
                    class="w-full min-h-[120px] resize-y rounded-2xl border border-outline-variant bg-surface-lowest px-4 py-3 text-[15px] leading-relaxed text-on-surface outline-none focus:border-primary read-only:bg-surface-low read-only:text-on-surface-variant"
                  />
                  {solutionDraft.length > 0 && (
                    <div class="flex justify-end text-[12px] text-on-surface-variant tabular-nums">
                      {solutionDraft.length} 字
                    </div>
                  )}
                </>
              ) : (
                <Suspense
                  fallback={
                    <div class="flex h-[280px] items-center justify-center rounded-2xl border border-outline-variant/60 bg-surface-lowest text-[13px] text-on-surface-variant">
                      正在加载手写板…
                    </div>
                  }
                >
                  <HandwritingPad
                    questionId={inkId}
                    height={300}
                    placeholder="手写区"
                    questionHeader={<RichHtml html={question.stem} mathMode="compact" />}
                    onInkChange={setHasHandwriting}
                  />
                </Suspense>
              )}
            </div>
          )}

          {/* Optional Scratchpad for Objective / Fill */}
          {question.type !== 'solution' && (
            <div>
              <button
                type="button"
                onClick={() => setScratchpadOpen(v => !v)}
                aria-expanded={scratchpadOpen}
                class={`md-press inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium cursor-pointer transition-colors ${
                  scratchpadOpen
                    ? 'bg-secondary-container text-on-secondary-container'
                    : 'bg-surface-container text-on-surface-variant hover:bg-surface-high hover:text-on-surface'
                }`}
              >
                <Icon name="draw" size={16} />
                <span>{scratchpadOpen ? '收起草稿纸' : '草稿纸'}</span>
                <Icon name="chevronDown" size={14} class={`md-chevron ${scratchpadOpen ? 'rotate-180' : ''}`} />
              </button>
              <Collapse open={scratchpadOpen} lazy>
                <div class="pt-2">
                  <Suspense
                    fallback={
                      <div class="flex h-[240px] items-center justify-center rounded-2xl border border-outline-variant/60 bg-surface-lowest text-[13px] text-on-surface-variant">
                        正在加载手写板…
                      </div>
                    }
                  >
                    <HandwritingPad
                      questionId={inkId}
                      height={240}
                      placeholder="草稿区"
                      questionHeader={<RichHtml html={question.stem} mathMode="compact" />}
                      onInkChange={setHasHandwriting}
                    />
                  </Suspense>
                </div>
              </Collapse>
            </div>
          )}

          {/* Action Bar */}
          <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant/50">
            <div class="flex items-center gap-1.5">
              <Button variant="outlined" size="sm" icon="arrowLeft" disabled={safeIdx === 0} onClick={goPrev}>
                上一题
              </Button>
              <IconButton
                icon={uncertain ? 'flagFill' : 'flag'}
                label={uncertain ? '取消拿不准标记' : '标记为拿不准'}
                active={uncertain}
                pressed={uncertain}
                disabled={Boolean(feedback)}
                size={18}
                class={`!h-9 !w-9 ${uncertain ? '!bg-warning-container !text-on-warning-container' : ''}`}
                onClick={() => setUncertain(v => !v)}
              />
            </div>

            <div class="flex flex-wrap items-center gap-2">
              {showAi && !feedback && (
                <Button variant="tonal" size="sm" icon="sparkle" onClick={() => triggerAi('hint')}>
                  给点提示
                </Button>
              )}
              {aiReady && !feedback && question.type === 'solution' && (
                <Button variant="outlined" size="sm" icon="sparkle" onClick={() => triggerAi('grade')}>
                  AI 批改
                </Button>
              )}
              {!feedback ? (
                <>
                  {question.type === 'solution' || !scorable ? (
                    <Button variant="filled" onClick={revealAnswer}>
                      查看解析
                    </Button>
                  ) : (
                    <>
                      <Button variant="outlined" onClick={revealAnswer}>
                        查看答案
                      </Button>
                      <Button variant="filled" onClick={submitAnswer}>
                        提交答案
                      </Button>
                    </>
                  )}
                  <Button variant="tonal" icon="arrowRight" onClick={goNext}>
                    {isLastQuestion ? '完成本卷' : '下一题'}
                  </Button>
                </>
              ) : (
                <>
                  <IconButton
                    icon="refresh"
                    label="重做本题"
                    variant="outlined"
                    size={18}
                    class="!h-9 !w-9"
                    onClick={redoCurrent}
                  />
                  <Button
                    variant={feedback.correct === null ? 'tonal' : 'filled'}
                    icon="arrowRight"
                    onClick={goNext}
                  >
                    {isLastQuestion
                      ? feedback.correct === null
                        ? '完成本卷'
                        : '查看结果'
                      : '下一题'}
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Inline AI Model & Reasoning Effort Quick Switcher */}
          {showAi && (
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-outline-variant/50 bg-surface-low/60 px-3 py-1.5 text-[12px]">
              <div class="flex flex-wrap items-center gap-2">
                <Tooltip label="AI 模型与思考强度">
                  <span class="inline-flex items-center text-primary">
                    <Icon name="sparkle" size={15} />
                  </span>
                </Tooltip>
                <select
                  aria-label="真题答题页切换 AI 模型"
                  title="切换 AI 模型"
                  value={encodeModelRef(aiStatus.settings.defaultModel)}
                  onChange={e => {
                    const nextRef = decodeModelRef((e.target as HTMLSelectElement).value);
                    if (nextRef) saveAiSettings({ ...aiStatus.settings, defaultModel: nextRef });
                  }}
                  class="h-7 max-w-[220px] rounded-full border border-outline-variant bg-surface-lowest px-2.5 font-mono text-[11.5px] text-on-surface outline-none focus:border-primary"
                >
                  {aiModelGroups.map(group => (
                    <optgroup key={group.provider.id} label={group.provider.name}>
                      {group.models.map(m => (
                        <option key={`${group.provider.id}::${m.id}`} value={`${group.provider.id}::${m.id}`}>
                          {m.id}
                          {m.capabilities.includes('vision') ? ' [视觉]' : ''}
                          {m.capabilities.includes('reasoning') ? ' [推理]' : ''}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>

                {activeAiHasReasoning && (
                  <select
                    aria-label="真题答题页切换思考强度"
                    title="切换思考强度"
                    value={aiStatus.settings.reasoningEffort}
                    onChange={e =>
                      saveAiSettings({
                        ...aiStatus.settings,
                        reasoningEffort: (e.target as HTMLSelectElement).value as AiReasoningEffort,
                      })
                    }
                    class="h-7 rounded-full border border-outline-variant bg-surface-lowest px-2.5 text-[11.5px] text-on-surface outline-none focus:border-primary"
                  >
                    {AI_REASONING_EFFORT_OPTIONS.map(opt => (
                      <option key={opt.value} value={opt.value}>
                        {opt.shortLabel}
                        {opt.value !== 'default' && opt.value !== 'off' ? ` (${opt.value})` : ''}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <IconButton
                icon="settings"
                label="AI 设置"
                size={16}
                class="!h-7 !w-7"
                onClick={() => onNavigate('#/ai-settings')}
              />
            </div>
          )}

          {/* Feedback & Analysis */}
          {feedback && (
            <div
              role="status"
              aria-live="polite"
              class={`rounded-2xl border p-4 space-y-3 md-enter ${
                feedback.correct === true
                  ? 'border-success/50 bg-success-container/35'
                  : feedback.correct === false
                    ? 'border-error/50 bg-error-container/35'
                    : 'border-outline-variant bg-surface-low'
              }`}
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="font-semibold text-[15px]">
                  {feedback.correct === true
                    ? '回答正确'
                    : feedback.correct === false
                      ? `回答有误 · 参考答案：${answerDisplay || '见解析'}`
                      : !scorable
                        ? '本题为参考题，不计自动判分'
                        : feedback.revealed && question.type !== 'solution'
                          ? `参考答案（未作答展开）：${answerDisplay || '见解析'}`
                          : '对照参考解析自评'}
                </div>

                <div class="flex flex-wrap items-center gap-2">
                  {question.type === 'solution' && feedback.correct === null && (
                    <>
                      {aiReady && (
                        <Button variant="outlined" size="sm" icon="sparkle" onClick={() => triggerAi('grade')}>
                          AI 批改
                        </Button>
                      )}
                      <Button variant="tonal" size="sm" onClick={() => selfGrade(true)}>
                        会做
                      </Button>
                      <Button variant="outlined" size="sm" onClick={() => selfGrade(false)}>
                        不会做
                      </Button>
                    </>
                  )}
                  {aiReady && question.type === 'fill' && feedback.correct === false && (
                    <Button variant="tonal" size="sm" icon="sparkle" onClick={() => triggerAi('grade')}>
                      AI 等价复判
                    </Button>
                  )}
                  {showAi && feedback.correct === false && (
                    <Button variant="outlined" size="sm" icon="sparkle" onClick={() => triggerAi('explain')}>
                      AI 错题解析
                    </Button>
                  )}
                  {showAi && (feedback.correct === true || feedback.revealed) && (
                    <Button
                      variant={uncertain ? 'filled' : 'tonal'}
                      size="sm"
                      icon="sparkle"
                      onClick={() => triggerAi('deepen')}
                    >
                      {uncertain ? 'AI 详解（复盘拿不准）' : 'AI 详解 / 追问'}
                    </Button>
                  )}
                </div>
              </div>

              {question.type === 'fill' && question.acceptedAnswers.length > 0 && (
                <div class="text-[12.5px] text-on-surface-variant">
                  其他可接受写法：{question.acceptedAnswers.join(' / ')}
                </div>
              )}

              {showSolutionReference && (
                <div class="text-[14px] text-on-surface border-t border-outline-variant/40 pt-3">
                  <div class="mb-1 text-[12px] font-semibold text-on-surface-variant">参考答案</div>
                  <RichHtml html={question.answer as string} />
                </div>
              )}

              {question.analysis && (
                <div class="text-[14px] text-on-surface border-t border-outline-variant/40 pt-3">
                  <div class="mb-1 text-[12px] font-semibold text-on-surface-variant">解析</div>
                  <RichHtml html={question.analysis} />
                </div>
              )}
            </div>
          )}

          {/* Lazy-loaded AI Assistant Panel (grade-only when AI assistance is disabled) */}
          {aiReady && aiPanelOpen && (!aiDisabled || aiTrigger?.mode === 'grade') && (
            <Suspense
              fallback={
                <div class="rounded-2xl border border-outline-variant/60 bg-surface-low p-4 text-[13px] text-on-surface-variant">
                  正在加载 AI 助教面板…
                </div>
              }
            >
              <AiAssistantPanel
                question={assistantQuestion}
                subjectName={subjectLabel || paperTitle}
                chapterName={question.section || schoolName}
                trigger={aiTrigger}
                userAnswer={
                  question.type === 'multiple'
                    ? multiSelected.join('、')
                    : question.type === 'fill'
                      ? fillValue
                      : question.type === 'solution'
                        ? solutionDraft
                        : selected
                }
                solutionDraft={solutionDraft}
                uncertain={uncertain}
                hasHandwriting={hasHandwriting}
                isSolutionHandwritingMode={question.type === 'solution' && solutionMode === 'handwriting'}
                canSelfGrade={question.type === 'solution' && (!feedback || feedback.correct === null)}
                onApplySelfGrade={selfGrade}
                onNavigateSettings={() => onNavigate('#/ai-settings')}
                onClose={() => {
                  if (inkId) aiActiveInkIds.delete(inkId);
                  setAiPanelOpen(false);
                  setAiTrigger(null);
                }}
                onThreadCleared={() => {
                  if (inkId) aiActiveInkIds.delete(inkId);
                }}
                gradeOnly={aiDisabled}
              />
            </Suspense>
          )}
        </Card>
      )}
    </div>
  );
}
