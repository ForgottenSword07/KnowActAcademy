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
      <PageHeader title="偏好设置" subtitle="外观、阅读舒适度与每日目标" />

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

      <Card class="space-y-5" aria-labelledby="about-card-title">
        <div>
          <h2 id="about-card-title" class="text-[15px] font-semibold text-on-surface">关于</h2>
          <p class="text-[13px] text-on-surface-variant">知行学习 · 版权信息与开源致谢</p>
        </div>

        <section
          aria-labelledby="about-copyright-title"
          class="space-y-2.5 rounded-2xl border border-outline-variant/60 bg-surface-low p-4"
        >
          <h3 id="about-copyright-title" class="text-[14px] font-semibold text-on-surface">版权信息</h3>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div class="font-medium text-on-surface">Copyright (c) 2026 PilotMiku</div>
              <div class="text-[12px] text-on-surface-variant">原项目 KnowActAcademy 作者与版权所有者</div>
            </div>
            <a
              href="https://github.com/PilotMiku/KnowActAcademy/blob/main/LICENSE"
              target="_blank"
              rel="noreferrer"
              class="text-[13px] font-medium text-primary hover:underline"
            >
              MIT License ↗
            </a>
          </div>
          <p class="text-[12px] text-on-surface-variant">
            当前仓库由 ForgottenSword07 基于原项目二次开发并维护。
          </p>
        </section>

        <section aria-labelledby="about-credits-title" class="space-y-3">
          <div>
            <h3 id="about-credits-title" class="text-[14px] font-semibold text-on-surface">致谢与来源</h3>
            <p class="text-[12px] text-on-surface-variant">感谢以下开源项目与题库贡献者</p>
          </div>

          <ul class="divide-y divide-outline-variant/50 text-[14px]">
            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">KnowActAcademy</div>
                <div class="text-[12px] text-on-surface-variant">原作者 PilotMiku · 核心架构、题库整理管线与学习体验</div>
              </div>
              <a
                href="https://github.com/PilotMiku/KnowActAcademy"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                GitHub ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">USTC-Question-Bank</div>
                <div class="text-[12px] text-on-surface-variant">DDNdles · 部分题库来源</div>
              </div>
              <a
                href="https://github.com/DDNdles/USTC-Question-Bank"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                GitHub ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">NEUMathe la-dsl</div>
                <div class="text-[12px] text-on-surface-variant">线性代数随机出题引擎（WebAssembly · MIT 许可）</div>
              </div>
              <a
                href="https://github.com/neumathe/la-dsl"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                GitHub ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">perfect-freehand</div>
                <div class="text-[12px] text-on-surface-variant">Steve Ruiz（Copyright (c) 2021 Stephen Ruiz Ltd）· 压感手写笔迹引擎（MIT 许可）</div>
              </div>
              <a
                href="https://github.com/steveruizok/perfect-freehand"
                target="_blank"
                rel="noreferrer"
                class="text-[13px] font-medium text-primary hover:underline"
              >
                GitHub ↗
              </a>
            </li>

            <li class="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div class="font-medium text-on-surface">neumath / neu 小站版</div>
                <div class="text-[12px] text-on-surface-variant">数学题库主要来源与原项目启发</div>
              </div>
              <span class="text-[12px] text-on-surface-variant">MIT License</span>
            </li>
          </ul>
        </section>
      </Card>
    </div>
  );
}
