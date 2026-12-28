import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  GPA_GRADES,
  GPA_SCALES,
  blankGpaRow,
  calculateGpa,
  loadGpaRows,
  saveGpaRows,
  type GpaRow,
} from '@/domain/gpa';
import { Button, Card, IconButton, PageHeader } from '@/design-system/components';

export default function GpaPage() {
  const [rows, setRows] = useState<GpaRow[]>(() => loadGpaRows());
  const [status, setStatus] = useState('仅保存在当前浏览器，不随学习记录同步或备份。');

  const result = useMemo(() => calculateGpa(rows), [rows]);

  useEffect(() => {
    const ok = saveGpaRows(rows);
    setStatus(ok ? '仅保存在当前浏览器，不随学习记录同步或备份。' : '无法保存，刷新后将丢失本次修改。');
  }, [rows]);

  const updateRow = (index: number, field: keyof GpaRow, value: string) => {
    setRows(prev =>
      prev.map((row, i) => {
        if (i !== index) return row;
        if (field === 'scale') return { ...row, scale: value, grade: '' };
        return { ...row, [field]: value };
      }),
    );
  };

  const removeRow = (index: number) => {
    setRows(prev => {
      const next = prev.filter((_, i) => i !== index);
      return next.length ? next : [blankGpaRow()];
    });
  };

  const numericGpa = Number(result.gpa) || 0;
  const arcOffset = 100 - Math.max(0, Math.min(100, numericGpa * 20));

  return (
    <div class="space-y-6 md-enter">
      <PageHeader title="GPA 计算器" subtitle="东北大学本科生 · 5 分制" />

      <Card tone="low" class="grid gap-5 sm:grid-cols-[1.3fr_1fr_1fr] items-center" aria-live="polite">
        <div class="flex items-center gap-4">
          <svg viewBox="0 0 64 64" class="h-16 w-16 shrink-0 -rotate-90" aria-hidden="true">
            <circle cx="32" cy="32" r="27" fill="none" stroke="var(--md-surface-container-highest)" stroke-width="6" />
            <circle
              cx="32"
              cy="32"
              r="27"
              fill="none"
              stroke="var(--md-primary)"
              stroke-width="6"
              stroke-linecap="round"
              pathLength="100"
              stroke-dasharray="100"
              stroke-dashoffset={arcOffset}
              style={{ transition: 'stroke-dashoffset 280ms var(--md-motion-emphasized)' }}
            />
          </svg>
          <div>
            <div class="text-[12px] text-on-surface-variant">总平均学分绩点</div>
            <div class="text-[28px] font-bold tabular-nums text-on-surface">{result.gpa}</div>
          </div>
        </div>
        <div>
          <div class="text-[12px] text-on-surface-variant">计入学分</div>
          <div class="text-[24px] font-semibold tabular-nums text-on-surface">{result.credits}</div>
        </div>
        <div>
          <div class="text-[12px] text-on-surface-variant">考核次数</div>
          <div class="text-[24px] font-semibold tabular-nums text-on-surface">{result.count}</div>
        </div>
      </Card>

      <Card>
        <div class="mb-3 flex items-center justify-between gap-2">
          <h2 class="text-[16px] font-semibold text-on-surface">课程成绩</h2>
          <Button
            variant="text"
            size="sm"
            onClick={() => {
              if (confirm('清空所有课程和成绩？此操作无法撤销。')) setRows([blankGpaRow()]);
            }}
          >
            清空全部
          </Button>
        </div>
        <p class="mb-4 text-[13px] text-on-surface-variant">
          每次考核填一行，同一门课的多次考核分行填写。未填完整或有误的行暂不计入。
        </p>

        <div class="space-y-3">
          {rows.map((row, i) => {
            const entry = result.entries[i] ?? {};
            const scaleMap = GPA_GRADES[row.scale];
            return (
              <div
                key={i}
                role="group"
                aria-label={`第 ${i + 1} 条考核`}
                class="rounded-2xl border border-outline-variant/60 bg-surface-low/60 p-3.5"
              >
                <div class="grid gap-3 grid-cols-2 md:grid-cols-[minmax(150px,1.4fr)_minmax(84px,0.7fr)_minmax(116px,0.85fr)_minmax(112px,0.85fr)_minmax(72px,0.55fr)_auto] items-end">
                  <label class="col-span-2 md:col-span-1 flex flex-col gap-1 text-[12px] text-on-surface-variant min-w-0">
                    课程名称
                    <input
                      value={row.name}
                      maxLength={80}
                      placeholder="选填"
                      onInput={e => updateRow(i, 'name', (e.target as HTMLInputElement).value)}
                      class="h-10 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[14px] text-on-surface outline-none focus:border-primary"
                    />
                  </label>
                  <label class="flex flex-col gap-1 text-[12px] text-on-surface-variant min-w-0">
                    学分
                    <input
                      value={row.credit}
                      inputMode="decimal"
                      placeholder="如 2.5"
                      onInput={e => updateRow(i, 'credit', (e.target as HTMLInputElement).value)}
                      class="h-10 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[14px] text-on-surface outline-none focus:border-primary"
                    />
                  </label>
                  <label class="flex flex-col gap-1 text-[12px] text-on-surface-variant min-w-0">
                    计分制
                    <select
                      value={row.scale}
                      onChange={e => updateRow(i, 'scale', (e.target as HTMLSelectElement).value)}
                      class="h-10 w-full whitespace-nowrap rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[14px] text-on-surface outline-none focus:border-primary"
                    >
                      {GPA_SCALES.map(scale => (
                        <option key={scale} value={scale}>
                          {scale}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label class="flex flex-col gap-1 text-[12px] text-on-surface-variant min-w-0">
                    成绩
                    {row.scale === '百分制' ? (
                      <input
                        value={row.grade}
                        inputMode="decimal"
                        placeholder="0–100"
                        onInput={e => updateRow(i, 'grade', (e.target as HTMLInputElement).value)}
                        class="h-10 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[14px] text-on-surface outline-none focus:border-primary"
                      />
                    ) : (
                      <select
                        value={row.grade}
                        onChange={e => updateRow(i, 'grade', (e.target as HTMLSelectElement).value)}
                        class="h-10 w-full whitespace-nowrap rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[14px] text-on-surface outline-none focus:border-primary"
                      >
                        <option value="">请选择</option>
                        {Object.keys(scaleMap ?? {}).map(label => (
                          <option key={label} value={label}>
                            {label}
                          </option>
                        ))}
                      </select>
                    )}
                  </label>
                  <div class="pb-1 min-w-0">
                    <div class="text-[11px] text-on-surface-variant">绩点</div>
                    <strong class="text-[15px] font-semibold tabular-nums text-on-surface">
                      {entry.points ?? '—'}
                    </strong>
                  </div>
                  <div class="justify-self-end md:justify-self-auto">
                    <IconButton icon="close" label={`删除第 ${i + 1} 条考核`} onClick={() => removeRow(i)} />
                  </div>
                </div>
                {entry.error && <p class="mt-2 text-[12px] text-error">{entry.error}</p>}
              </div>
            );
          })}
        </div>

        <div class="mt-4 flex flex-wrap items-center justify-between gap-3">
          <Button variant="filled" icon="plus" onClick={() => setRows(prev => [...prev, blankGpaRow()])}>
            添加课程
          </Button>
          <small role="status" class="text-[12px] text-on-surface-variant">
            {status}
          </small>
        </div>
      </Card>

      <details class="rounded-2xl border border-outline-variant/60 bg-surface-lowest p-5 text-[14px] text-on-surface-variant space-y-2">
        <summary class="cursor-pointer font-semibold text-on-surface">计算公式与学校文件</summary>
        <p class="mt-3">GPA = 各次（绩点 × 学分）之和 ÷ 各次学分之和。单次绩点和最终结果均保留 4 位小数。</p>
        <p>百分制达到 60 分时，绩点 = 成绩 ÷ 10 − 5。低于 60 分记 0 绩点，学分仍计入分母。</p>
        <p>五级制的优秀、良好、中等、及格、不及格依次折算为 95、85、75、65、0 分。两级制的合格、不合格分别按 80、0 分计算。</p>
        <a
          class="inline-block text-primary hover:underline"
          href="https://info.neu.edu.cn/_upload/article/files/5c/21/c064025449cd84342c3eeae71221/517835e7-a08a-467b-bdf4-b5c61b13bf79.pdf"
          target="_blank"
          rel="noopener noreferrer"
        >
          东北大学本科生学分绩点实施细则（东大教字〔2018〕106 号）↗
        </a>
        <p>结果仅供估算，实际计入范围和成绩以教务系统为准。</p>
      </details>
    </div>
  );
}
