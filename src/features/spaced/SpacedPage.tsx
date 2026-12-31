import { useMemo } from 'preact/hooks';
import { getBankIndex, spacedReview } from '@/domain/bank';
import { Button, Card, Chip, IconButton, PageHeader } from '@/design-system/components';
import { toggleQuestionFavorite, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';

export default function SpacedPage({ navigate }: FeaturePageProps) {
  const { bank, state } = useAppState();
  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);
  const favSet = useMemo(() => new Set<string>(state.favorites ?? []), [state.favorites]);
  const review = useMemo(() => spacedReview(bank, state, Date.now()), [bank, state]);

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="间隔复习"
        info={{
          title: '间隔复习排期说明',
          content: (
            <p>
              基于遗忘曲线自动排期（1 / 3 / 7 / 14 / 30 / 60 天），复用历史作答记录计算。题目内部编号仅保留在 DOM 的{' '}
              <code class="font-mono text-[12px]">data-question-id</code> 属性中供调试使用。
            </p>
          ),
        }}
        actions={
          review.due.length > 0 && (
            <Button
              variant="filled"
              icon="play"
              onClick={() => {
                const ids = review.due.slice(0, 20).map((item: any) => item.questionId).join(',');
                navigate(`#/practice?ids=${encodeURIComponent(ids)}`);
              }}
            >
              开始到期复习（{Math.min(review.due.length, 20)}）
            </Button>
          )
        }
      />

      <div class="grid gap-3 grid-cols-3">
        <Card tone="low" padding="sm">
          <div class="text-[12px] text-on-surface-variant truncate">当前到期</div>
          <div class="mt-1 text-[22px] sm:text-[26px] font-bold tabular-nums text-primary">{review.due.length}</div>
        </Card>
        <Card tone="low" padding="sm">
          <div class="text-[12px] text-on-surface-variant truncate">即将复习</div>
          <div class="mt-1 text-[22px] sm:text-[26px] font-bold tabular-nums text-on-surface">{review.upcoming.length}</div>
        </Card>
        <Card tone="low" padding="sm">
          <div class="text-[12px] text-on-surface-variant truncate">队列总数</div>
          <div class="mt-1 text-[22px] sm:text-[26px] font-bold tabular-nums text-on-surface">{review.schedule.size}</div>
        </Card>
      </div>

      <Card>
        <h2 class="mb-3 text-[16px] font-semibold">到期复习队列</h2>
        {review.due.length === 0 ? (
          <p class="py-8 text-center text-[14px] text-on-surface-variant">
            当前没有到期的复习题目。完成新题后系统会自动按 1 / 3 / 7 / 14 / 30 / 60 天排入队列。
          </p>
        ) : (
          <div class="divide-y divide-outline-variant/50">
            {review.due.slice(0, 40).map((item: any) => {
              const q = bankIndex.questions.get(item.questionId);
              const subject = q ? bankIndex.subjects.get(q.subjectId) : null;
              const chapter = q ? bankIndex.chapters.get(q.subjectId)?.get(q.chapterId) : null;
              return (
                <div key={item.questionId} data-question-id={item.questionId} class="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div class="space-y-0.5 min-w-0">
                    <div class="flex items-center gap-2">
                      <Chip tone="warning">间隔 {item.intervalDays} 天</Chip>
                      <span class="truncate text-[14px] font-medium">
                        {subject?.name || ''}
                        {chapter?.name ? ` · ${chapter.name}` : ''}
                      </span>
                    </div>
                  </div>
                  <div class="flex shrink-0 items-center gap-1">
                    <IconButton
                      icon={favSet.has(item.questionId) ? 'bookmarkFill' : 'bookmark'}
                      label={favSet.has(item.questionId) ? '取消收藏' : '收藏'}
                      active={favSet.has(item.questionId)}
                      pressed={favSet.has(item.questionId)}
                      size={18}
                      class="!h-9 !w-9"
                      onClick={() => toggleQuestionFavorite(item.questionId)}
                    />
                    <IconButton
                      icon="playArrow"
                      label="复习此题"
                      variant="tonal"
                      size={18}
                      class="!h-9 !w-9"
                      onClick={() => navigate(`#/practice?ids=${encodeURIComponent(item.questionId)}`)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {review.upcoming.length > 0 && (
        <Card>
          <h2 class="mb-3 text-[16px] font-semibold">即将到期（前 20 题）</h2>
          <div class="divide-y divide-outline-variant/50">
            {review.upcoming.slice(0, 20).map((item: any) => {
              const q = bankIndex.questions.get(item.questionId);
              const subject = q ? bankIndex.subjects.get(q.subjectId) : null;
              const daysLeft = Math.max(1, Math.ceil((item.dueAt - Date.now()) / 86400000));
              const chapter = q ? bankIndex.chapters.get(q.subjectId)?.get(q.chapterId) : null;
              return (
                <div key={item.questionId} data-question-id={item.questionId} class="flex flex-wrap items-center justify-between gap-3 py-2.5 text-[13px]">
                  <span class="truncate">
                    {subject?.name || ''}
                    {chapter?.name ? ` · ${chapter.name}` : ''}
                    {q?.sourceLabel ? ` · ${q.sourceLabel}` : ''}
                  </span>
                  <div class="flex items-center gap-2">
                    <Chip>{item.streak} 连对</Chip>
                    <Chip tone="success">{daysLeft} 天后</Chip>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
