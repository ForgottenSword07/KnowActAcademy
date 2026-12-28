import { useMemo, useState } from 'preact/hooks';
import { getBankIndex } from '@/domain/bank';
import { Button, Card, Chip, PageHeader } from '@/design-system/components';
import { showToast, updateStudyState, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';

export default function FavoritesPage({ navigate }: FeaturePageProps) {
  const { bank, state } = useAppState();
  const [subjectFilter, setSubjectFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);

  const rows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const list: Array<{ id: string; question: any; subjectName: string; chapterName: string }> = [];
    for (const id of state.favorites ?? []) {
      const question = bankIndex.questions.get(id);
      if (!question) continue;
      if (subjectFilter && question.subjectId !== subjectFilter) continue;
      const subject = bankIndex.subjects.get(question.subjectId);
      const chapter = bankIndex.chapters.get(question.subjectId)?.get(question.chapterId);
      if (q) {
        const hay = `${id} ${question.sourceLabel || ''} ${chapter?.name || ''} ${subject?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      list.push({
        id,
        question,
        subjectName: subject?.name || question.subjectId,
        chapterName: chapter?.name || '',
      });
    }
    return list;
  }, [bankIndex, state.favorites, subjectFilter, keyword]);

  const removeFavorite = (id: string) => {
    updateStudyState(
      prev => ({
        ...prev,
        favorites: (prev.favorites ?? []).filter((item: string) => item !== id),
      }),
      { immediate: true },
    );
    showToast('已取消收藏');
  };

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="我的收藏"
        subtitle={`共收藏 ${state.favorites?.length ?? 0} 道题目`}
        actions={
          rows.length > 0 && (
            <Button
              variant="filled"
              icon="play"
              onClick={() => {
                const ids = rows.slice(0, 20).map(r => r.id).join(',');
                navigate(`#/practice?ids=${encodeURIComponent(ids)}`);
              }}
            >
              练习收藏（{Math.min(rows.length, 20)}）
            </Button>
          )
        }
      />

      <Card tone="low" class="flex flex-wrap items-center justify-between gap-3">
        <span class="text-[13px] text-on-surface-variant">当前筛选 {rows.length} 题</span>
        <div class="flex flex-wrap items-center gap-2">
          <select
            aria-label="筛选科目"
            value={subjectFilter}
            onChange={e => setSubjectFilter((e.target as HTMLSelectElement).value)}
            class="h-9 rounded-full border border-outline-variant bg-surface-lowest px-3.5 text-[13px] text-on-surface outline-none focus:border-primary"
          >
            <option value="">全部科目</option>
            {(bank.subjects ?? []).map((s: any) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            type="search"
            value={keyword}
            onInput={e => setKeyword((e.target as HTMLInputElement).value)}
            placeholder="搜索章节或题号…"
            class="h-9 w-44 rounded-full border border-outline-variant bg-surface-lowest px-3.5 text-[13px] text-on-surface outline-none focus:border-primary"
          />
        </div>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <div class="py-10 text-center space-y-3">
            <p class="text-[15px] font-medium text-on-surface">暂无收藏题目</p>
            <p class="text-[13px] text-on-surface-variant">刷题时点击题目右上角的「收藏」按钮即可保存到这里。</p>
            <div class="pt-1">
              <Button variant="tonal" onClick={() => navigate('#/practice')}>
                去刷题
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <div class="space-y-3">
          {rows.map(row => (
            <Card key={row.id} padding="sm" class="flex flex-wrap items-center justify-between gap-3">
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <Chip tone="primary">{row.question.type === 'multiple' ? '多选' : row.question.type === 'fill' ? '填空' : row.question.type === 'solution' ? '解答' : '单选'}</Chip>
                  <span class="text-[14px] font-medium text-on-surface truncate">
                    {row.subjectName}
                    {row.chapterName ? ` · ${row.chapterName}` : ''}
                  </span>
                </div>
                <div class="flex flex-wrap items-center gap-3 text-[12px] text-on-surface-variant">
                  <span class="font-mono">{row.id}</span>
                  {row.question.sourceLabel && <span>{row.question.sourceLabel}</span>}
                </div>
              </div>
              <div class="flex items-center gap-2">
                <Button
                  variant="tonal"
                  size="sm"
                  onClick={() => navigate(`#/practice?ids=${encodeURIComponent(row.id)}`)}
                >
                  打开练习
                </Button>
                <Button variant="outlined" size="sm" onClick={() => removeFavorite(row.id)}>
                  取消收藏
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
