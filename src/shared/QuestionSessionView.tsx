import type { ComponentChildren } from 'preact';
import { Suspense, lazy } from 'preact/compat';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getBankIndex, judge, recordAttempt } from '@/domain/bank';
import {
  QUESTION_TYPE_LABELS,
  isRandomPracticeSession,
  markQuestionUnanswered,
  nextInfiniteRandomCycle,
  summarizePracticeSession,
  type PracticeResponse,
  type PracticeSession,
} from '@/domain/practice';
import { formatTimeRemaining, normalizeTimeLimitMinutes } from '@/domain/practice-options';
import { loadQuestionContent, loadedQuestion } from '@/infra/question-content';
import { loadInk } from '@/infra/ink-store';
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
  LinearProgress,
  PageHeader,
  Tooltip,
  questionTypeChipTone,
} from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { showToast, toggleQuestionFavorite, updateStudyState } from '@/state/store';
import type { AiMode } from '@/domain/ai-prompts';
import type { AiTriggerRequest } from './AiAssistantPanel';
import { RichHtml } from './RichHtml';

const HandwritingPad = lazy(() => import('./HandwritingPad'));
const AiAssistantPanel = lazy(() => import('./AiAssistantPanel'));

// Tracks question IDs that opened an AI thread in this browser session (in-memory only)
const aiActiveQuestionIds = new Set<string>();

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const NAV_PAGE_SIZE = 40;

interface QuestionSessionViewProps {
  bank: any;
  state: any;
  session: PracticeSession;
  canSwapBatch: boolean;
  singleQuestion?: boolean;
  breadcrumb?: ComponentChildren;
  title?: string;
  backLabel?: string;
  doneExitLabel?: string;
  onQuestionChange?: (questionId: string) => void;
  onUpdateSession: (updater: (prev: PracticeSession) => PracticeSession, immediate?: boolean) => void;
  onSwapBatch: () => void;
  onExitToHub: () => void;
  onNavigate: (href: string) => void;
}

export default function QuestionSessionView({
  bank,
  state,
  session,
  canSwapBatch,
  singleQuestion = false,
  breadcrumb,
  title = '刷题练习',
  backLabel = '返回入口',
  doneExitLabel = '返回刷题入口',
  onQuestionChange,
  onUpdateSession,
  onSwapBatch,
  onExitToHub,
  onNavigate,
}: QuestionSessionViewProps) {
  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);
  const summary = useMemo(() => summarizePracticeSession(session, bank), [session, bank]);
  const isRandomSession = isRandomPracticeSession(session);
  const scopeChapter =
    session.scope && session.scope.chapterIds.length === 1
      ? bankIndex.chapters.get(session.scope.subjectId)?.get(session.scope.chapterIds[0])
      : undefined;
  const isSectionPractice = Boolean(scopeChapter?.parentId);
  // Compose random batches that did not select the whole pool keep progress and
  // unanswered counts visible even for chapter/subject-wide scopes.
  const isComposeLimitedRandom = Boolean(
    session.scope?.origin === 'compose' &&
      isRandomSession &&
      session.batch &&
      session.batch.rest.length > 0,
  );
  const isInfiniteRandom = Boolean(
    !singleQuestion &&
      isRandomSession &&
      !isSectionPractice &&
      !isComposeLimitedRandom &&
      !session.batch,
  );

  const sessionIdx = Math.min(Math.max(0, session.index), Math.max(0, session.questionIds.length - 1));
  const currentId = session.questionIds[sessionIdx];
  const currentMeta = currentId ? bankIndex.questions.get(currentId) : null;
  const currentSubject = currentMeta ? bankIndex.subjects.get(currentMeta.subjectId) : null;
  const currentChapter = currentMeta
    ? bankIndex.chapters.get(currentMeta.subjectId)?.get(currentMeta.chapterId)
    : null;
  const savedResponse = currentId ? session.responses[currentId] : undefined;

  const [sessionDone, setSessionDone] = useState(false);
  const [question, setQuestion] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState<string>('');
  const [multiSelected, setMultiSelected] = useState<string[]>([]);
  const [fillValue, setFillValue] = useState('');
  const [solutionDraft, setSolutionDraft] = useState('');
  const [solutionMode, setSolutionMode] = useState<'text' | 'handwriting'>('text');
  const [scratchpadOpen, setScratchpadOpen] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [feedback, setFeedback] = useState<{ correct: boolean | null; showAnalysis: boolean } | null>(null);
  const [hasHandwriting, setHasHandwriting] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiTrigger, setAiTrigger] = useState<AiTriggerRequest | null>(null);
  const aiTriggerSeqRef = useRef(0);
  const prevSessionIdRef = useRef(session.id);
  const infinitePoolRef = useRef<string[]>(isInfiniteRandom ? [...session.questionIds] : []);
  const [infiniteStats, setInfiniteStats] = useState<{
    correct: number;
    wrong: number;
    wrongQuestionIds: string[];
  }>({ correct: 0, wrong: 0, wrongQuestionIds: [] });
  const [now, setNow] = useState(() => Date.now());
  const [timeUp, setTimeUp] = useState(false);

  // Reset completion view whenever a new session / swapped batch arrives
  useEffect(() => {
    if (prevSessionIdRef.current !== session.id) {
      prevSessionIdRef.current = session.id;
      setSessionDone(false);
      setTimeUp(false);
      setNow(Date.now());
      setInfiniteStats({ correct: 0, wrong: 0, wrongQuestionIds: [] });
      infinitePoolRef.current = [...session.questionIds];
    }
  }, [session.id]);

  const aiStatus = useAiStatus();
  const aiReady = aiStatus.ready;
  const aiDisabled = Boolean(session.scope?.aiDisabled);
  const showAi = aiReady && !aiDisabled;
  const timeLimitMinutes = normalizeTimeLimitMinutes(session.scope?.timeLimitMinutes);
  const timed = Boolean(timeLimitMinutes);
  const deadlineAt = timed ? session.startedAt + (timeLimitMinutes as number) * 60000 : 0;

  useEffect(() => {
    if (!deadlineAt || sessionDone) return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= deadlineAt) {
        setTimeUp(true);
        setSessionDone(true);
        showToast('限时已到，本组练习结束');
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [deadlineAt, sessionDone, session.id]);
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
      if (!question?.id) return;
      if (mode === 'grade' ? !aiReady : !showAi) return;
      aiActiveQuestionIds.add(question.id);
      aiTriggerSeqRef.current += 1;
      setAiPanelOpen(true);
      setAiTrigger({ mode, seq: aiTriggerSeqRef.current });
    },
    [aiReady, showAi, question?.id],
  );

  // Keep latest savedResponse accessible when switching questions without resetting during edits
  const savedResponseRef = useRef<PracticeResponse | undefined>(savedResponse);
  savedResponseRef.current = savedResponse;

  useEffect(() => {
    if (!currentId) {
      setQuestion(null);
      return;
    }

    const r = savedResponseRef.current;
    const typeHint = bankIndex.questions.get(currentId)?.type;
    if (r) {
      if (typeHint === 'multiple') {
        setMultiSelected(Array.isArray(r.answer) ? r.answer : []);
        setSelected('');
        setFillValue('');
        setSolutionDraft('');
      } else if (typeHint === 'fill') {
        setFillValue(typeof r.answer === 'string' ? r.answer : '');
        setSelected('');
        setMultiSelected([]);
        setSolutionDraft('');
      } else if (typeHint === 'solution') {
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
      setFeedback(r.graded ? { correct: r.correct, showAnalysis: true } : null);
    } else {
      setSelected('');
      setMultiSelected([]);
      setFillValue('');
      setSolutionDraft('');
      setUncertain(false);
      setFeedback(null);
    }

    setLoadError('');
    setHasHandwriting(false);
    setAiTrigger(null);
    setAiPanelOpen(aiActiveQuestionIds.has(currentId));

    let inkAlive = true;
    void loadInk(currentId).then(doc => {
      if (inkAlive) setHasHandwriting(Boolean(doc?.strokes?.length));
    });

    const cached = loadedQuestion(bank, currentId);
    if (cached) {
      setQuestion(cached);
      return () => {
        inkAlive = false;
      };
    }

    let aborted = false;
    setLoading(true);
    loadQuestionContent(bank, [currentId])
      .then(() => {
        if (!aborted) setQuestion(loadedQuestion(bank, currentId) ?? null);
      })
      .catch((err: any) => {
        if (!aborted) setLoadError(err?.message || '题目加载失败');
      })
      .finally(() => {
        if (!aborted) setLoading(false);
      });

    return () => {
      inkAlive = false;
      aborted = true;
    };
  }, [bank, bankIndex, session.id, currentId]);

  const captureCurrentDraft = (): string | string[] => {
    const qType = question?.type ?? currentMeta?.type;
    if (qType === 'multiple') return multiSelected;
    if (qType === 'fill') return fillValue;
    if (qType === 'solution') return solutionDraft;
    return selected;
  };

  const jumpToIndex = (nextIdx: number) => {
    if (timeUp) return;
    if (nextIdx < 0 || nextIdx >= session.questionIds.length) return;
    setSessionDone(false);
    const nextId = session.questionIds[nextIdx];
    onUpdateSession(prev => ({
      ...prev,
      index: nextIdx,
    }));
    if (nextId) onQuestionChange?.(nextId);
  };

  const goNext = () => {
    if (singleQuestion) return;
    if (isInfiniteRandom) {
      const isLast = sessionIdx + 1 >= session.questionIds.length;
      if (!isLast) {
        // 无限随机不记录跳过，也不复用上一轮的回答状态。
        onUpdateSession(
          prev => ({
            ...prev,
            index: sessionIdx + 1,
            responses: {},
          }),
          true,
        );
        return;
      }
      const pool = infinitePoolRef.current.length > 0 ? infinitePoolRef.current : session.questionIds;
      if (pool.length <= 1) {
        showToast('当前范围仅 1 题，无法继续下一题');
        return;
      }
      const nextIds = nextInfiniteRandomCycle(pool, currentId);
      onUpdateSession(
        prev => ({
          ...prev,
          questionIds: nextIds,
          index: 0,
          responses: {},
          questionTimes: {},
        }),
        true,
      );
      return;
    }
    const isGradedBoolean = Boolean(feedback && typeof feedback.correct === 'boolean');
    const draft = captureCurrentDraft();
    const isLast = sessionIdx + 1 >= session.questionIds.length;
    const nextId = !isLast ? session.questionIds[sessionIdx + 1] : undefined;

    onUpdateSession(
      prev => {
        let next = prev;
        if (!isGradedBoolean && currentId) {
          next = markQuestionUnanswered(next, currentId, draft);
        }
        if (!isLast) {
          next = { ...next, index: sessionIdx + 1 };
        }
        return next;
      },
      true,
    );

    if (isLast) {
      setSessionDone(true);
    } else if (nextId) {
      onQuestionChange?.(nextId);
    }
  };

  const goPrev = () => {
    if (singleQuestion || isInfiniteRandom) return;
    if (sessionIdx > 0) jumpToIndex(sessionIdx - 1);
  };

  const submitAnswer = (overrideValue?: string | string[]) => {
    if (!question || feedback) return;
    let userAnswer: any;
    if (question.type === 'multiple') {
      userAnswer = (overrideValue as string[] | undefined) ?? multiSelected;
      if (!userAnswer.length) {
        showToast('请先选择至少一个选项');
        return;
      }
    } else if (question.type === 'fill') {
      userAnswer = ((overrideValue as string | undefined) ?? fillValue).trim();
      if (!userAnswer) {
        showToast('请先输入答案');
        return;
      }
    } else if (question.type === 'solution') {
      setFeedback({ correct: null, showAnalysis: true });
      onUpdateSession(
        prev => ({
          ...prev,
          responses: {
            ...prev.responses,
            [question.id]: {
              answer: solutionDraft,
              graded: true,
              correct: null,
              uncertain,
              unanswered: false,
            },
          },
        }),
        true,
      );
      return;
    } else {
      userAnswer = (overrideValue as string | undefined) ?? selected;
      if (!userAnswer) {
        showToast('请先选择一个选项');
        return;
      }
    }

    const correct = judge(question, userAnswer);
    setFeedback({ correct, showAnalysis: true });
    if (isInfiniteRandom) {
      setInfiniteStats(prev => ({
        correct: prev.correct + (correct ? 1 : 0),
        wrong: prev.wrong + (correct ? 0 : 1),
        wrongQuestionIds: correct ? prev.wrongQuestionIds : [...prev.wrongQuestionIds, question.id],
      }));
    }

    const nextResponse: PracticeResponse = {
      answer: userAnswer,
      graded: true,
      correct,
      uncertain,
      unanswered: false,
    };

    onUpdateSession(
      prev => ({
        ...prev,
        responses: {
          ...prev.responses,
          [question.id]: nextResponse,
        },
      }),
      true,
    );

    updateStudyState(
      prev => {
        const next = { ...prev, attempts: [...prev.attempts], mistakes: { ...prev.mistakes } };
        recordAttempt(next, question, userAnswer, correct, {
          mode: session.mode === 'explicit' ? 'practice' : session.mode,
          uncertain,
        });
        return next;
      },
      { immediate: true },
    );
  };

  const selfGrade = (correct: boolean) => {
    if (!question) return;
    setFeedback({ correct, showAnalysis: true });
    if (isInfiniteRandom) {
      setInfiniteStats(prev => ({
        correct: prev.correct + (correct ? 1 : 0),
        wrong: prev.wrong + (correct ? 0 : 1),
        wrongQuestionIds: correct ? prev.wrongQuestionIds : [...prev.wrongQuestionIds, question.id],
      }));
    }
    const answerText = solutionDraft.trim() || (correct ? '会做' : '不会做');

    onUpdateSession(
      prev => ({
        ...prev,
        responses: {
          ...prev.responses,
          [question.id]: {
            answer: solutionDraft,
            graded: true,
            correct,
            uncertain,
            unanswered: false,
          },
        },
      }),
      true,
    );

    updateStudyState(
      prev => {
        const next = { ...prev, attempts: [...prev.attempts], mistakes: { ...prev.mistakes } };
        recordAttempt(next, question, answerText, correct, {
          mode: session.mode === 'explicit' ? 'practice' : session.mode,
          manual: true,
          uncertain,
        });
        return next;
      },
      { immediate: true },
    );
  };

  const retryCurrentBatch = () => {
    setSessionDone(false);
    setTimeUp(false);
    setNow(Date.now());
    if (isInfiniteRandom) {
      setInfiniteStats({ correct: 0, wrong: 0, wrongQuestionIds: [] });
      const pool = infinitePoolRef.current.length > 0 ? infinitePoolRef.current : session.questionIds;
      const nextIds = nextInfiniteRandomCycle(pool, currentId);
      onUpdateSession(
        prev => ({
          ...prev,
          questionIds: nextIds,
          index: 0,
          responses: {},
          questionTimes: {},
          startedAt: Date.now(),
        }),
        true,
      );
      return;
    }
    onUpdateSession(
      prev => ({
        ...prev,
        index: 0,
        responses: {},
        questionTimes: {},
        startedAt: Date.now(),
      }),
      true,
    );
  };

  // Keyboard shortcuts (A-H, Enter, Left/Right)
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
      if (['single', 'choice', 'judge', 'boolean'].includes(question.type) && !feedback) {
        const idx = OPTION_KEYS.indexOf(key);
        const opt = question.options?.[idx];
        if (opt) {
          e.preventDefault();
          setSelected(opt.id ?? opt.label ?? key);
          return;
        }
      }
      if (question.type === 'multiple' && !feedback) {
        const idx = OPTION_KEYS.indexOf(key);
        const opt = question.options?.[idx];
        if (opt) {
          e.preventDefault();
          const val = opt.id ?? opt.label ?? key;
          setMultiSelected(prev => (prev.includes(val) ? prev.filter(v => v !== val) : [...prev, val]));
          return;
        }
      }
      if (e.key === 'Enter') {
        if (!feedback) submitAnswer();
        else if (!singleQuestion) goNext();
      } else if (e.key === 'ArrowRight') {
        if (singleQuestion) return;
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        if (singleQuestion || isInfiniteRandom) return;
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [question, feedback, selected, multiSelected, fillValue, solutionDraft, uncertain, sessionDone, sessionIdx, singleQuestion, isInfiniteRandom]);

  const showProgress =
    !singleQuestion && (!isRandomSession || isSectionPractice || isComposeLimitedRandom);
  const showQuestionNav = !singleQuestion && !isRandomSession;
  const showUnansweredCount = !singleQuestion && (isSectionPractice || isComposeLimitedRandom);
  const batchLabel = session.batch && !isRandomSession ? ` · 第 ${session.batch.number} 组` : '';
  const modeLabel =
    isRandomSession ? '随机抽题' : session.mode === 'explicit' ? '定向练习' : '顺序刷题';
  const headerSubtitle = [
    session.title || `${currentSubject?.name || ''}${currentChapter?.name ? ` · ${currentChapter.name}` : ''}`,
    isInfiniteRandom ? '无限练习' : `${modeLabel}${batchLabel}`,
    isInfiniteRandom ? '' : `共 ${session.questionIds.length} 题`,
  ]
    .filter(Boolean)
    .join(' · ');

  // Navigator windowing if > 40 questions
  const navStart = Math.floor(sessionIdx / NAV_PAGE_SIZE) * NAV_PAGE_SIZE;
  const navEnd = Math.min(session.questionIds.length, navStart + NAV_PAGE_SIZE);
  const navSlice = session.questionIds.slice(navStart, navEnd);
  const navPage = Math.floor(sessionIdx / NAV_PAGE_SIZE) + 1;
  const navTotalPages = Math.max(1, Math.ceil(session.questionIds.length / NAV_PAGE_SIZE));
  const [navPageInput, setNavPageInput] = useState<string>(() => String(navPage));

  useEffect(() => {
    setNavPageInput(String(navPage));
  }, [navPage]);

  const applyNavPageJump = () => {
    const raw = navPageInput.trim();
    const n = Number(raw);
    if (!raw || !Number.isInteger(n) || n < 1 || n > navTotalPages) {
      showToast(`请输入 1–${navTotalPages} 之间的页码`);
      setNavPageInput(String(navPage));
      return;
    }
    jumpToIndex((n - 1) * NAV_PAGE_SIZE);
  };

  const isCurrentUnansweredFlag = Boolean(
    savedResponse?.unanswered && (!feedback || feedback.correct === null),
  );
  const isLastQuestion = sessionIdx + 1 >= session.questionIds.length;
  const infiniteAnswered = infiniteStats.correct + infiniteStats.wrong;
  const infiniteAccuracy =
    infiniteAnswered > 0 ? Math.round((infiniteStats.correct / infiniteAnswered) * 100) : null;
  const displayCorrect = isInfiniteRandom ? infiniteStats.correct : summary.correct;
  const displayWrong = isInfiniteRandom ? infiniteStats.wrong : summary.wrong;
  const infiniteWrongLabels = isInfiniteRandom
    ? Array.from(new Set(infiniteStats.wrongQuestionIds)).map(
        id => bankIndex.questions.get(id)?.sourceLabel || id,
      )
    : [];

  return (
    <div class="space-y-5 md-enter">
      {breadcrumb}
      <PageHeader
        title={title}
        subtitle={headerSubtitle}
        info={{
          title: '练习与快捷键说明',
          content: (
            <ul class="space-y-1.5 list-disc pl-5">
              <li>
                快捷键：<code class="font-mono text-[12px]">A–H</code> 选选项，
                <code class="font-mono text-[12px]">Enter</code> 提交 / 下一题
                {!isInfiniteRandom && (
                  <>
                    ，<code class="font-mono text-[12px]">← / →</code> 切题
                  </>
                )}
                ，<code class="font-mono text-[12px]">Ctrl/Cmd + Enter</code> 提交主观题。
              </li>
              <li>未作答直接跳过的题目不会计入错题本或作答统计。</li>
              <li>主观解答题需对照解析点击「会做 / 不会做」自评后，才会记入学习统计与错题本。</li>
              <li>题目内部编号仅保留在 DOM 的 <code class="font-mono text-[12px]">data-question-id</code> 属性中供调试使用。</li>
            </ul>
          ),
        }}
        actions={
          <div class="flex flex-wrap items-center gap-2">
            {canSwapBatch && !isInfiniteRandom && (
              <Button variant="tonal" size="sm" icon="refresh" onClick={onSwapBatch}>
                换一组
              </Button>
            )}
            {isInfiniteRandom && !sessionDone && (
              <Button variant="tonal" size="sm" icon="check" onClick={() => setSessionDone(true)}>
                结束本轮
              </Button>
            )}
            <Button variant="outlined" size="sm" icon="arrowLeft" onClick={onExitToHub}>
              {backLabel}
            </Button>
          </div>
        }
      />

      {/* Progress & Question Number Strip */}
      {session.questionIds.length > 0 && !singleQuestion && (
        <div class="space-y-2.5">
          <div
            class={`flex flex-wrap items-center gap-2 text-[12px] text-on-surface-variant ${
              showProgress ? 'justify-between' : 'justify-end'
            }`}
          >
            <div class="flex flex-wrap items-center gap-2">
              {showProgress && (
                <span class="tabular-nums">
                  第 {Math.min(sessionIdx + 1, session.questionIds.length)} / {session.questionIds.length} 题
                </span>
              )}
              {timed && !sessionDone && (
                <span
                  data-timer
                  role="timer"
                  class={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-medium tabular-nums ${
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
            <div class="flex items-center gap-3 tabular-nums">
              <Tooltip label={`答对 ${displayCorrect} 题`}>
                <span class="inline-flex items-center gap-1 text-success" aria-label={`答对 ${displayCorrect} 题`}>
                  <Icon name="checkCircle" size={15} />
                  {displayCorrect}
                </span>
              </Tooltip>
              <Tooltip label={`答错 ${displayWrong} 题`}>
                <span class="inline-flex items-center gap-1 text-error" aria-label={`答错 ${displayWrong} 题`}>
                  <Icon name="cancel" size={15} />
                  {displayWrong}
                </span>
              </Tooltip>
              {showUnansweredCount && (
                <Tooltip label={`未答 ${summary.unanswered} 题`}>
                  <span class="inline-flex items-center gap-1 text-on-surface-variant" aria-label={`未答 ${summary.unanswered} 题`}>
                    <Icon name="radioButtonUnchecked" size={15} />
                    {summary.unanswered}
                  </span>
                </Tooltip>
              )}
            </div>
          </div>
          {showProgress && (
            <LinearProgress
              value={sessionDone ? session.questionIds.length : Math.min(session.questionIds.length, sessionIdx + 1)}
              max={session.questionIds.length}
              label="本组刷题进度"
            />
          )}

          {!sessionDone && showQuestionNav && session.questionIds.length > 1 && (
            <div class="flex flex-wrap items-center gap-1.5" role="navigation" aria-label="题号导航">
              {navSlice.map((id, offsetIdx) => {
                const idx = navStart + offsetIdx;
                const r = session.responses[id];
                const isActive = idx === sessionIdx;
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
                    key={id}
                    type="button"
                    aria-label={`第 ${idx + 1} 题（${statusLabel}）`}
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => jumpToIndex(idx)}
                    class={`h-7 min-w-7 rounded-full px-1.5 text-[11.5px] tabular-nums cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${pillTone}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
              {session.questionIds.length > NAV_PAGE_SIZE && (
                <div class="ml-1 inline-flex flex-wrap items-center gap-1.5 text-[11px] text-on-surface-variant">
                  <button
                    type="button"
                    disabled={navStart === 0}
                    onClick={() => jumpToIndex(Math.max(0, navStart - NAV_PAGE_SIZE))}
                    class="h-7 rounded-full border border-outline-variant/60 px-2.5 cursor-pointer disabled:opacity-40 hover:bg-surface-container"
                  >
                    上页
                  </button>
                  <form
                    class="inline-flex items-center gap-1"
                    onSubmit={e => {
                      e.preventDefault();
                      applyNavPageJump();
                    }}
                  >
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={navTotalPages}
                      aria-label="跳转到指定题号页"
                      value={navPageInput}
                      onFocus={e => (e.target as HTMLInputElement).select()}
                      onInput={e => setNavPageInput((e.target as HTMLInputElement).value)}
                      onBlur={() => {
                        if (!navPageInput.trim()) setNavPageInput(String(navPage));
                      }}
                      class="h-7 w-12 rounded-full border border-outline-variant bg-surface-lowest px-2 text-center text-[11.5px] font-medium tabular-nums text-on-surface outline-none focus:border-primary [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    />
                    <span class="tabular-nums">/ {navTotalPages} 页</span>
                    <IconButton
                      type="submit"
                      icon="arrowRight"
                      label="跳转到指定页"
                      variant="tonal"
                      size={14}
                      class="!h-7 !w-7"
                    />
                  </form>
                  <button
                    type="button"
                    disabled={navEnd >= session.questionIds.length}
                    onClick={() => jumpToIndex(navEnd)}
                    class="h-7 rounded-full border border-outline-variant/60 px-2.5 cursor-pointer disabled:opacity-40 hover:bg-surface-container"
                  >
                    下页
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {sessionDone ? (
        <Card tone="low" padding="lg" class="space-y-5 md-enter">
          <div class="text-center space-y-2">
            <div class="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-success-container text-on-success-container">
              <Icon name="check" size={28} />
            </div>
            <h2 class="text-[22px] font-bold text-on-surface">
              {timeUp
                ? isInfiniteRandom
                  ? '时间到 · 本轮练习结束'
                  : '时间到 · 本组练习结束'
                : isInfiniteRandom
                  ? '本轮练习结束'
                  : '本组练习结束'}
            </h2>
            <p class="text-[13.5px] text-on-surface-variant">
              {isInfiniteRandom
                ? timeUp
                  ? '限时已到，练习已自动结束；跳过题目不计入对错。'
                  : infiniteAnswered > 0
                    ? `本轮已答 ${infiniteAnswered} 题，正确率 ${infiniteAccuracy}%；跳过题目不计入对错。`
                    : '本轮暂无已评作答；跳过题目不计入对错。'
                : timeUp
                  ? '限时已到，练习已自动结束；未答题目不会计入错题或作答记录。'
                  : summary.answered > 0
                    ? `已答正确率 ${summary.accuracy}%，未答题目不会计入错题或作答记录。`
                    : '本组暂无已评作答，未答题目不会计入错题或作答记录。'}
            </p>
          </div>

          {isInfiniteRandom ? (
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div class="rounded-2xl border border-outline-variant/60 bg-surface-lowest p-3.5 text-center">
                <div class="text-[12px] text-on-surface-variant">已答</div>
                <div class="mt-1 text-[22px] font-semibold tabular-nums">{infiniteAnswered}</div>
              </div>
              <div class="rounded-2xl border border-success/40 bg-success-container/30 p-3.5 text-center">
                <div class="text-[12px] text-on-success-container">答对</div>
                <div class="mt-1 text-[22px] font-semibold tabular-nums text-on-success-container">
                  {infiniteStats.correct}
                </div>
              </div>
              <div class="rounded-2xl border border-error/40 bg-error-container/30 p-3.5 text-center">
                <div class="text-[12px] text-on-error-container">答错</div>
                <div class="mt-1 text-[22px] font-semibold tabular-nums text-on-error-container">
                  {infiniteStats.wrong}
                </div>
              </div>
              <div class="rounded-2xl border border-primary/40 bg-primary-container/30 p-3.5 text-center">
                <div class="text-[12px] text-on-primary-container">正确率</div>
                <div class="mt-1 text-[22px] font-semibold tabular-nums text-on-primary-container">
                  {infiniteAccuracy === null ? '—' : `${infiniteAccuracy}%`}
                </div>
              </div>
            </div>
          ) : (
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
          )}

          {isInfiniteRandom ? (
            infiniteWrongLabels.length > 0 && (
              <div class="rounded-2xl border border-outline-variant/50 bg-surface-lowest p-4">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-[12px] font-medium text-error">答错题回顾：</span>
                  {infiniteWrongLabels.slice(0, 12).map((label, idx) => (
                    <Chip key={`${label}-${idx}`} tone="error" wrap>
                      {label}
                    </Chip>
                  ))}
                  {infiniteWrongLabels.length > 12 && (
                    <span class="text-[12px] text-on-surface-variant">
                      等共 {infiniteWrongLabels.length} 题
                    </span>
                  )}
                </div>
              </div>
            )
          ) : (
            (summary.wrongIndices.length > 0 || summary.unansweredIndices.length > 0) && (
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
                        第 {i + 1} 题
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
                        第 {i + 1} 题
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          )}

          <div class="flex flex-wrap justify-center gap-2.5 pt-1">
            {!isInfiniteRandom && canSwapBatch && (
              <Button variant="filled" icon="refresh" onClick={onSwapBatch}>
                换一组
              </Button>
            )}
            {isInfiniteRandom && !timeUp && (
              <Button variant="filled" icon="play" onClick={() => setSessionDone(false)}>
                继续本轮
              </Button>
            )}
            {!isInfiniteRandom && !timeUp && summary.unansweredIndices.length > 0 && (
              <Button
                variant={canSwapBatch ? 'tonal' : 'filled'}
                icon="play"
                onClick={() => jumpToIndex(summary.unansweredIndices[0])}
              >
                补做未答题（{summary.unansweredIndices.length}）
              </Button>
            )}
            <Button variant="outlined" icon="refresh" onClick={retryCurrentBatch}>
              {isInfiniteRandom ? '重练本轮' : '重练本组'}
            </Button>
            <Button variant="outlined" onClick={onExitToHub}>
              {doneExitLabel}
            </Button>
          </div>
        </Card>
      ) : loading ? (
        <Card>
          <p class="py-10 text-center text-[14px] text-on-surface-variant">正在按需加载题目正文与公式…</p>
        </Card>
      ) : loadError ? (
        <Card>
          <p class="text-[14px] text-error">{loadError}</p>
          <p class="mt-2 text-[13px] text-on-surface-variant">
            提示：请先运行构建脚本生成 `_site/question-content/` 分包，或通过静态站点服务器访问。
          </p>
        </Card>
      ) : !question ? (
        <Card>
          <p class="py-8 text-center text-[14px] text-on-surface-variant">该范围暂无题目。</p>
        </Card>
      ) : (
        <Card padding="lg" class="space-y-5" data-question-id={question.id}>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <Chip tone={questionTypeChipTone(question.type)}>
                {QUESTION_TYPE_LABELS[question.type] || '单选题'}
              </Chip>
              {question.difficulty && <Chip>{question.difficulty}</Chip>}
              {isCurrentUnansweredFlag && <Chip tone="warning">未答</Chip>}
            </div>
            {(() => {
              const isFav = (state.favorites ?? []).includes(question.id);
              return (
                <IconButton
                  icon={isFav ? 'bookmarkFill' : 'bookmark'}
                  label={isFav ? '取消收藏' : '收藏'}
                  active={isFav}
                  pressed={isFav}
                  class="!h-9 !w-9"
                  onClick={() => toggleQuestionFavorite(question.id)}
                />
              );
            })()}
          </div>

          <div class="min-w-0 max-w-full overflow-x-auto text-[16px] leading-relaxed text-on-surface">
            <RichHtml html={question.stem} />
          </div>

          {/* Options */}
          {Array.isArray(question.options) && question.options.length > 0 && (() => {
            const isMultiple = question.type === 'multiple';
            const answerList = (Array.isArray(question.answer) ? question.answer : [question.answer]).filter(
              (v: unknown): v is string => v != null,
            );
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
                disabled={!!feedback}
                placeholder="输入答案后按 Enter 或点击提交"
                onInput={e => setFillValue((e.target as HTMLInputElement).value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') submitAnswer();
                }}
                class="h-11 w-full max-w-md rounded-xl border border-outline-variant bg-surface-lowest px-4 text-[15px] text-on-surface outline-none focus:border-primary"
              />
            </label>
          )}

          {/* Subjective / Solution Answering Area */}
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
                    readOnly={feedback?.correct !== null && feedback !== null}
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
                    questionId={question.id}
                    height={300}
                    placeholder="手写区"
                    questionHeader={<RichHtml html={question.stem} mathMode="compact" />}
                    onInkChange={setHasHandwriting}
                  />
                </Suspense>
              )}
            </div>
          )}

          {/* Optional Scratchpad for Objective / Fill Questions */}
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
                      questionId={question.id}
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

          {/* Action Bar: always includes Next (marks unanswered if not graded) */}
          <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant/50">
            <div class="flex items-center gap-1.5">
              {!singleQuestion && !isInfiniteRandom && (
                <Button variant="outlined" size="sm" icon="arrowLeft" disabled={sessionIdx === 0} onClick={goPrev}>
                  上一题
                </Button>
              )}
              <IconButton
                icon={uncertain ? 'flagFill' : 'flag'}
                label={uncertain ? '取消拿不准标记' : '标记为拿不准'}
                active={uncertain}
                pressed={uncertain}
                disabled={!!feedback}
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
                  <Button variant="filled" onClick={() => submitAnswer()}>
                    {question.type === 'solution' ? '查看解析' : '提交答案'}
                  </Button>
                  {!singleQuestion && (
                    <Button variant="tonal" icon="arrowRight" onClick={goNext}>
                      {isInfiniteRandom
                        ? '下一题'
                        : isLastQuestion
                          ? '完成本组'
                          : '下一题'}
                    </Button>
                  )}
                </>
              ) : (
                !singleQuestion && (
                  <Button
                    variant={feedback.correct === null ? 'tonal' : 'filled'}
                    icon="arrowRight"
                    onClick={goNext}
                  >
                    {isInfiniteRandom
                      ? '下一题'
                      : isLastQuestion
                        ? feedback.correct === null
                          ? '完成本组'
                          : '查看结果'
                        : '下一题'}
                  </Button>
                )
              )}
            </div>
          </div>

          {/* Inline AI Model & Reasoning Effort Quick Switcher (strictly hidden when AI is not ready) */}
          {showAi && (
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-outline-variant/50 bg-surface-low/60 px-3 py-1.5 text-[12px]">
              <div class="flex flex-wrap items-center gap-2">
                <Tooltip label="AI 模型与思考强度">
                  <span class="inline-flex items-center text-primary">
                    <Icon name="sparkle" size={15} />
                  </span>
                </Tooltip>
                <select
                  aria-label="刷题页切换 AI 模型"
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
                    aria-label="刷题页切换思考强度"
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
                      ? `回答有误 · 参考答案：${Array.isArray(question.answer) ? question.answer.join('、') : question.answer ?? '见解析'}`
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
                  {showAi && feedback.correct === true && (
                    <Button
                      variant={uncertain ? 'filled' : 'tonal'}
                      size="sm"
                      icon="sparkle"
                      onClick={() => triggerAi('deepen')}
                    >
                      {uncertain ? 'AI 详解（复盘拿不准）' : 'AI 详解 / 追问'}
                    </Button>
                  )}
                  {showAi && (
                    <Button
                      variant="outlined"
                      size="sm"
                      icon="sparkle"
                      onClick={() => onNavigate(`#/ai-practice?from=${encodeURIComponent(question.id)}`)}
                    >
                      举一反三
                    </Button>
                  )}
                  {feedback.correct === true &&
                    state.mistakes?.[question.id] &&
                    !state.mistakes[question.id].resolved && (
                      <Button
                        variant="tonal"
                        size="sm"
                        icon="check"
                        onClick={() => {
                          updateStudyState(
                            prev => ({
                              ...prev,
                              mistakes: {
                                ...(prev.mistakes ?? {}),
                                [question.id]: {
                                  ...prev.mistakes[question.id],
                                  resolved: true,
                                  resolvedAt: Date.now(),
                                },
                              },
                            }),
                            { immediate: true },
                          );
                          showToast('已标记为掌握');
                        }}
                      >
                        标记已掌握
                      </Button>
                    )}
                </div>
              </div>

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
                question={question}
                subjectName={currentSubject?.name}
                chapterName={currentChapter?.name}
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
                wrongCount={state.mistakes?.[question.id]?.wrongCount ?? 0}
                hasHandwriting={hasHandwriting}
                isSolutionHandwritingMode={question.type === 'solution' && solutionMode === 'handwriting'}
                canSelfGrade={question.type === 'solution' && (!feedback || feedback.correct === null)}
                onApplySelfGrade={selfGrade}
                onNavigateSettings={() => onNavigate('#/ai-settings')}
                onClose={() => {
                  if (question?.id) aiActiveQuestionIds.delete(question.id);
                  setAiPanelOpen(false);
                  setAiTrigger(null);
                }}
                onThreadCleared={() => {
                  if (question?.id) aiActiveQuestionIds.delete(question.id);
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
