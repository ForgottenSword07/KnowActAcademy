import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  createExam,
  examQuestions,
  finishExam,
  getBankIndex,
  isScorable,
  shuffle,
  topLevelChapters,
} from '@/domain/bank';
import { hydrateQuestionMedia, loadQuestionContent, loadedQuestion, prepareRichHtml } from '@/infra/question-content';
import { loadMath, renderMathIn } from '@/infra/resources';
import { Button, Card, Chip, PageHeader } from '@/design-system/components';
import { showToast, updateStudyState, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';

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
        /* KaTeX optional */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [html]);
  return <div ref={ref} class={`rich-content ${className}`} />;
}

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function ExamsPage({ navigate }: FeaturePageProps) {
  const { bank, state } = useAppState();
  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);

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

  const subject = useMemo(
    () => bank.subjects?.find((s: any) => s.id === subjectId) ?? bank.subjects?.[0],
    [bank.subjects, subjectId],
  );
  const chapters = useMemo(() => topLevelChapters(subject), [subject]);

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

  const currentQuestionId = activeExam?.questionIds?.[activeExam.index ?? 0];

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
    const candidates = (examQuestions as any)(bank, {
      subjectId: subject.id,
      chapters: selectedChapters.length ? selectedChapters : null,
    }).filter((q: any) => isScorable(q) && q.type !== 'solution');
    if (!candidates.length) {
      showToast('所选范围暂无可自动评分的题目');
      return;
    }
    const picked = shuffle(candidates).slice(0, Math.min(count, candidates.length)).map((q: any) => q.id);
    const startedAt = Date.now();
    const exam = createExam(picked, minutes, subject.id, startedAt);
    updateStudyState(
      prev => ({ ...prev, exams: [...(prev.exams ?? []), exam] }),
      { immediate: true },
    );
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

  const submitExam = () => {
    if (!activeExam || activeExam.status === 'submitted') return;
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

  // Active exam runner view
  if (activeExam && activeExam.status === 'active') {
    const remaining = activeExam.endsAt - now;
    const currentIdx = activeExam.index ?? 0;
    const currentAns = activeExam.answers?.[currentQuestionId];
    const uncertainList: string[] = activeExam.uncertainIds ?? [];

    return (
      <div class="space-y-5 md-enter">
        <PageHeader
          title="模拟考试进行中"
          subtitle={`第 ${currentIdx + 1} / ${activeExam.questionIds.length} 题 · 剩余 ${formatRemaining(remaining)}`}
          actions={
            <div class="flex items-center gap-2">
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
              const ans = activeExam.answers?.[id];
              const answered = Array.isArray(ans) ? ans.length > 0 : !!String(ans ?? '').trim();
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

        <Card padding="lg" class="space-y-5">
          {loading || !question ? (
            <p class="py-10 text-center text-[14px] text-on-surface-variant">正在加载题目…</p>
          ) : (
            <>
              <div class="flex items-center gap-2">
                <Chip tone="primary">
                  {question.type === 'multiple' ? '多选题' : question.type === 'fill' ? '填空题' : '单选题'}
                </Chip>
                <span class="font-mono text-[11px] text-on-surface-variant">{question.id}</span>
              </div>
              <div class="min-w-0 max-w-full overflow-x-auto">
                <RichHtml html={question.stem} class="text-[16px] leading-relaxed" />
              </div>

              {Array.isArray(question.options) && question.options.length > 0 && (
                <div class="space-y-2.5">
                  {question.options.map((opt: any, idx: number) => {
                    const value = opt.id ?? opt.label ?? OPTION_KEYS[idx];
                    const selected =
                      question.type === 'multiple'
                        ? Array.isArray(currentAns) && currentAns.includes(value)
                        : currentAns === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => {
                          if (question.type === 'multiple') {
                            const prevArr = Array.isArray(currentAns) ? currentAns : [];
                            const nextArr = prevArr.includes(value)
                              ? prevArr.filter((v: string) => v !== value)
                              : [...prevArr, value];
                            patchExam(e => ({ ...e, answers: { ...e.answers, [question.id]: nextArr } }));
                          } else {
                            patchExam(e => ({ ...e, answers: { ...e.answers, [question.id]: value } }));
                          }
                        }}
                        class={`md-press flex w-full items-start gap-3 rounded-2xl border px-4 py-3 text-left cursor-pointer ${
                          selected
                            ? 'border-primary bg-primary-container/60 text-on-primary-container'
                            : 'border-outline-variant/70 bg-surface-low/50 text-on-surface hover:bg-surface-container'
                        }`}
                      >
                        <span
                          class={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold ${
                            selected ? 'bg-primary text-on-primary' : 'bg-surface-highest text-on-surface-variant'
                          }`}
                        >
                          {OPTION_KEYS[idx] ?? value}
                        </span>
                        <RichHtml html={opt.text} class="min-w-0 flex-1 overflow-x-auto text-[15px]" />
                      </button>
                    );
                  })}
                </div>
              )}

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
                  <label class="inline-flex items-center gap-1.5 text-[13px] text-on-surface-variant cursor-pointer px-2">
                    <input
                      type="checkbox"
                      checked={uncertainList.includes(question.id)}
                      onChange={e => {
                        const checked = (e.target as HTMLInputElement).checked;
                        patchExam(ex => ({
                          ...ex,
                          uncertainIds: checked
                            ? [...new Set([...(ex.uncertainIds ?? []), question.id])]
                            : (ex.uncertainIds ?? []).filter((id: string) => id !== question.id),
                        }));
                      }}
                      class="accent-primary"
                    />
                    拿不准
                  </label>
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
      </div>
    );
  }

  // Submitted exam result view
  if (activeExam && activeExam.status === 'submitted') {
    return (
      <div class="space-y-6 md-enter">
        <PageHeader
          title="考试结果"
          subtitle={`交卷时间：${new Date(activeExam.submittedAt ?? Date.now()).toLocaleString('zh-CN')}`}
          actions={
            <Button variant="outlined" size="sm" onClick={() => setActiveExamId(null)}>
              返回考试列表
            </Button>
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

        <Card class="space-y-2.5">
          <h2 class="text-[16px] font-semibold">答题明细</h2>
          <div class="divide-y divide-outline-variant/50">
            {activeExam.questionIds.map((id: string, i: number) => {
              const result = activeExam.results?.[id];
              const q = bankIndex.questions.get(id);
              const chapter = q ? bankIndex.chapters.get(q.subjectId)?.get(q.chapterId)?.name : '';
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
            })}
          </div>
        </Card>
      </div>
    );
  }

  // Exam setup + history view
  const history = [...(state.exams ?? [])].reverse();

  return (
    <div class="space-y-6 md-enter">
      <PageHeader title="模拟考试" subtitle="按科目与章节随机组卷，交卷自动判分并写入考试日志" />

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
          <div class="text-[13px] text-on-surface-variant">
            限定章节（不选则覆盖全科目，已选 {selectedChapters.length} 章）
          </div>
          <div class="flex flex-wrap gap-2">
            {chapters.map((ch: any) => {
              const checked = selectedChapters.includes(ch.id);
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
                  class={`md-press rounded-full border px-3 py-1 text-[12px] font-medium cursor-pointer ${
                    checked
                      ? 'border-primary bg-primary-container text-on-primary-container'
                      : 'border-outline-variant/60 bg-surface-low text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  {ch.name}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <Button variant="filled" icon="play" onClick={startExam}>
            开始模拟考试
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
                    <div class="flex items-center gap-2">
                      <Chip tone={exam.status === 'active' ? 'warning' : 'success'}>
                        {exam.status === 'active' ? '进行中' : `${exam.score ?? 0} 分`}
                      </Chip>
                      <span class="text-[14px] font-medium">{s?.name || exam.subjectId || '综合'} · {exam.questionIds.length} 题</span>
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
    </div>
  );
}
