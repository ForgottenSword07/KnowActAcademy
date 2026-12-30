import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  GPA_POLICIES,
  GPA_POLICY_LIST,
  blankGpaRow,
  calculateGpa,
  getPolicyScales,
  loadGpaRows,
  loadSavedGpaPolicy,
  resolveInitialGpaPolicy,
  saveGpaPolicy,
  saveGpaRows,
  type GpaPolicyId,
  type GpaRow,
} from '@/domain/gpa';
import { normalizeStudySettings } from '@/infra/preferences';
import { useAppState } from '@/state/store';
import { Button, Card, Chip, Disclosure, IconButton, PageHeader, SegmentedButton } from '@/design-system/components';

const POLICY_OPTIONS = GPA_POLICY_LIST.map(policy => ({
  value: policy.id,
  label: policy.name,
}));

export default function GpaPage() {
  const { state } = useAppState();
  const preferredSchool = normalizeStudySettings(state.studySettings).school;
  const [policyId, setPolicyId] = useState<GpaPolicyId>(() =>
    resolveInitialGpaPolicy(loadSavedGpaPolicy(), preferredSchool),
  );
  const [rows, setRows] = useState<GpaRow[]>(() => loadGpaRows());
  const [status, setStatus] = useState('仅保存在当前浏览器，不随学习记录同步或备份。');

  const policy = GPA_POLICIES[policyId];
  const policyScales = useMemo(() => getPolicyScales(policy), [policy]);
  const result = useMemo(() => calculateGpa(rows, policyId), [rows, policyId]);

  useEffect(() => {
    const ok = saveGpaRows(rows);
    setStatus(ok ? '仅保存在当前浏览器，不随学习记录同步或备份。' : '无法保存，刷新后将丢失本次修改。');
  }, [rows]);

  useEffect(() => {
    if (!loadSavedGpaPolicy()) {
      setPolicyId(resolveInitialGpaPolicy('', preferredSchool));
    }
  }, [preferredSchool]);

  const handlePolicyChange = (nextId: GpaPolicyId) => {
    setPolicyId(nextId);
    saveGpaPolicy(nextId);
  };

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

  const numericGpa = result.numericGpa ?? 0;
  const arcOffset = 100 - Math.max(0, Math.min(100, numericGpa * 20));

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="GPA 计算器"
        info={{
          title: 'GPA 计算规则',
          content: (
            <div class="space-y-2">
              <p>{policy.subtitle}</p>
              <p>每次考核填一行，同一门课的多次考核分行填写。未填完整或有误的行暂不计入。</p>
            </div>
          ),
        }}
        actions={
          <SegmentedButton
            options={POLICY_OPTIONS}
            value={policyId}
            onChange={handlePolicyChange}
            ariaLabel="切换学校 GPA 计算规则"
          />
        }
      />

      <Card tone="low" class="space-y-4" aria-live="polite">
        <div class="grid gap-5 sm:grid-cols-[1.3fr_1fr_1fr] items-center">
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
        </div>

        {policy.honorsThresholds && result.numericGpa != null && (
          <div class="flex flex-wrap items-center gap-2 border-t border-outline-variant/50 pt-3">
            <span class="text-[12px] text-on-surface-variant">优异生智育参考：</span>
            {policy.honorsThresholds.map(item => {
              const reached = result.numericGpa != null && result.numericGpa >= item.minGpa;
              return (
                <Chip key={item.label} tone={reached ? 'success' : 'neutral'}>
                  {item.label} ≥ {item.minGpa.toFixed(1)}
                  {reached ? '（已达标）' : '（未达标）'}
                </Chip>
              );
            })}
            <span class="text-[12px] text-on-surface-variant">需同时修满培养方案规定学分。</span>
          </div>
        )}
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
            const scaleMap = policy.grades[row.scale];
            const scaleLabels = policy.gradeLabels?.[row.scale];
            const unsupportedScale = row.scale !== '百分制' && !scaleMap;
            const selectScales = unsupportedScale ? [...policyScales, row.scale] : policyScales;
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
                      {selectScales.map(scale => (
                        <option key={scale} value={scale}>
                          {scale === row.scale && unsupportedScale ? `${scale}（不适用）` : scale}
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
                    ) : unsupportedScale ? (
                      <input
                        value={row.grade}
                        disabled
                        class="h-10 w-full rounded-xl border border-outline-variant bg-surface-container px-3 text-[14px] text-on-surface-variant outline-none"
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
                            {scaleLabels?.[label] ?? label}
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

      <Disclosure
        class="rounded-2xl border border-outline-variant/60 bg-surface-lowest p-5 text-[14px] text-on-surface-variant"
        summaryClass="font-semibold text-on-surface"
        bodyClass="pt-3 space-y-2"
        summary="计算公式与学校文件"
      >
        <div class="space-y-2">
          {policy.rules.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
        {policy.source.url ? (
          <a
            class="inline-block text-primary hover:underline"
            href={policy.source.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {policy.source.label}
          </a>
        ) : (
          <p class="font-medium text-on-surface">{policy.source.label}</p>
        )}
        <p>结果仅供估算，实际计入范围和成绩以教务系统为准。</p>
      </Disclosure>
    </div>
  );
}
