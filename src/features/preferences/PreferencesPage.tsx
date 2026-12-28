import { Card, PageHeader, SegmentedButton } from '@/design-system/components';
import { normalizeStudySettings } from '@/infra/preferences';
import { updateStudyState, useAppState } from '@/state/store';

export default function PreferencesPage() {
  const { state } = useAppState();
  const settings = normalizeStudySettings(state.studySettings);

  const patchSettings = (patch: Partial<typeof settings>) => {
    updateStudyState(
      prev => ({
        ...prev,
        studySettings: { ...normalizeStudySettings(prev.studySettings), ...patch },
      }),
      { immediate: true },
    );
  };

  return (
    <div class="space-y-6 md-enter">
      <PageHeader title="偏好设置" subtitle="外观、阅读舒适度与每日目标（标准 MD3 渲染，无折射特效）" />

      <Card class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 class="text-[15px] font-semibold text-on-surface">主题模式</h2>
            <p class="text-[13px] text-on-surface-variant">浅色 / 深色 / 跟随系统</p>
          </div>
          <SegmentedButton
            ariaLabel="主题模式"
            value={state.theme || 'system'}
            onChange={theme => updateStudyState(prev => ({ ...prev, theme }), { immediate: true })}
            options={[
              { value: 'system', label: '跟随系统', icon: 'monitor' },
              { value: 'light', label: '浅色', icon: 'sun' },
              { value: 'dark', label: '深色', icon: 'moon' },
            ]}
          />
        </div>

        <hr class="border-outline-variant/50" />

        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 class="text-[15px] font-semibold text-on-surface">正文字号</h2>
            <p class="text-[13px] text-on-surface-variant">调整题干与说明文字大小</p>
          </div>
          <SegmentedButton
            ariaLabel="正文字号"
            value={settings.fontSize}
            onChange={fontSize => patchSettings({ fontSize })}
            options={[
              { value: 'normal', label: '标准' },
              { value: 'large', label: '偏大' },
              { value: 'larger', label: '大号' },
            ]}
          />
        </div>

        <hr class="border-outline-variant/50" />

        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 class="text-[15px] font-semibold text-on-surface">行距</h2>
            <p class="text-[13px] text-on-surface-variant">长题干与公式阅读时可选宽松行距</p>
          </div>
          <SegmentedButton
            ariaLabel="行距"
            value={settings.lineSpacing}
            onChange={lineSpacing => patchSettings({ lineSpacing })}
            options={[
              { value: 'normal', label: '标准' },
              { value: 'relaxed', label: '宽松' },
            ]}
          />
        </div>

        <hr class="border-outline-variant/50" />

        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 class="text-[15px] font-semibold text-on-surface">动效强度</h2>
            <p class="text-[13px] text-on-surface-variant">减弱动效时禁用位移动画与过渡</p>
          </div>
          <SegmentedButton
            ariaLabel="动效强度"
            value={settings.motion}
            onChange={motion => patchSettings({ motion })}
            options={[
              { value: 'system', label: '跟随系统' },
              { value: 'reduced', label: '减弱动效' },
            ]}
          />
        </div>

        <hr class="border-outline-variant/50" />

        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 class="text-[15px] font-semibold text-on-surface">每日目标题数</h2>
            <p class="text-[13px] text-on-surface-variant">首页进度条与提醒按此计算</p>
          </div>
          <input
            type="number"
            min={1}
            max={200}
            value={state.dailyGoal ?? 20}
            onChange={e => {
              const raw = Math.max(1, Math.min(200, Number((e.target as HTMLInputElement).value) || 20));
              updateStudyState(prev => ({ ...prev, dailyGoal: raw }), { immediate: true });
            }}
            class="h-10 w-24 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-center text-[15px] font-medium tabular-nums text-on-surface outline-none focus:border-primary"
          />
        </div>
      </Card>
    </div>
  );
}
