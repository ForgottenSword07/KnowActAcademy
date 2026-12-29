import { Suspense, lazy } from 'preact/compat';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getBankIndex, judge, recordAttempt, topLevelChapters } from '@/domain/bank';
import { hydrateQuestionMedia, loadQuestionContent, loadedQuestion, prepareRichHtml } from '@/infra/question-content';
import { loadMath, renderMathIn } from '@/infra/resources';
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
import { showToast, updateStudyState, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';
import type { AiMode } from '@/domain/ai-prompts';
import type { AiTriggerRequest } from './AiAssistantPanel';

const HandwritingPad = lazy(() => import('./HandwritingPad'));
const AiAssistantPanel = lazy(() => import('./AiAssistantPanel'));

// Tracks question IDs that opened an AI thread in this browser session (in-memory only)
const aiActiveQuestionIds = new Set<string>();

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

function RichHtml({ html, class: className = '' }: { html: string; class?: string }) {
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
        /* KaTeX optional fallback */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [html]);

  return <div ref={ref} class={`rich-content ${className}`} />;
}

export default function PracticePage({ query, navigate }: FeaturePageProps) {
  const { bank, state } = useAppState();
  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);

  const subjectId = query.get('subject') || bank.subjects?.[0]?.id || '';
  const chapterId = query.get('chapter') || '';
  const idsParam = query.get('ids') || '';
  const explicitIds = useMemo(
    () => idsParam.split(',').map(s => s.trim()).filter(id => id && bankIndex.questions.has(id)),
    [idsParam, bankIndex],
  );
  const subject = useMemo(
    () => bank.subjects?.find((s: any) => s.id === subjectId) ?? bank.subjects?.[0],
    [bank.subjects, subjectId],
  );
  const chapters = useMemo(() => topLevelChapters(subject), [subject]);

  // Build candidate question ID pool (explicit `?ids=` takes priority, else chapter/subject)
  const pool = useMemo(() => {
    if (explicitIds.length) {
      return explicitIds.map(id => bankIndex.questions.get(id)).filter(Boolean);
    }
    if (!subject) return [];
    if (chapterId) {
      return bankIndex.chapterQuestions?.get(subject.id)?.get(chapterId) ?? [];
    }
    return bankIndex.subjectQuestions?.get(subject.id) ?? [];
  }, [explicitIds, bankIndex, subject, chapterId]);

  const [sessionIdx, setSessionIdx] = useState(0);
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
  const [sessionDone, setSessionDone] = useState(false);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [hasHandwriting, setHasHandwriting] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiTrigger, setAiTrigger] = useState<AiTriggerRequest | null>(null);
  const aiTriggerSeqRef = useRef(0);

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

  // Sample up to 10 questions (or use full explicit list up to 20)
  const sessionIds = useMemo(
    () => (explicitIds.length ? pool.slice(0, 20) : pool.slice(0, 10)).map((q: any) => q.id),
    [explicitIds.length, pool],
  );

  useEffect(() => {
    setSessionIdx(0);
    setSessionDone(false);
    setAnsweredCount(0);
    setCorrectCount(0);
  }, [subjectId, chapterId, idsParam]);

  const currentId = sessionIds[sessionIdx];

  useEffect(() => {
    if (!currentId) {
      setQuestion(null);
      return;
    }
    setSelected('');
    setMultiSelected([]);
    setFillValue('');
    setSolutionDraft('');
    setUncertain(false);
    setFeedback(null);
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
  }, [bank, currentId]);

  const goNext = () => {
    if (sessionIdx + 1 >= sessionIds.length) {
      setSessionDone(true);
    } else {
      setSessionIdx(i => i + 1);
    }
  };

  const goPrev = () => {
    if (sessionIdx > 0) setSessionIdx(i => i - 1);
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
    setAnsweredCount(c => c + 1);
    if (correct === true) setCorrectCount(c => c + 1);

    updateStudyState(
      prev => {
        const next = { ...prev, attempts: [...prev.attempts], mistakes: { ...prev.mistakes } };
        recordAttempt(next, question, userAnswer, correct, { mode: 'practice', uncertain });
        return next;
      },
      { immediate: true },
    );
  };

  const selfGrade = (correct: boolean) => {
    if (!question) return;
    setFeedback({ correct, showAnalysis: true });
    setAnsweredCount(c => c + 1);
    if (correct) setCorrectCount(c => c + 1);
    const answerText = solutionDraft.trim() || (correct ? '会做' : '不会做');
    updateStudyState(
      prev => {
        const next = { ...prev, attempts: [...prev.attempts], mistakes: { ...prev.mistakes } };
        recordAttempt(next, question, answerText, correct, {
          mode: 'practice',
          manual: true,
          uncertain,
        });
        return next;
      },
      { immediate: true },
    );
  };

  // Keyboard shortcuts (A-D, Enter, Left/Right)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (!question || sessionDone) return;
      const key = e.key.toUpperCase();
      if (['single', 'choice', 'judge'].includes(question.type) && !feedback) {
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
      } else if (e.key === 'ArrowRight' && feedback) {
        goNext();
      } else if (e.key === 'ArrowLeft') {
        goPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [question, feedback, selected, multiSelected, fillValue, uncertain, sessionDone, sessionIdx]);

  if (!bank.questions?.length) {
    return (
      <div class="space-y-4">
        <PageHeader title="刷题练习" subtitle="尚未加载题库" />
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
    <div class="space-y-5 md-enter">
      <PageHeader
        title="刷题练习"
        subtitle={
          subject
            ? `${subject.name}${chapterId ? ` · ${chapters.find((c: any) => c.id === chapterId)?.name || ''}` : ' · 综合抽题'}（共 ${pool.length.toLocaleString()} 题，本轮 ${sessionIds.length} 题）`
            : undefined
        }
        actions={
          <div class="flex flex-wrap gap-2">
            <select
              aria-label="选择科目"
              value={subject?.id || ''}
              onChange={e => navigate(`#/practice?subject=${encodeURIComponent((e.target as HTMLSelectElement).value)}`)}
              class="h-9 rounded-full border border-outline-variant bg-surface-lowest px-3.5 text-[13px] text-on-surface outline-none focus:border-primary"
            >
              {(bank.subjects ?? []).map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              aria-label="选择章节"
              value={chapterId}
              onChange={e => {
                const nextCh = (e.target as HTMLSelectElement).value;
                const base = `#/practice?subject=${encodeURIComponent(subject?.id || '')}`;
                navigate(nextCh ? `${base}&chapter=${encodeURIComponent(nextCh)}` : base);
              }}
              class="h-9 max-w-[200px] rounded-full border border-outline-variant bg-surface-lowest px-3.5 text-[13px] text-on-surface outline-none focus:border-primary"
            >
              <option value="">全部章节</option>
              {chapters.map((ch: any) => (
                <option key={ch.id} value={ch.id}>
                  {ch.name}
                </option>
              ))}
            </select>
          </div>
        }
      />

      {sessionIds.length > 0 && (
        <div class="space-y-1.5">
          <div class="flex items-center justify-between text-[12px] text-on-surface-variant">
            <span>
              第 {Math.min(sessionIdx + 1, sessionIds.length)} / {sessionIds.length} 题
            </span>
            <span>
              本轮已答 {answeredCount} · 答对 {correctCount}
            </span>
          </div>
          <LinearProgress
            value={sessionDone ? sessionIds.length : sessionIdx + (feedback ? 1 : 0)}
            max={sessionIds.length}
            label="本轮练习进度"
          />
        </div>
      )}

      {sessionDone ? (
        <Card tone="low" padding="lg" class="text-center space-y-4 md-enter">
          <div class="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-success-container text-on-success-container">
            <Icon name="check" size={28} />
          </div>
          <h2 class="text-[22px] font-bold text-on-surface">本轮练习完成</h2>
          <p class="text-[14px] text-on-surface-variant">
            共作答 {answeredCount} 题，答对 {correctCount} 题
            {answeredCount > 0 ? `（正确率 ${Math.round((correctCount / answeredCount) * 100)}%）` : ''}。记录已写入本地 IndexedDB。
          </p>
          <div class="flex justify-center gap-3 pt-2">
            <Button
              variant="filled"
              icon="refresh"
              onClick={() => {
                setSessionIdx(0);
                setSessionDone(false);
                setAnsweredCount(0);
                setCorrectCount(0);
              }}
            >
              再来一轮
            </Button>
            <Button variant="outlined" onClick={() => navigate('#/')}>
              返回概览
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
          <p class="py-8 text-center text-[14px] text-on-surface-variant">该章节暂无题目。</p>
        </Card>
      ) : (
        <Card padding="lg" class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <Chip tone="primary">{question.type === 'multiple' ? '多选题' : question.type === 'fill' ? '填空题' : question.type === 'solution' ? '解答题' : '单选题'}</Chip>
              {question.difficulty && <Chip>{question.difficulty}</Chip>}
              {question.id && <span class="text-[11px] font-mono text-on-surface-variant">{question.id}</span>}
            </div>
            {(() => {
              const isFav = (state.favorites ?? []).includes(question.id);
              return (
                <Button
                  variant={isFav ? 'tonal' : 'outlined'}
                  size="sm"
                  icon={isFav ? 'bookmarkFill' : 'bookmark'}
                  onClick={() => {
                    updateStudyState(
                      prev => {
                        const list = prev.favorites ?? [];
                        const next = list.includes(question.id)
                          ? list.filter((id: string) => id !== question.id)
                          : [...list, question.id];
                        return { ...prev, favorites: next };
                      },
                      { immediate: true },
                    );
                    showToast(isFav ? '已取消收藏' : '已加入收藏');
                  }}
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
          {Array.isArray(question.options) && question.options.length > 0 && (
            <div class="space-y-2.5" role={question.type === 'multiple' ? 'group' : 'radiogroup'} aria-label="选项">
              {question.options.map((opt: any, idx: number) => {
                const value = opt.id ?? opt.label ?? OPTION_KEYS[idx];
                const label = OPTION_KEYS[idx] ?? value;
                const isSelected = question.type === 'multiple' ? multiSelected.includes(value) : selected === value;
                const answerList = Array.isArray(question.answer) ? question.answer : [question.answer];
                const isRight = feedback && answerList.includes(value);
                const isWrong = feedback && isSelected && !isRight;

                return (
                  <button
                    key={value}
                    type="button"
                    disabled={!!feedback}
                    onClick={() => {
                      if (question.type === 'multiple') {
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
                      class={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold ${
                        isRight
                          ? 'bg-success text-on-success'
                          : isWrong
                            ? 'bg-error text-on-error'
                            : isSelected
                              ? 'bg-primary text-on-primary'
                              : 'bg-surface-highest text-on-surface-variant'
                      }`}
                    >
                      {label}
                    </span>
                    <RichHtml html={opt.text} class="min-w-0 flex-1 overflow-x-auto text-[15px]" />
                  </button>
                );
              })}
            </div>
          )}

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

          {/* Action Bar */}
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
                <Button variant="filled" onClick={() => submitAnswer()}>
                  {question.type === 'solution' ? '查看解析' : '提交答案'}
                </Button>
              ) : (
                <Button variant="filled" icon="arrowRight" onClick={goNext}>
                  {sessionIdx + 1 >= sessionIds.length ? '查看结果' : '下一题'}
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
                onClick={() => navigate('#/ai-settings')}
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
                  {feedback.correct === true && state.mistakes?.[question.id] && !state.mistakes[question.id].resolved && (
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
                subjectName={subject?.name}
                chapterName={bankIndex.chapters.get(question.subjectId)?.get(question.chapterId)?.name}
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
                onNavigateSettings={() => navigate('#/ai-settings')}
                onClose={() => setAiPanelOpen(false)}
              />
            </Suspense>
          )}
        </Card>
      )}
    </div>
  );
}
