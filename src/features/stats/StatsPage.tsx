import { useMemo } from 'preact/hooks';
import { dayKey, getBankIndex, stats, subjectSymbol } from '@/domain/bank';
import { Card, Chip, LinearProgress, PageHeader } from '@/design-system/components';
import { useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';

export default function StatsPage({ navigate }: FeaturePageProps) {
  const { bank, state } = useAppState();
  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);
  const summary = useMemo(() => stats(state, Date.now(), bank), [state, bank]);

  // Last 14 calendar days activity series (pure local calculation)
  const days = useMemo(() => {
    const counts = new Map<string, { total: number; correct: number }>();
    for (const attempt of state.attempts ?? []) {
      const key = dayKey(attempt.at);
      const entry = counts.get(key) ?? { total: 0, correct: 0 };
      entry.total++;
      if (attempt.correct === true) entry.correct++;
      counts.set(key, entry);
    }
    const result: Array<{ key: string; label: string; total: number; correct: number }> = [];
    const now = Date.now();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now - i * 86400000);
      const key = dayKey(d.getTime());
      const entry = counts.get(key) ?? { total: 0, correct: 0 };
      result.push({
        key,
        label: `${d.getMonth() + 1}/${d.getDate()}`,
        total: entry.total,
        correct: entry.correct,
      });
    }
    return result;
  }, [state.attempts]);

  const maxDay = Math.max(1, ...days.map(d => d.total));

  const perSubject = useMemo(() => {
    const map = new Map<string, { attempts: number; graded: number; correct: number; covered: Set<string> }>();
    for (const attempt of state.attempts ?? []) {
      const sid = attempt.subjectId || bankIndex.questions.get(attempt.questionId)?.subjectId;
      if (!sid) continue;
      let row = map.get(sid);
      if (!row) {
        row = { attempts: 0, graded: 0, correct: 0, covered: new Set() };
        map.set(sid, row);
      }
      row.attempts++;
      row.covered.add(attempt.questionId);
      if (attempt.correct === true || attempt.correct === false) {
        row.graded++;
        if (attempt.correct) row.correct++;
      }
    }
    return (bank.subjects ?? []).map((subject: any) => {
      const totalQuestions = bankIndex.subjectQuestions.get(subject.id)?.length ?? 0;
      const row = map.get(subject.id) ?? { attempts: 0, graded: 0, correct: 0, covered: new Set() };
      return {
        subject,
        totalQuestions,
        attempts: row.attempts,
        covered: row.covered.size,
        accuracy: row.graded ? Math.round((row.correct / row.graded) * 100) : null,
      };
    });
  }, [bank, bankIndex, state.attempts]);

  const recentAttempts = useMemo(
    () => [...(state.attempts ?? [])].sort((a: any, b: any) => (b.at ?? 0) - (a.at ?? 0)).slice(0, 15),
    [state.attempts],
  );

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="学习统计"
        info={{
          title: '统计口径说明',
          content: <p>基于本地作答记录实时聚合，仅统计有效作答（跳过未答与临时 AI 题不计入）。</p>,
        }}
      />

      <div class="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card tone="low" padding="sm">
          <div class="text-[12px] text-on-surface-variant">累计作答</div>
          <div class="mt-1 text-[26px] font-bold tabular-nums text-on-surface">{summary.total}</div>
        </Card>
        <Card tone="low" padding="sm">
          <div class="text-[12px] text-on-surface-variant">今日完成</div>
          <div class="mt-1 text-[26px] font-bold tabular-nums text-on-surface">{summary.today}</div>
        </Card>
        <Card tone="low" padding="sm">
          <div class="text-[12px] text-on-surface-variant">累计正确率</div>
          <div class="mt-1 text-[26px] font-bold tabular-nums text-on-surface">
            {summary.total ? `${summary.accuracy}%` : '—'}
          </div>
        </Card>
        <Card tone="low" padding="sm">
          <div class="text-[12px] text-on-surface-variant">活跃天数</div>
          <div class="mt-1 text-[26px] font-bold tabular-nums text-on-surface">{summary.activeDays ?? 0}</div>
        </Card>
      </div>

      {/* 14-Day Activity Bar Chart (pure CSS, zero chart dependency) */}
      <Card>
        <div class="mb-4 flex items-center justify-between gap-2">
          <h2 class="text-[16px] font-semibold text-on-surface">近 14 天作答趋势</h2>
          <span class="text-[12px] text-on-surface-variant">峰值 {Math.max(...days.map(d => d.total))} 题/日</span>
        </div>
        <div class="overflow-x-auto">
          <div class="grid min-w-[280px] grid-cols-14 gap-1 sm:gap-1.5 items-end h-36 pt-4">
            {days.map(day => {
              const pct = day.total > 0 ? Math.max(8, Math.round((day.total / maxDay) * 100)) : 2;
              return (
                <div key={day.key} class="flex flex-col items-center gap-1.5 h-full justify-end min-w-0">
                  <div
                    title={`${day.label}：${day.total} 题（对 ${day.correct}）`}
                    class={`w-full max-w-[28px] rounded-t-md transition-[height] duration-300 ${
                      day.total > 0 ? 'bg-primary' : 'bg-surface-highest'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                  <span class="text-[10px] tabular-nums text-on-surface-variant truncate w-full text-center">
                    {day.label.split('/')[1]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Subject Breakdown */}
      <Card class="space-y-4">
        <h2 class="text-[16px] font-semibold text-on-surface">各科目覆盖与正确率</h2>
        <div class="space-y-4">
          {perSubject.map(({ subject, totalQuestions, attempts, covered, accuracy }: any) => (
            <div key={subject.id} class="space-y-1.5">
              <div class="flex flex-wrap items-center justify-between gap-2 text-[14px]">
                <div class="flex items-center gap-2 font-medium text-on-surface">
                  <span class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-secondary-container text-[13px] font-bold text-on-secondary-container">
                    {subjectSymbol(subject)}
                  </span>
                  <span>{subject.name}</span>
                </div>
                <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-on-surface-variant tabular-nums">
                  <span class="whitespace-nowrap">覆盖 {covered} / {totalQuestions}</span>
                  <span class="whitespace-nowrap">作答 {attempts}</span>
                  <span class="whitespace-nowrap">{accuracy != null ? `正确率 ${accuracy}%` : '暂无判分'}</span>
                </div>
              </div>
              <LinearProgress value={covered} max={Math.max(1, totalQuestions)} label={`${subject.name} 覆盖率`} />
            </div>
          ))}
        </div>
      </Card>

      {/* Recent Attempt Log */}
      <Card>
        <h2 class="mb-3 text-[16px] font-semibold text-on-surface">最近作答记录</h2>
        {recentAttempts.length === 0 ? (
          <p class="py-6 text-center text-[14px] text-on-surface-variant">暂无作答记录，去刷几道题吧。</p>
        ) : (
          <div class="divide-y divide-outline-variant/50">
            {recentAttempts.map((attempt: any) => {
              const q = bankIndex.questions.get(attempt.questionId);
              const subject = q ? bankIndex.subjects.get(q.subjectId) : null;
              const chapter = q ? bankIndex.chapters.get(q.subjectId)?.get(q.chapterId) : null;
              return (
                <button
                  key={attempt.id}
                  type="button"
                  data-question-id={attempt.questionId}
                  onClick={() => navigate(`#/practice?ids=${encodeURIComponent(attempt.questionId)}`)}
                  class="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-surface-low rounded-xl px-2 cursor-pointer"
                >
                  <div class="min-w-0 flex-1 flex items-center gap-2.5">
                    <Chip tone={attempt.correct === true ? 'success' : attempt.correct === false ? 'error' : 'neutral'}>
                      {attempt.correct === true ? '正确' : attempt.correct === false ? '错误' : '自评'}
                    </Chip>
                    <span class="min-w-0 flex-1 truncate text-[13px] text-on-surface">
                      {subject?.name || attempt.subjectId}
                      {chapter?.name ? ` · ${chapter.name}` : ''}
                      {q?.sourceLabel ? ` · ${q.sourceLabel}` : ''}
                    </span>
                  </div>
                  <span class="shrink-0 whitespace-nowrap text-[12px] tabular-nums text-on-surface-variant">
                    {new Date(attempt.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
