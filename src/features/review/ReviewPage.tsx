import { useMemo, useState } from 'preact/hooks';
import { getBankIndex } from '@/domain/bank';
import { Button, Card, Chip, PageHeader, SegmentedButton } from '@/design-system/components';
import { showToast, updateStudyState, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';

type FilterMode = 'open' | 'resolved' | 'all';

export default function ReviewPage({ navigate }: FeaturePageProps) {
  const { bank, state } = useAppState();
  const [filter, setFilter] = useState<FilterMode>('open');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [keyword, setKeyword] = useState('');

  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);

  const rows = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    const list: Array<{ id: string; question: any; meta: any; subjectName: string; chapterName: string }> = [];
    for (const [id, meta] of Object.entries<any>(state.mistakes ?? {})) {
      if (!meta) continue;
      if (filter === 'open' && meta.resolved) continue;
      if (filter === 'resolved' && !meta.resolved) continue;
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
        meta,
        subjectName: subject?.name || question.subjectId,
        chapterName: chapter?.name || '',
      });
    }
    return list.sort((a, b) => (b.meta.lastAt ?? 0) - (a.meta.lastAt ?? 0));
  }, [bankIndex, state.mistakes, filter, subjectFilter, keyword]);

  const openCount = useMemo(
    () => Object.values(state.mistakes ?? {}).filter((m: any) => m && !m.resolved).length,
    [state.mistakes],
  );
  const resolvedCount = useMemo(
    () => Object.values(state.mistakes ?? {}).filter((m: any) => m?.resolved).length,
    [state.mistakes],
  );

  const toggleResolved = (id: string, resolved: boolean) => {
    updateStudyState(
      prev => {
        const nextMistakes = { ...(prev.mistakes ?? {}) };
        if (nextMistakes[id]) {
          nextMistakes[id] = { ...nextMistakes[id], resolved, resolvedAt: resolved ? Date.now() : undefined };
        }
        return { ...prev, mistakes: nextMistakes };
      },
      { immediate: true },
    );
    showToast(resolved ? '已标记为掌握' : '已重新加入待复习');
  };

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="错题回顾"
        subtitle={`待复习 ${openCount} 题 · 已掌握 ${resolvedCount} 题`}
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
              练习当前列表（{Math.min(rows.length, 20)}）
            </Button>
          )
        }
      />

      <Card tone="low" class="flex flex-wrap items-center justify-between gap-3">
        <SegmentedButton<FilterMode>
          ariaLabel="错题状态筛选"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'open', label: `待复习 (${openCount})` },
            { value: 'resolved', label: `已掌握 (${resolvedCount})` },
            { value: 'all', label: '全部' },
          ]}
        />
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
            <p class="text-[15px] font-medium text-on-surface">
              {filter === 'open' ? '目前没有待复习的错题' : '没有符合条件的错题记录'}
            </p>
            <p class="text-[13px] text-on-surface-variant">答错的题目会自动记录到这里，随时可重做并手动标记掌握。</p>
            <div class="pt-1">
              <Button variant="tonal" onClick={() => navigate('#/practice')}>
                去刷题
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <div class="space-y-3">
          {rows.slice(0, 60).map(row => (
            <Card key={row.id} padding="sm" class="flex flex-wrap items-center justify-between gap-3">
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <Chip tone={row.meta.resolved ? 'success' : 'error'}>
                    {row.meta.resolved ? '已掌握' : `错 ${row.meta.wrongCount ?? 1} 次`}
                  </Chip>
                  <span class="text-[14px] font-medium text-on-surface truncate">
                    {row.subjectName}
                    {row.chapterName ? ` · ${row.chapterName}` : ''}
                  </span>
                </div>
                <div class="flex flex-wrap items-center gap-3 text-[12px] text-on-surface-variant">
                  <span class="font-mono">{row.id}</span>
                  {row.question.sourceLabel && <span>{row.question.sourceLabel}</span>}
                  {row.meta.lastAt && (
                    <span>最近：{new Date(row.meta.lastAt).toLocaleDateString('zh-CN')}</span>
                  )}
                </div>
              </div>
              <div class="flex items-center gap-2">
                <Button
                  variant="tonal"
                  size="sm"
                  onClick={() => navigate(`#/practice?ids=${encodeURIComponent(row.id)}`)}
                >
                  重做此题
                </Button>
                <Button
                  variant="outlined"
                  size="sm"
                  onClick={() => toggleResolved(row.id, !row.meta.resolved)}
                >
                  {row.meta.resolved ? '重新复习' : '标记掌握'}
                </Button>
              </div>
            </Card>
          ))}
          {rows.length > 60 && (
            <p class="text-center text-[12px] text-on-surface-variant">已显示最近 60 条，共 {rows.length} 条记录。</p>
          )}
        </div>
      )}
    </div>
  );
}
