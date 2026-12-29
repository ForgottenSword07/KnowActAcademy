import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Button, Card, PageHeader, SegmentedButton } from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { clearSavedExamSchool, normalizeFinalExamCatalog } from '@/domain/final-exams';
import { clearSavedGpaPolicy, isSupportedGpaPolicy } from '@/domain/gpa';
import {
  BUILTIN_SCHOOLS,
  getSchoolLabel,
  mergeSchoolOptions,
  normalizeSchoolPreference,
  type SchoolOption,
} from '@/domain/schools';
import { resolveAssetURL } from '@/infra/app-base';
import { normalizeStudySettings, type ThemeColorMode } from '@/infra/preferences';
import { fetchJSON } from '@/infra/resources';
import {
  DEFAULT_THEME_SEED,
  THEME_COLOR_PRESETS,
  detectSystemAccentColor,
  extractSeedColorsFromImage,
  normalizeHexColor,
} from '@/infra/theme-color';
import { showToast, updateStudyState, useAppState } from '@/state/store';

interface EyeDropperResult {
  sRGBHex: string;
}

interface EyeDropperConstructor {
  new (): { open: () => Promise<EyeDropperResult> };
}

function getEyeDropper(): EyeDropperConstructor | null {
  if (typeof window === 'undefined') return null;
  const ctor = (window as unknown as { EyeDropper?: EyeDropperConstructor }).EyeDropper;
  return typeof ctor === 'function' ? ctor : null;
}

export default function PreferencesPage() {
  const { state } = useAppState();
  const settings = normalizeStudySettings(state.studySettings);

  const [hexDraft, setHexDraft] = useState(settings.themeSeedColor);
  const [schoolList, setSchoolList] = useState<SchoolOption[]>(BUILTIN_SCHOOLS);
  const [systemAccent, setSystemAccent] = useState<string | null>(() => detectSystemAccentColor());
  const [extractedSwatches, setExtractedSwatches] = useState<string[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchJSON(resolveAssetURL('./data/final-exams.json'), { timeout: 10000 })
      .then(res => {
        if (cancelled) return;
        const normalized = normalizeFinalExamCatalog(res);
        setSchoolList(mergeSchoolOptions(BUILTIN_SCHOOLS, normalized.schools));
      })
      .catch(() => {
        /* Fallback to built-in schools when offline or index unavailable */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const schoolOptions = useMemo(
    () => [
      { value: '', label: '通用' },
      ...schoolList.map(s => ({ value: s.id, label: s.name })),
    ],
    [schoolList],
  );

  useEffect(() => {
    setHexDraft(settings.themeSeedColor);
  }, [settings.themeSeedColor]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const patchSettings = (patch: Partial<typeof settings>) => {
    updateStudyState(
      prev => ({
        ...prev,
        studySettings: { ...normalizeStudySettings(prev.studySettings), ...patch },
      }),
      { immediate: true },
    );
  };

  const handleSchoolChange = (nextId: string) => {
    const normalized = normalizeSchoolPreference(nextId);
    patchSettings({ school: normalized });
    clearSavedExamSchool();
    clearSavedGpaPolicy();
    showToast(
      normalized
        ? `已将默认学校设为「${getSchoolLabel(normalized, schoolList)}」`
        : '已设为「通用（不预设学校）」',
    );
  };

  const handleModeChange = (mode: ThemeColorMode) => {
    if (mode === 'system') {
      const detected = detectSystemAccentColor();
      setSystemAccent(detected);
      patchSettings({ themeColorMode: 'system' });
      if (!detected) {
        showToast('当前浏览器未暴露系统强调色，已回退为默认主题色');
      }
      return;
    }
    patchSettings({ themeColorMode: mode });
  };

  const applyCustomSeed = (hex: string, mode: 'custom' | 'image' = 'custom') => {
    const normalized = normalizeHexColor(hex);
    if (!normalized) return;
    setHexDraft(normalized);
    patchSettings({ themeColorMode: mode, themeSeedColor: normalized });
  };

  const handleHexCommit = (raw: string) => {
    setHexDraft(raw);
    const normalized = normalizeHexColor(raw.startsWith('#') ? raw : `#${raw}`);
    if (normalized) {
      patchSettings({ themeColorMode: 'custom', themeSeedColor: normalized });
    }
  };

  const handleEyeDropper = async () => {
    const EyeDropperCtor = getEyeDropper();
    if (!EyeDropperCtor) return;
    try {
      const result = await new EyeDropperCtor().open();
      if (result?.sRGBHex) {
        applyCustomSeed(result.sRGBHex, 'custom');
        showToast(`已取色 ${result.sRGBHex.toLowerCase()}`);
      }
    } catch {
      /* User cancelled eyedropper */
    }
  };

  const processImageBlob = async (blob: Blob) => {
    setExtracting(true);
    setExtractError('');
    try {
      const colors = await extractSeedColorsFromImage(blob, 4);
      setExtractedSwatches(colors);
      const nextUrl = URL.createObjectURL(blob);
      setPreviewUrl(prev => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      if (colors[0]) {
        applyCustomSeed(colors[0], 'image');
      }
    } catch (err: any) {
      setExtractError(err?.message || '图片取色失败，请换一张图片重试');
    } finally {
      setExtracting(false);
    }
  };

  const handleFileChange = (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      void processImageBlob(file);
    }
    input.value = '';
  };

  const eyeDropperSupported = Boolean(getEyeDropper());

  return (
    <div class="space-y-6 md-enter">
      <PageHeader title="偏好设置" subtitle="学校偏好、外观、动态主题色、阅读舒适度与每日目标" />

      <Card class="space-y-6">
        <div class="space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="text-[15px] font-semibold text-on-surface">默认学校</h2>
              <p class="text-[13px] text-on-surface-variant">
                作为历年真题与 GPA 计算器的初始默认学校（仍可在模块内临时切换）
              </p>
            </div>
            {schoolOptions.length <= 4 ? (
              <SegmentedButton
                ariaLabel="默认学校偏好"
                value={settings.school}
                onChange={handleSchoolChange}
                options={schoolOptions}
              />
            ) : (
              <select
                aria-label="默认学校偏好"
                value={settings.school}
                onChange={e => handleSchoolChange((e.target as HTMLSelectElement).value)}
                class="h-10 rounded-full border border-outline-variant bg-surface-lowest px-4 text-[13px] font-medium text-on-surface outline-none focus:border-primary"
              >
                {schoolOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            )}
          </div>
          {settings.school && !isSupportedGpaPolicy(settings.school) && (
            <p class="text-[12px] text-on-surface-variant">
              提示：GPA 计算器暂未内置「{getSchoolLabel(settings.school, schoolList)}」的计算规则，将自动回退至现有规则。
            </p>
          )}
        </div>

        <hr class="border-outline-variant/50" />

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

        {/* Dynamic Material You Theme Color */}
        <div class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="text-[15px] font-semibold text-on-surface">主题色（Material You）</h2>
              <p class="text-[13px] text-on-surface-variant">
                基于官方 HCT 算法自动生成浅色/深色整套语义色板
              </p>
            </div>
            <SegmentedButton
              ariaLabel="主题色来源"
              value={settings.themeColorMode}
              onChange={handleModeChange}
              options={[
                { value: 'default', label: '默认' },
                { value: 'system', label: '系统色' },
                { value: 'custom', label: '自定义' },
                { value: 'image', label: '图片取色' },
              ]}
            />
          </div>

          {settings.themeColorMode === 'system' && (
            <div class="rounded-2xl border border-outline-variant/60 bg-surface-low p-4 space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                  <span
                    class="inline-block h-8 w-8 rounded-full border border-outline-variant shadow-xs"
                    style={{ backgroundColor: systemAccent ?? DEFAULT_THEME_SEED }}
                  />
                  <div>
                    <div class="text-[13px] font-medium text-on-surface">
                      {systemAccent ? `已读取系统强调色 ${systemAccent}` : '当前环境未提供系统强调色'}
                    </div>
                    <div class="text-[12px] text-on-surface-variant">
                      通过浏览器 CSS AccentColor 接口获取；部分系统或隐私模式下会回退为默认色
                    </div>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="outlined"
                  icon="refresh"
                  onClick={() => {
                    const next = detectSystemAccentColor();
                    setSystemAccent(next);
                    patchSettings({ themeColorMode: 'system' });
                    showToast(next ? `已同步系统强调色 ${next}` : '未检测到系统强调色，使用默认蓝');
                  }}
                >
                  重新读取
                </Button>
              </div>
            </div>
          )}

          {settings.themeColorMode === 'custom' && (
            <div class="rounded-2xl border border-outline-variant/60 bg-surface-low p-4 space-y-4">
              <div class="flex flex-wrap items-center gap-2.5" role="group" aria-label="预设主题色">
                {THEME_COLOR_PRESETS.map(preset => {
                  const selected = settings.themeSeedColor.toLowerCase() === preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      title={`${preset.label} (${preset.hex})`}
                      aria-label={`${preset.label} ${preset.hex}`}
                      aria-pressed={selected}
                      onClick={() => applyCustomSeed(preset.hex, 'custom')}
                      class={`md-press inline-flex items-center gap-2 rounded-full border px-2.5 py-1.5 text-[12px] font-medium cursor-pointer transition-colors ${
                        selected
                          ? 'border-primary bg-primary-container text-on-primary-container'
                          : 'border-outline-variant/70 bg-surface-lowest text-on-surface hover:bg-surface-container'
                      }`}
                    >
                      <span
                        class="inline-flex h-4 w-4 items-center justify-center rounded-full border border-black/15 text-white"
                        style={{ backgroundColor: preset.hex }}
                      >
                        {selected && <Icon name="check" size={11} />}
                      </span>
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              <div class="flex flex-wrap items-center gap-3">
                <label class="inline-flex items-center gap-2 text-[13px] text-on-surface-variant cursor-pointer">
                  <span>自由取色</span>
                  <input
                    type="color"
                    aria-label="选择自定义主题色"
                    value={settings.themeSeedColor}
                    onInput={e => applyCustomSeed((e.target as HTMLInputElement).value, 'custom')}
                    class="h-9 w-12 cursor-pointer rounded-xl border border-outline-variant bg-surface-lowest p-1"
                  />
                </label>

                <input
                  type="text"
                  aria-label="十六进制色值"
                  value={hexDraft}
                  placeholder="#2b5ea7"
                  maxLength={7}
                  onInput={e => handleHexCommit((e.target as HTMLInputElement).value)}
                  class="h-9 w-28 rounded-xl border border-outline-variant bg-surface-lowest px-3 font-mono text-[13px] text-on-surface outline-none focus:border-primary"
                />

                {eyeDropperSupported && (
                  <Button size="sm" variant="tonal" icon="sparkle" onClick={handleEyeDropper}>
                    屏幕吸管
                  </Button>
                )}
              </div>
            </div>
          )}

          {settings.themeColorMode === 'image' && (
            <div class="rounded-2xl border border-outline-variant/60 bg-surface-low p-4 space-y-3.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                class="hidden"
                onChange={handleFileChange}
              />

              <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-3">
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt="已选图片预览"
                      class="h-12 w-12 rounded-xl border border-outline-variant object-cover"
                    />
                  ) : (
                    <span
                      class="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-outline-variant/70 text-on-primary"
                      style={{ backgroundColor: settings.themeSeedColor }}
                    >
                      <Icon name="sparkle" size={20} />
                    </span>
                  )}
                  <div>
                    <div class="text-[13px] font-medium text-on-surface">
                      {extractedSwatches.length
                        ? `已提取 ${extractedSwatches.length} 个推荐主色（当前 ${settings.themeSeedColor}）`
                        : `当前种子色 ${settings.themeSeedColor}`}
                    </div>
                    <div class="text-[12px] text-on-surface-variant">
                      仅在本地提取主色并保存色值，不会上传或存储原图
                    </div>
                  </div>
                </div>

                <Button
                  size="sm"
                  variant="tonal"
                  icon="upload"
                  disabled={extracting}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {extracting ? '提取中…' : '选择图片'}
                </Button>
              </div>

              {extractError && <p class="text-[12px] text-error">{extractError}</p>}

              {extractedSwatches.length > 0 && (
                <div class="flex flex-wrap items-center gap-2.5" role="group" aria-label="从图片提取的候选主题色">
                  {extractedSwatches.map((hex, idx) => {
                    const selected = settings.themeSeedColor.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`候选色 ${idx + 1} ${hex}`}
                        aria-pressed={selected}
                        onClick={() => applyCustomSeed(hex, 'image')}
                        class={`md-press inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12px] font-mono cursor-pointer ${
                          selected
                            ? 'border-primary bg-primary-container text-on-primary-container font-semibold'
                            : 'border-outline-variant/70 bg-surface-lowest text-on-surface hover:bg-surface-container'
                        }`}
                      >
                        <span
                          class="inline-flex h-4 w-4 items-center justify-center rounded-full border border-black/15 text-white"
                          style={{ backgroundColor: hex }}
                        >
                          {selected && <Icon name="check" size={11} />}
                        </span>
                        <span>{hex}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Compact live MD3 palette preview */}
          <div class="flex flex-wrap items-center gap-2 text-[12px]">
            <span class="text-on-surface-variant mr-1">当前色板预览：</span>
            <span class="rounded-full bg-primary px-2.5 py-0.5 font-medium text-on-primary">Primary</span>
            <span class="rounded-full bg-primary-container px-2.5 py-0.5 font-medium text-on-primary-container">
              Primary Container
            </span>
            <span class="rounded-full bg-secondary-container px-2.5 py-0.5 font-medium text-on-secondary-container">
              Secondary
            </span>
            <span class="rounded-full bg-tertiary-container px-2.5 py-0.5 font-medium text-on-tertiary-container">
              Tertiary
            </span>
          </div>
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
            <p class="text-[13px] text-on-surface-variant">减弱动效时禁用位移动画、水波纹与过渡</p>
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
