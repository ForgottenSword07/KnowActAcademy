import { Suspense, lazy } from 'preact/compat';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getBankIndex, judge, recordAttempt } from '@/domain/bank';
import {
  QUESTION_TYPE_LABELS,
  markQuestionUnanswered,
  summarizePracticeSession,
  type PracticeResponse,
  type PracticeSession,
} from '@/domain/practice';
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
import { Button, Card, Chip, LinearProgress, PageHeader } from '@/design-system/components';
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

interface PracticeSessionViewProps {
  bank: any;
  state: any;
  session: PracticeSession;
  canSwapBatch: boolean;
  onUpdateSession: (updater: (prev: PracticeSession) => PracticeSession, immediate?: boolean) => void;
  onSwapBatch: () => void;
  onExitToHub: () => void;
  onNavigate: (href: string) => void;
}

export default function PracticeSessionView({
  bank,
  state,
  session,
  canSwapBatch,
  onUpdateSession,
  onSwapBatch,
  onExitToHub,
  onNavigate,
}: PracticeSessionViewProps) {
  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);
  const summary = useMemo(() => summarizePracticeSession(session, bank), [session, bank]);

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

  // Reset completion view whenever a new session / swapped batch arrives
  useEffect(() => {
    if (prevSessionIdRef.current !== session.id) {
      prevSessionIdRef.current = session.id;
      setSessionDone(false);
    }
  }, [session.id]);

  const aiStatus = useAiStatus();
  const showAi = aiStatus.ready;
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
      if (!showAi || !question?.id) return;
      aiActiveQuestionIds.add(question.id);
      aiTriggerSeqRef.current += 1;
      setAiPanelOpen(true);
      setAiTrigger({ mode, seq: aiTriggerSeqRef.current });
    },
    [showAi, question?.id],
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
    if (nextIdx < 0 || nextIdx >= session.questionIds.length) return;
    setSessionDone(false);
    onUpdateSession(prev => ({
      ...prev,
      index: nextIdx,
    }));
  };

  const goNext = () => {
    const isGradedBoolean = Boolean(feedback && typeof feedback.correct === 'boolean');
    const draft = captureCurrentDraft();
    const isLast = sessionIdx + 1 >= session.questionIds.length;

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
    }
  };

  const goPrev = () => {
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
  }, [question, feedback, selected, multiSelected, fillValue, solutionDraft, uncertain, sessionDone, sessionIdx]);

  const isRandomSession = session.mode === 'random' || session.scope?.order === 'random';
  const batchLabel = session.batch && !isRandomSession ? ` · 第 ${session.batch.number} 组` : '';
  const modeLabel =
    isRandomSession ? '随机抽题' : session.mode === 'explicit' ? '定向练习' : '顺序刷题';
  const headerSubtitle = [
    session.title || `${currentSubject?.name || ''}${currentChapter?.name ? ` · ${currentChapter.name}` : ''}`,
    `${modeLabel}${batchLabel}`,
    `共 ${session.questionIds.length} 题`,
  ]
    .filter(Boolean)
    .join(' · ');

  // Navigator windowing if > 40 questions
  const navStart = Math.floor(sessionIdx / NAV_PAGE_SIZE) * NAV_PAGE_SIZE;
  const navEnd = Math.min(session.questionIds.length, navStart + NAV_PAGE_SIZE);
  const navSlice = session.questionIds.slice(navStart, navEnd);

  const isCurrentUnansweredFlag = Boolean(
    savedResponse?.unanswered && (!feedback || feedback.correct === null),
  );
  const isLastQuestion = sessionIdx + 1 >= session.questionIds.length;

  return (
    <div class="space-y-5 md-enter">
      <PageHeader
        title="刷题练习"
        subtitle={headerSubtitle}
        actions={
          <div class="flex flex-wrap items-center gap-2">
            {canSwapBatch && (
              <Button variant="tonal" size="sm" icon="refresh" onClick={onSwapBatch}>
                换一组
              </Button>
            )}
            <Button variant="outlined" size="sm" icon="arrowLeft" onClick={onExitToHub}>
              返回入口
            </Button>
          </div>
        }
      />

      {/* Progress & Question Number Strip */}
      {session.questionIds.length > 0 && (
        <div class="space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2 text-[12px] text-on-surface-variant">
            <span class="tabular-nums">
              第 {Math.min(sessionIdx + 1, session.questionIds.length)} / {session.questionIds.length} 题
            </span>
            <span class="tabular-nums">
              已答 {summary.answered} · 答对 {summary.correct} · 答错 {summary.wrong} · 未答 {summary.unanswered}
            </span>
          </div>
          <LinearProgress
            value={sessionDone ? session.questionIds.length : summary.answered}
            max={session.questionIds.length}
            label="本组已答进度"
          />

          {!sessionDone && session.questionIds.length > 1 && (
            <div class="flex flex-wrap items-center gap-1.5" role="navigation" aria-label="题号导航">
              {navSlice.map((id, offsetIdx) => {
                const idx = navStart + offsetIdx;
                const r = session.responses[id];
                const isActive = idx === sessionIdx;
                let pillTone =
                  'border-outline-variant/60 bg-surface-lowest text-on-surface-variant hover:bg-surface-container';
                let statusLabel = '未看';
                if (r?.graded && r.correct === true) {
                  pillTone = 'border-success/50 bg-success-container text-on-success-container';
                  statusLabel = '答对';
                } else if (r?.graded && r.correct === false) {
                  pillTone = 'border-error/50 bg-error-container text-on-error-container';
                  statusLabel = '答错';
                } else if (r?.unanswered) {
                  pillTone = 'border-dashed border-warning bg-warning-container/40 text-on-warning-container';
                  statusLabel = '未答';
                }
                return (
                  <button
                    key={id}
                    type="button"
                    aria-label={`第 ${idx + 1} 题（${statusLabel}）`}
                    aria-current={isActive ? 'true' : undefined}
                    onClick={() => jumpToIndex(idx)}
                    class={`h-7 min-w-7 rounded-full border px-1.5 text-[11.5px] font-medium tabular-nums cursor-pointer transition-colors ${pillTone} ${
                      isActive ? 'ring-2 ring-primary ring-offset-1 ring-offset-surface' : ''
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
              {session.questionIds.length > NAV_PAGE_SIZE && (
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
                    disabled={navEnd >= session.questionIds.length}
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
      )}

      {sessionDone ? (
        <Card tone="low" padding="lg" class="space-y-5 md-enter">
          <div class="text-center space-y-2">
            <div class="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-success-container text-on-success-container">
              <Icon name="check" size={28} />
            </div>
            <h2 class="text-[22px] font-bold text-on-surface">本组练习结束</h2>
            <p class="text-[13.5px] text-on-surface-variant">
              {summary.answered > 0
                ? `已答正确率 ${summary.accuracy}%，未答题目不会计入错题或作答记录。`
                : '本组暂无已评作答，未答题目不会计入错题或作答记录。'}
            </p>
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
                      onClick={() => jumpToIndex(i)}
                      class="rounded-full border border-error/50 bg-error-container/50 px-2.5 py-0.5 text-[12px] font-medium text-on-error-container cursor-pointer hover:brightness-95"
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
                      onClick={() => jumpToIndex(i)}
                      class="rounded-full border border-dashed border-warning bg-warning-container/40 px-2.5 py-0.5 text-[12px] font-medium text-on-warning-container cursor-pointer hover:brightness-95"
                    >
                      第 {i + 1} 题
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div class="flex flex-wrap justify-center gap-2.5 pt-1">
            {canSwapBatch && (
              <Button variant="filled" icon="refresh" onClick={onSwapBatch}>
                换一组
              </Button>
            )}
            {summary.unansweredIndices.length > 0 && (
              <Button
                variant={canSwapBatch ? 'tonal' : 'filled'}
                icon="play"
                onClick={() => jumpToIndex(summary.unansweredIndices[0])}
              >
                补做未答题（{summary.unansweredIndices.length}）
              </Button>
            )}
            <Button variant="outlined" icon="refresh" onClick={retryCurrentBatch}>
              重练本组
            </Button>
            <Button variant="outlined" onClick={onExitToHub}>
              返回刷题入口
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
        <Card padding="lg" class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <Chip tone={question.type === 'multiple' ? 'warning' : 'primary'}>
                {QUESTION_TYPE_LABELS[question.type] || '单选题'}
              </Chip>
              {question.difficulty && <Chip>{question.difficulty}</Chip>}
              {isCurrentUnansweredFlag && <Chip tone="warning">未答</Chip>}
              {question.id && <span class="text-[11px] font-mono text-on-surface-variant">{question.id}</span>}
            </div>
            {(() => {
              const isFav = (state.favorites ?? []).includes(question.id);
              return (
                <Button
                  variant={isFav ? 'tonal' : 'outlined'}
                  size="sm"
                  icon={isFav ? 'bookmarkFill' : 'bookmark'}
                  aria-pressed={isFav}
                  onClick={() => toggleQuestionFavorite(question.id)}
                >
                  {isFav ? '已收藏' : '收藏'}
                </Button>
              );
            })()}
          </div>

          <div class="min-w-0 max-w-full overflow-x-auto text-[16px] leading-relaxed text-on-surface">
            <RichHtml html={question.stem} />
          </div>

          {/* Options */}
          {Array.isArray(question.options) && question.options.length > 0 && (() => {
            const isMultiple = question.type === 'multiple';
            return (
              <div class="space-y-2.5">
                {isMultiple && (
                  <div class="flex items-center justify-between gap-2 text-[12px] text-on-surface-variant">
                    <span>多选题 · 可选择多个选项</span>
                    {!feedback && multiSelected.length > 0 && (
                      <span class="font-medium text-primary tabular-nums">已选 {multiSelected.length} 项</span>
                    )}
                  </div>
                )}
                <div
                  class="space-y-2.5"
                  role={isMultiple ? 'group' : 'radiogroup'}
                  aria-label="选项"
                >
                  {question.options.map((opt: any, idx: number) => {
                    const value = opt.id ?? opt.label ?? OPTION_KEYS[idx];
                    const label = OPTION_KEYS[idx] ?? value;
                    const isSelected = isMultiple ? multiSelected.includes(value) : selected === value;
                    const answerList = Array.isArray(question.answer) ? question.answer : [question.answer];
                    const isRight = feedback && answerList.includes(value);
                    const isWrong = feedback && isSelected && !isRight;

                    return (
                      <button
                        key={value}
                        type="button"
                        role={isMultiple ? 'checkbox' : 'radio'}
                        aria-checked={isSelected}
                        disabled={!!feedback}
                        onClick={() => {
                          if (isMultiple) {
                            setMultiSelected(prev =>
                              prev.includes(value) ? prev.filter(v => v !== value) : [...prev, value],
                            );
                          } else {
                            setSelected(value);
                          }
                        }}
                        class={`md-press flex w-full items-start gap-3 rounded-2xl border px-4 py-3 text-left cursor-pointer disabled:cursor-default ${
                          isRight
                            ? 'border-success bg-success-container/60 text-on-success-container'
                            : isWrong
                              ? 'border-error bg-error-container/60 text-on-error-container'
                              : isSelected
                                ? 'border-primary bg-primary-container/60 text-on-primary-container'
                                : 'border-outline-variant/70 bg-surface-low/50 text-on-surface hover:bg-surface-container'
                        }`}
                      >
                        <span
                          class={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center text-[12px] font-semibold ${
                            isMultiple ? 'rounded-md border-2' : 'rounded-full'
                          } ${
                            isRight
                              ? `${isMultiple ? 'border-transparent ' : ''}bg-success text-on-success`
                              : isWrong
                                ? `${isMultiple ? 'border-transparent ' : ''}bg-error text-on-error`
                                : isSelected
                                  ? `${isMultiple ? 'border-transparent ' : ''}bg-primary text-on-primary`
                                  : isMultiple
                                    ? 'border-outline/60 bg-surface-lowest text-on-surface-variant'
                                    : 'bg-surface-highest text-on-surface-variant'
                          }`}
                        >
                          {label}
                        </span>
                        <RichHtml html={opt.text} class="min-w-0 flex-1 overflow-x-auto text-[15px]" />
                        {isMultiple && (
                          <span
                            aria-hidden="true"
                            class={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border-2 transition-colors ${
                              isRight
                                ? 'border-success bg-success text-on-success'
                                : isWrong
                                  ? 'border-error bg-error text-on-error'
                                  : isSelected
                                    ? 'border-primary bg-primary text-on-primary'
                                    : 'border-outline-variant bg-surface-lowest text-transparent'
                            }`}
                          >
                            {(isSelected || isRight) && <Icon name="check" size={13} />}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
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
              <div class="flex flex-wrap items-center justify-between gap-2 text-[13px] text-on-surface-variant">
                <span class="font-medium text-on-surface">作答区 / 解题思路草稿</span>
                <div class="inline-flex rounded-full bg-surface-container p-0.5 text-[12px]">
                  <button
                    type="button"
                    onClick={() => setSolutionMode('text')}
                    class={`rounded-full px-3 py-1 font-medium transition-colors ${
                      solutionMode === 'text'
                        ? 'bg-surface-lowest text-on-surface shadow-sm'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    文字作答
                  </button>
                  <button
                    type="button"
                    onClick={() => setSolutionMode('handwriting')}
                    class={`rounded-full px-3 py-1 font-medium transition-colors ${
                      solutionMode === 'handwriting'
                        ? 'bg-surface-lowest text-on-surface shadow-sm'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    手写板
                  </button>
                </div>
              </div>

              {solutionMode === 'text' ? (
                <>
                  <textarea
                    value={solutionDraft}
                    readOnly={feedback?.correct !== null && feedback !== null}
                    rows={5}
                    placeholder="在此写下你的解题步骤、关键公式或最终结论（可选，自评时会随作答记录保存）…"
                    onInput={e => setSolutionDraft((e.target as HTMLTextAreaElement).value)}
                    onKeyDown={e => {
                      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !feedback) {
                        e.preventDefault();
                        submitAnswer();
                      }
                    }}
                    class="w-full min-h-[120px] resize-y rounded-2xl border border-outline-variant bg-surface-lowest px-4 py-3 text-[15px] leading-relaxed text-on-surface outline-none focus:border-primary read-only:bg-surface-low read-only:text-on-surface-variant"
                  />
                  <div class="flex items-center justify-between text-[12px] text-on-surface-variant">
                    <span>自评后才会记入学习统计与错题本</span>
                    <span class="tabular-nums">{solutionDraft.length} 字</span>
                  </div>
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
                    placeholder="支持触控笔压感、鼠标与触控书写（自动保存在本机）"
                    questionHeader={<RichHtml html={question.stem} />}
                    onInkChange={setHasHandwriting}
                  />
                </Suspense>
              )}
            </div>
          )}

          {/* Optional Scratchpad for Objective / Fill Questions */}
          {question.type !== 'solution' && (
            <div class="space-y-2">
              <button
                type="button"
                onClick={() => setScratchpadOpen(v => !v)}
                aria-expanded={scratchpadOpen}
                class="inline-flex items-center gap-1.5 rounded-full bg-surface-container px-3 py-1 text-[12px] font-medium text-on-surface-variant hover:bg-surface-high hover:text-on-surface transition-colors"
              >
                <span>{scratchpadOpen ? '收起草稿纸' : '打开草稿纸'}</span>
              </button>
              {scratchpadOpen && (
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
                    placeholder="草稿纸：支持触控笔压感、鼠标与触控书写"
                    questionHeader={<RichHtml html={question.stem} />}
                    onInkChange={setHasHandwriting}
                  />
                </Suspense>
              )}
            </div>
          )}

          {/* Action Bar: always includes Next (marks unanswered if not graded) */}
          <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant/50">
            <div class="flex items-center gap-2">
              <Button variant="outlined" size="sm" icon="arrowLeft" disabled={sessionIdx === 0} onClick={goPrev}>
                上一题
              </Button>
              <label class="inline-flex items-center gap-1.5 text-[13px] text-on-surface-variant cursor-pointer select-none px-2">
                <input
                  type="checkbox"
                  checked={uncertain}
                  disabled={!!feedback}
                  onChange={e => setUncertain((e.target as HTMLInputElement).checked)}
                  class="accent-primary"
                />
                拿不准
              </label>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              {showAi && !feedback && (
                <Button variant="tonal" size="sm" icon="sparkle" onClick={() => triggerAi('hint')}>
                  给点提示
                </Button>
              )}
              {showAi && !feedback && question.type === 'solution' && (
                <Button variant="outlined" size="sm" icon="sparkle" onClick={() => triggerAi('grade')}>
                  AI 批改
                </Button>
              )}
              {!feedback ? (
                <>
                  <Button variant="filled" onClick={() => submitAnswer()}>
                    {question.type === 'solution' ? '查看解析' : '提交答案'}
                  </Button>
                  <Button variant="tonal" icon="arrowRight" onClick={goNext}>
                    {isLastQuestion ? '完成本组' : '下一题'}
                  </Button>
                </>
              ) : (
                <Button
                  variant={feedback.correct === null ? 'tonal' : 'filled'}
                  icon="arrowRight"
                  onClick={goNext}
                >
                  {isLastQuestion
                    ? feedback.correct === null
                      ? '完成本组'
                      : '查看结果'
                    : '下一题'}
                </Button>
              )}
            </div>
          </div>

          {/* Inline AI Model & Reasoning Effort Quick Switcher (strictly hidden when AI is not ready) */}
          {showAi && (
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-outline-variant/50 bg-surface-low/60 px-3.5 py-2 text-[12px]">
              <div class="flex flex-wrap items-center gap-2.5">
                <span class="inline-flex items-center gap-1 font-medium text-on-surface-variant">
                  <Icon name="sparkle" size={14} class="text-primary" />
                  AI 参数
                </span>
                <label class="inline-flex items-center gap-1.5 text-on-surface-variant">
                  <span>模型</span>
                  <select
                    aria-label="刷题页切换 AI 模型"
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
                </label>

                {activeAiHasReasoning ? (
                  <label class="inline-flex items-center gap-1.5 text-on-surface-variant">
                    <span>思考强度</span>
                    <select
                      aria-label="刷题页切换思考强度"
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
                  </label>
                ) : (
                  <span class="rounded-full bg-surface-container px-2.5 py-0.5 text-[11px] text-on-surface-variant">
                    当前模型无思考强度参数
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => onNavigate('#/ai-settings')}
                class="text-[11.5px] font-medium text-primary hover:underline cursor-pointer"
              >
                配置
              </button>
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
                      {showAi && (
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
                  {showAi && question.type === 'fill' && feedback.correct === false && (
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

          {/* Lazy-loaded AI Assistant Panel (strictly never rendered or fetched when AI is unconfigured/offline) */}
          {showAi && aiPanelOpen && (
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
                onClose={() => setAiPanelOpen(false)}
              />
            </Suspense>
          )}
        </Card>
      )}
    </div>
  );
}
