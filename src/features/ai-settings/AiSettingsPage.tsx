import { useMemo, useState } from 'preact/hooks';
import { Button, Card, Chip, PageHeader, SegmentedButton } from '@/design-system/components';
import {
  AI_REASONING_EFFORT_OPTIONS,
  clearAiSettings,
  createCustomProvider,
  decodeModelRef,
  encodeModelRef,
  getAiVisionMode,
  isProviderUsable,
  listUsableModelGroups,
  maskApiKey,
  resolveModelTarget,
  saveAiSettings,
  useAiStatus,
  type AiApiType,
  type AiModelCapability,
  type AiModelInfo,
  type AiProviderConfig,
  type AiReasoningEffort,
  type AiSettings,
  type AiStorageMode,
} from '@/infra/ai-config';
import { AiClientError, inferModelCapabilities, listAiModels, testAiConnection } from '@/infra/ai-client';
import { showToast } from '@/state/store';

interface TestResult {
  status: 'idle' | 'testing' | 'ok' | 'error';
  message?: string;
  hint?: string;
}

const CUSTOM_PRESETS: Array<{
  label: string;
  name: string;
  apiType: AiApiType;
  apiHost: string;
  apiPath?: string;
  models: AiModelInfo[];
}> = [
  {
    label: 'DeepSeek',
    name: 'DeepSeek',
    apiType: 'openai-compatible',
    apiHost: 'https://api.deepseek.com',
    apiPath: '/v1/chat/completions',
    models: [
      { id: 'deepseek-chat', nickname: 'DeepSeek V3', capabilities: [] },
      { id: 'deepseek-reasoner', nickname: 'DeepSeek R1', capabilities: ['reasoning'] },
    ],
  },
  {
    label: 'OpenRouter',
    name: 'OpenRouter',
    apiType: 'openai-compatible',
    apiHost: 'https://openrouter.ai/api',
    apiPath: '/v1/chat/completions',
    models: [
      { id: 'google/gemini-2.5-flash', capabilities: ['vision', 'reasoning'] },
      { id: 'openai/gpt-4o-mini', capabilities: ['vision'] },
    ],
  },
  {
    label: '硅基流动',
    name: 'SiliconFlow',
    apiType: 'openai-compatible',
    apiHost: 'https://api.siliconflow.cn',
    apiPath: '/v1/chat/completions',
    models: [
      { id: 'Qwen/Qwen2.5-VL-72B-Instruct', capabilities: ['vision'] },
      { id: 'deepseek-ai/DeepSeek-V3', capabilities: [] },
    ],
  },
  {
    label: '本地 Ollama',
    name: 'Ollama (本地)',
    apiType: 'openai-compatible',
    apiHost: 'http://127.0.0.1:11434',
    apiPath: '/v1/chat/completions',
    models: [{ id: 'qwen2.5:7b', capabilities: [] }],
  },
];

export default function AiSettingsPage() {
  const aiStatus = useAiStatus();
  const settings = aiStatus.settings;

  const [selectedProviderId, setSelectedProviderId] = useState<string>(
    () => settings.defaultModel?.providerId || settings.providers[0]?.id || 'openai',
  );
  const [showKey, setShowKey] = useState(false);
  const [newModelId, setNewModelId] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [addingCustom, setAddingCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customApiType, setCustomApiType] = useState<AiApiType>('openai-compatible');
  const [customHost, setCustomHost] = useState('');

  const [mainTest, setMainTest] = useState<TestResult>({ status: 'idle' });
  const [ocrTest, setOcrTest] = useState<TestResult>({ status: 'idle' });
  const [fetchingModels, setFetchingModels] = useState(false);
  const [fetchedModels, setFetchedModels] = useState<AiModelInfo[] | null>(null);
  const [fetchFilter, setFetchFilter] = useState('');
  const [fetchError, setFetchError] = useState('');

  const activeProvider: AiProviderConfig | undefined =
    settings.providers.find(p => p.id === selectedProviderId) ?? settings.providers[0];

  const commit = (updater: (prev: AiSettings) => AiSettings) => {
    saveAiSettings(updater(settings));
  };

  const updateProvider = (providerId: string, patch: Partial<AiProviderConfig>) => {
    commit(prev => ({
      ...prev,
      providers: prev.providers.map(p => (p.id === providerId ? { ...p, ...patch } : p)),
    }));
  };

  const usableOptions = useMemo(() => listUsableModelGroups(settings), [settings]);
  const mainTarget = useMemo(() => resolveModelTarget(settings, 'default'), [settings]);
  const ocrTarget = useMemo(() => resolveModelTarget(settings, 'ocr'), [settings]);
  const visionMode = useMemo(() => getAiVisionMode(settings), [settings]);
  const currentEffortMeta = useMemo(
    () => AI_REASONING_EFFORT_OPTIONS.find(o => o.value === settings.reasoningEffort) ?? AI_REASONING_EFFORT_OPTIONS[0],
    [settings.reasoningEffort],
  );

  const handleAddModel = (provider: AiProviderConfig, modelInfo: AiModelInfo) => {
    const cleanId = modelInfo.id.trim();
    if (!cleanId) return;
    if (provider.models.some(m => m.id === cleanId)) {
      showToast(`模型 ${cleanId} 已存在`);
      return;
    }
    updateProvider(provider.id, {
      models: [...provider.models, { ...modelInfo, id: cleanId }],
    });
    setNewModelId('');
  };

  const handleToggleCapability = (provider: AiProviderConfig, modelId: string, cap: AiModelCapability) => {
    updateProvider(provider.id, {
      models: provider.models.map(m => {
        if (m.id !== modelId) return m;
        const has = m.capabilities.includes(cap);
        const nextCaps = has ? m.capabilities.filter(c => c !== cap) : [...m.capabilities, cap];
        return { ...m, capabilities: nextCaps };
      }),
    });
  };

  const handleRemoveModel = (provider: AiProviderConfig, modelId: string) => {
    commit(prev => {
      const providers = prev.providers.map(p =>
        p.id === provider.id ? { ...p, models: p.models.filter(m => m.id !== modelId) } : p,
      );
      const defaultModel =
        prev.defaultModel?.providerId === provider.id && prev.defaultModel?.modelId === modelId
          ? null
          : prev.defaultModel;
      const ocrModel =
        prev.ocrModel?.providerId === provider.id && prev.ocrModel?.modelId === modelId ? null : prev.ocrModel;
      return { ...prev, providers, defaultModel, ocrModel };
    });
  };

  const handleAddCustomProvider = (preset?: (typeof CUSTOM_PRESETS)[number]) => {
    const created = preset
      ? createCustomProvider({
          name: preset.name,
          apiType: preset.apiType,
          apiHost: preset.apiHost,
          apiPath: preset.apiPath,
          models: preset.models,
        })
      : createCustomProvider({
          name: customName || (customApiType === 'gemini' ? '自定义 Gemini' : '自定义 OpenAI 兼容'),
          apiType: customApiType,
          apiHost: customHost,
        });
    commit(prev => ({
      ...prev,
      providers: [...prev.providers, created],
    }));
    setSelectedProviderId(created.id);
    setAddingCustom(false);
    setCustomName('');
    setCustomHost('');
    setFetchedModels(null);
    setFetchError('');
    showToast(`已添加供应商「${created.name}」`);
  };

  const handleDeleteProvider = (provider: AiProviderConfig) => {
    if (provider.builtin) return;
    commit(prev => {
      const providers = prev.providers.filter(p => p.id !== provider.id);
      const defaultModel = prev.defaultModel?.providerId === provider.id ? null : prev.defaultModel;
      const ocrModel = prev.ocrModel?.providerId === provider.id ? null : prev.ocrModel;
      return { ...prev, providers, defaultModel, ocrModel };
    });
    setSelectedProviderId(settings.providers[0]?.id || 'openai');
    showToast(`已删除供应商「${provider.name}」`);
  };

  const handleTestSlot = async (slot: 'default' | 'ocr') => {
    const target = slot === 'default' ? mainTarget : ocrTarget;
    const setRes = slot === 'default' ? setMainTest : setOcrTest;
    if (!target) {
      setRes({ status: 'error', message: '请先为该槽位选择已填好 Key 与 Host 的模型。' });
      return;
    }
    setRes({ status: 'testing', message: '正在测试连接…' });
    try {
      const r = await testAiConnection(target);
      setRes({
        status: 'ok',
        message: `连接成功（${r.latencyMs} ms）${r.sample ? ` · 返回：${r.sample}` : ''}`,
      });
    } catch (err: any) {
      if (err instanceof AiClientError) {
        setRes({ status: 'error', message: err.message, hint: err.hint });
      } else {
        setRes({ status: 'error', message: err?.message || '测试失败' });
      }
    }
  };

  const handleFetchModels = async (provider: AiProviderConfig) => {
    setFetchingModels(true);
    setFetchError('');
    setFetchedModels(null);
    try {
      const list = await listAiModels(provider);
      if (!list.length) {
        setFetchError('未从接口返回可用模型，请手动输入模型 ID 添加。');
      } else {
        setFetchedModels(list);
        setFetchFilter('');
      }
    } catch (err: any) {
      setFetchError(err instanceof AiClientError ? `${err.message} ${err.hint}` : err?.message || '拉取失败');
    } finally {
      setFetchingModels(false);
    }
  };

  const handleClearAll = () => {
    clearAiSettings();
    setConfirmClear(false);
    setMainTest({ status: 'idle' });
    setOcrTest({ status: 'idle' });
    setFetchedModels(null);
    setSelectedProviderId('openai');
    showToast('已清除全部本地 AI Key 与配置');
  };

  const filteredFetched = useMemo(() => {
    if (!fetchedModels) return [];
    const q = fetchFilter.trim().toLowerCase();
    return q ? fetchedModels.filter(m => m.id.toLowerCase().includes(q)) : fetchedModels;
  }, [fetchedModels, fetchFilter]);

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="AI 助教配置"
        subtitle="纯前端自带 Key（BYOK），配置与密钥仅存本机浏览器，不写入学习备份与云端同步"
      />

      <Card class="space-y-6">
        {/* Header & Master Switch */}
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-[15px] font-semibold text-on-surface">AI 评判与错题解析总开关</h2>
              {aiStatus.ready ? (
                <Chip tone="success">
                  已就绪 · {visionMode === 'direct' ? '多模态识图' : visionMode === 'ocr' ? 'OCR 双段识图' : '仅纯文本'}
                </Chip>
              ) : aiStatus.configured && !aiStatus.online ? (
                <Chip tone="warning">当前离线</Chip>
              ) : settings.enabled ? (
                <Chip tone="warning">待选择模型或填写 Key</Chip>
              ) : (
                <Chip>已关闭（刷题/错题页完全隐藏）</Chip>
              )}
            </div>
            <p class="text-[13px] text-on-surface-variant">
              开启并配置好主模型后，刷题页与错题页将解锁提示、解答/填空评判、错题解析与答对追问，并支持在刷题页随时切换模型与思考强度。
            </p>
          </div>

          <label class="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={e => commit(prev => ({ ...prev, enabled: (e.target as HTMLInputElement).checked }))}
              class="h-4 w-4 accent-primary cursor-pointer"
            />
            <span class="text-[14px] font-medium text-on-surface">{settings.enabled ? '已开启' : '未开启'}</span>
          </label>
        </div>

        {/* Privacy Storage Mode & Clear All */}
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-outline-variant/50 bg-surface-low/70 px-4 py-3">
          <div class="space-y-0.5">
            <div class="text-[13px] font-medium text-on-surface">Key 存储范围</div>
            <div class="text-[12px] text-on-surface-variant">
              {settings.storageMode === 'session'
                ? '仅保存在当前标签页会话（sessionStorage），关闭标签页即自动销毁'
                : '仅保存在当前浏览器本地（localStorage），与学习数据及同步完全隔离'}
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <SegmentedButton<AiStorageMode>
              ariaLabel="AI Key 存储模式"
              value={settings.storageMode}
              onChange={storageMode => {
                commit(prev => ({ ...prev, storageMode }));
                showToast(storageMode === 'session' ? '已切换为仅本次会话保存（已清除本地存储）' : '已切换为本地保存');
              }}
              options={[
                { value: 'local', label: '本地保存' },
                { value: 'session', label: '仅本次会话' },
              ]}
            />
            {!confirmClear ? (
              <Button variant="outlined" tone="danger" size="sm" icon="trash" onClick={() => setConfirmClear(true)}>
                清除全部 Key
              </Button>
            ) : (
              <div class="inline-flex items-center gap-1.5">
                <Button variant="filled" tone="danger" size="sm" onClick={handleClearAll}>
                  确认清除
                </Button>
                <Button variant="text" size="sm" onClick={() => setConfirmClear(false)}>
                  取消
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Default Model, Reasoning Effort & OCR Model Slots */}
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="space-y-2.5 rounded-2xl border border-outline-variant/60 bg-surface-lowest p-4">
            <div class="flex items-center justify-between gap-2">
              <label for="ai-default-model" class="text-[13px] font-semibold text-on-surface">
                主模型（defaultModel）
              </label>
              <Button
                variant="tonal"
                size="sm"
                disabled={!mainTarget || mainTest.status === 'testing'}
                onClick={() => handleTestSlot('default')}
              >
                {mainTest.status === 'testing' ? '测试中…' : '测试连接'}
              </Button>
            </div>
            <select
              id="ai-default-model"
              value={encodeModelRef(settings.defaultModel)}
              onChange={e => {
                setMainTest({ status: 'idle' });
                commit(prev => ({ ...prev, defaultModel: decodeModelRef((e.target as HTMLSelectElement).value) }));
              }}
              class="h-10 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
            >
              <option value="">— 请先在下方填写 Key 后选择 —</option>
              {usableOptions.map(group => (
                <optgroup key={group.provider.id} label={group.provider.name}>
                  {group.models.map(m => (
                    <option key={`${group.provider.id}::${m.id}`} value={`${group.provider.id}::${m.id}`}>
                      {m.id}
                      {m.capabilities.includes('vision') ? ' [视觉]' : ''}
                      {m.capabilities.includes('reasoning') ? ' [推理]' : ''}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            <div class="space-y-1 pt-1">
              <div class="flex items-center justify-between">
                <label for="ai-reasoning-effort" class="text-[12px] font-semibold text-on-surface">
                  默认思考强度（仅推理模型生效）
                </label>
                {mainTarget && !mainTarget.model.capabilities.includes('reasoning') && (
                  <span class="text-[11px] text-on-surface-variant">当前主模型未勾选「推理」</span>
                )}
              </div>
              <select
                id="ai-reasoning-effort"
                value={settings.reasoningEffort}
                onChange={e =>
                  commit(prev => ({
                    ...prev,
                    reasoningEffort: (e.target as HTMLSelectElement).value as AiReasoningEffort,
                  }))
                }
                class="h-9 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
              >
                {AI_REASONING_EFFORT_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p class="text-[11.5px] text-on-surface-variant">
                {currentEffortMeta.description}。Gemini 3/4 新模型映射为 thinkingLevel（含 minimal / xhigh），Gemini 2.5 映射为 thinkingBudget，OpenAI 兼容映射为 reasoning_effort；遇不支持自动降级。刷题页内也可随时切换。
              </p>
            </div>

            {mainTest.status !== 'idle' && (
              <div
                class={`rounded-xl px-3 py-2 text-[12px] ${
                  mainTest.status === 'ok'
                    ? 'bg-success-container/60 text-on-success-container'
                    : mainTest.status === 'error'
                      ? 'bg-error-container/60 text-on-error-container'
                      : 'bg-surface-container text-on-surface-variant'
                }`}
              >
                <div class="font-medium">{mainTest.message}</div>
                {mainTest.hint && <div class="mt-1 opacity-90">{mainTest.hint}</div>}
              </div>
            )}
          </div>

          <div class="space-y-2.5 rounded-2xl border border-outline-variant/60 bg-surface-lowest p-4">
            <div class="flex items-center justify-between gap-2">
              <label for="ai-ocr-model" class="text-[13px] font-semibold text-on-surface">
                独立视觉 / OCR 模型（可选）
              </label>
              <Button
                variant="tonal"
                size="sm"
                disabled={!ocrTarget || ocrTest.status === 'testing'}
                onClick={() => handleTestSlot('ocr')}
              >
                {ocrTest.status === 'testing' ? '测试中…' : '测试连接'}
              </Button>
            </div>
            <select
              id="ai-ocr-model"
              value={encodeModelRef(settings.ocrModel)}
              onChange={e => {
                setOcrTest({ status: 'idle' });
                commit(prev => ({ ...prev, ocrModel: decodeModelRef((e.target as HTMLSelectElement).value) }));
              }}
              class="h-10 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
            >
              <option value="">不单独配置（主模型支持视觉时无需配置）</option>
              {usableOptions.map(group => (
                <optgroup key={group.provider.id} label={group.provider.name}>
                  {group.models.map(m => (
                    <option key={`${group.provider.id}::${m.id}`} value={`${group.provider.id}::${m.id}`}>
                      {m.id}
                      {m.capabilities.includes('vision') ? ' [视觉]' : ''}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <p class="text-[12px] text-on-surface-variant">
              当主模型为纯文本模型（如 DeepSeek R1/V3）时，由本槽位先将公式图/手写稿转写为 LaTeX，再交主模型作答。OCR 阶段默认关闭高强度思考以保证速度。
            </p>
            {ocrTest.status !== 'idle' && (
              <div
                class={`rounded-xl px-3 py-2 text-[12px] ${
                  ocrTest.status === 'ok'
                    ? 'bg-success-container/60 text-on-success-container'
                    : ocrTest.status === 'error'
                      ? 'bg-error-container/60 text-on-error-container'
                      : 'bg-surface-container text-on-surface-variant'
                }`}
              >
                <div class="font-medium">{ocrTest.message}</div>
                {ocrTest.hint && <div class="mt-1 opacity-90">{ocrTest.hint}</div>}
              </div>
            )}
          </div>
        </div>

        {/* Vision capability warning */}
        {mainTarget && visionMode === 'none' && (
          <div class="rounded-2xl border border-warning/50 bg-warning-container/40 px-4 py-3 text-[13px] text-on-warning-container">
            当前主模型未勾选「视觉（vision）」且未配置独立 OCR 模型：纯文本题目可正常使用 AI，但含公式插图或手写草稿的题目将被拦截（防止静默丢图误判）。
          </div>
        )}
      </Card>

      {/* Provider Registry */}
      <Card class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-[15px] font-semibold text-on-surface">模型供应商配置</h2>
            <p class="text-[12px] text-on-surface-variant">
              支持 OpenAI 兼容协议与 Google Gemini 原生接口，可添加任意中转或本地模型
            </p>
          </div>
          <Button variant="tonal" size="sm" icon="plus" onClick={() => setAddingCustom(v => !v)}>
            添加自定义供应商
          </Button>
        </div>

        {/* Add Custom Provider Drawer */}
        {addingCustom && (
          <div class="space-y-3 rounded-2xl border border-primary/40 bg-primary-container/20 p-4">
            <div class="flex flex-wrap items-center gap-2 text-[12px]">
              <span class="font-medium text-on-surface">快速模板：</span>
              {CUSTOM_PRESETS.map(preset => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handleAddCustomProvider(preset)}
                  class="rounded-full border border-outline-variant bg-surface-lowest px-3 py-1 text-[12px] font-medium text-on-surface hover:border-primary hover:text-primary cursor-pointer"
                >
                  + {preset.label}
                </button>
              ))}
            </div>
            <div class="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={customName}
                onInput={e => setCustomName((e.target as HTMLInputElement).value)}
                placeholder="供应商名称（如 我的中转）"
                class="h-9 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
              />
              <select
                aria-label="接口协议类型"
                value={customApiType}
                onChange={e => setCustomApiType((e.target as HTMLSelectElement).value as AiApiType)}
                class="h-9 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
              >
                <option value="openai-compatible">OpenAI 兼容接口</option>
                <option value="gemini">Google Gemini 接口</option>
              </select>
              <input
                type="url"
                value={customHost}
                onInput={e => setCustomHost((e.target as HTMLInputElement).value)}
                placeholder="API Host（如 https://api.example.com）"
                class="h-9 rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
              />
            </div>
            <div class="flex items-center gap-2">
              <Button variant="filled" size="sm" onClick={() => handleAddCustomProvider()}>
                创建供应商
              </Button>
              <Button variant="text" size="sm" onClick={() => setAddingCustom(false)}>
                取消
              </Button>
            </div>
          </div>
        )}

        {/* Provider Tabs */}
        <div class="flex flex-wrap gap-2">
          {settings.providers.map(p => {
            const active = p.id === activeProvider?.id;
            const usable = isProviderUsable(p);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelectedProviderId(p.id);
                  setShowKey(false);
                  setFetchedModels(null);
                  setFetchError('');
                }}
                class={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium cursor-pointer transition-colors ${
                  active
                    ? 'border-primary bg-secondary-container text-on-secondary-container'
                    : 'border-outline-variant/70 bg-surface-lowest text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                <span class={`h-2 w-2 rounded-full ${usable ? 'bg-success' : 'bg-outline-variant'}`} />
                <span>{p.name}</span>
              </button>
            );
          })}
        </div>

        {/* Active Provider Editor */}
        {activeProvider && (
          <div class="space-y-4 rounded-2xl border border-outline-variant/60 bg-surface-low/50 p-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-2">
                {activeProvider.builtin ? (
                  <span class="text-[14px] font-semibold text-on-surface">{activeProvider.name}</span>
                ) : (
                  <input
                    type="text"
                    aria-label="供应商名称"
                    value={activeProvider.name}
                    onInput={e => updateProvider(activeProvider.id, { name: (e.target as HTMLInputElement).value })}
                    class="h-8 rounded-lg border border-outline-variant bg-surface-lowest px-2.5 text-[13px] font-semibold text-on-surface outline-none focus:border-primary"
                  />
                )}
                <Chip>{activeProvider.apiType === 'gemini' ? 'Gemini API' : 'OpenAI 兼容'}</Chip>
              </div>
              {!activeProvider.builtin && (
                <Button
                  variant="text"
                  tone="danger"
                  size="sm"
                  icon="delete"
                  onClick={() => handleDeleteProvider(activeProvider)}
                >
                  删除供应商
                </Button>
              )}
            </div>

            <div class="grid gap-3 sm:grid-cols-2">
              <label class="block space-y-1">
                <span class="text-[12px] font-medium text-on-surface-variant">API Host</span>
                <input
                  type="url"
                  value={activeProvider.apiHost}
                  placeholder={
                    activeProvider.apiType === 'gemini'
                      ? 'https://generativelanguage.googleapis.com'
                      : 'https://api.openai.com'
                  }
                  onInput={e => updateProvider(activeProvider.id, { apiHost: (e.target as HTMLInputElement).value })}
                  class="h-9 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 font-mono text-[13px] text-on-surface outline-none focus:border-primary"
                />
              </label>

              {activeProvider.apiType === 'openai-compatible' && (
                <label class="block space-y-1">
                  <span class="text-[12px] font-medium text-on-surface-variant">API Path</span>
                  <input
                    type="text"
                    value={activeProvider.apiPath ?? '/v1/chat/completions'}
                    placeholder="/v1/chat/completions"
                    onInput={e => updateProvider(activeProvider.id, { apiPath: (e.target as HTMLInputElement).value })}
                    class="h-9 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 font-mono text-[13px] text-on-surface outline-none focus:border-primary"
                  />
                </label>
              )}
            </div>

            <div class="space-y-1.5">
              <div class="flex items-center justify-between">
                <label for="ai-provider-key" class="text-[12px] font-medium text-on-surface-variant">
                  API Key
                  {activeProvider.apiKey.trim() && (
                    <span class="ml-2 font-mono text-[11px] text-primary">
                      （已保存：{maskApiKey(activeProvider.apiKey)}）
                    </span>
                  )}
                </label>
                <button
                  type="button"
                  onClick={() => setShowKey(v => !v)}
                  class="text-[12px] font-medium text-primary hover:underline cursor-pointer"
                >
                  {showKey ? '隐藏明文' : '显示明文'}
                </button>
              </div>
              <input
                id="ai-provider-key"
                type={(showKey ? 'text' : 'password') as 'text'}
                autocomplete="off"
                spellcheck={false}
                value={activeProvider.apiKey}
                placeholder="输入你的 API Key（本地 Ollama 可留空）"
                onInput={e => updateProvider(activeProvider.id, { apiKey: (e.target as HTMLInputElement).value })}
                class="h-9 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 font-mono text-[13px] text-on-surface outline-none focus:border-primary"
              />
              {activeProvider.apiType === 'gemini' && (
                <label class="mt-1 inline-flex items-center gap-2 text-[12px] text-on-surface-variant cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={Boolean(activeProvider.geminiKeyInQuery)}
                    onChange={e =>
                      updateProvider(activeProvider.id, {
                        geminiKeyInQuery: (e.target as HTMLInputElement).checked || undefined,
                      })
                    }
                    class="accent-primary"
                  />
                  通过查询参数 (?key=) 传递 Key（默认走 x-goog-api-key 请求头；若中转 CORS 拦截预检可勾选）
                </label>
              )}
            </div>

            {/* Models list */}
            <div class="space-y-2.5 pt-1">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-[12px] font-semibold text-on-surface">
                  模型列表与能力标记（{activeProvider.models.length}）
                </span>
                <Button
                  variant="outlined"
                  size="sm"
                  icon="refresh"
                  disabled={fetchingModels || !activeProvider.apiHost.trim()}
                  onClick={() => handleFetchModels(activeProvider)}
                >
                  {fetchingModels ? '拉取中…' : '拉取模型列表'}
                </Button>
              </div>

              {fetchError && (
                <div class="rounded-xl bg-error-container/50 px-3 py-2 text-[12px] text-on-error-container">
                  {fetchError}
                </div>
              )}

              {fetchedModels && (
                <div class="space-y-2 rounded-xl border border-outline-variant bg-surface-lowest p-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="search"
                      value={fetchFilter}
                      onInput={e => setFetchFilter((e.target as HTMLInputElement).value)}
                      placeholder={`筛选远程模型（共 ${fetchedModels.length} 个）…`}
                      class="h-8 flex-1 min-w-[160px] rounded-lg border border-outline-variant bg-surface-low px-2.5 text-[12px] text-on-surface outline-none focus:border-primary"
                    />
                    <Button variant="text" size="sm" onClick={() => setFetchedModels(null)}>
                      收起
                    </Button>
                  </div>
                  <div class="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
                    {filteredFetched.slice(0, 80).map(m => {
                      const exists = activeProvider.models.some(existing => existing.id === m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={exists}
                          onClick={() => handleAddModel(activeProvider, m)}
                          class={`rounded-full border px-2.5 py-1 font-mono text-[11px] cursor-pointer disabled:opacity-45 disabled:cursor-default ${
                            exists
                              ? 'border-outline-variant/40 bg-surface-container text-on-surface-variant'
                              : 'border-outline-variant bg-surface-lowest text-on-surface hover:border-primary hover:text-primary'
                          }`}
                        >
                          {exists ? '✓ ' : '+ '}
                          {m.id}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeProvider.models.length > 0 ? (
                <ul class="divide-y divide-outline-variant/40 rounded-xl border border-outline-variant/60 bg-surface-lowest">
                  {activeProvider.models.map(m => {
                    const isMain =
                      settings.defaultModel?.providerId === activeProvider.id &&
                      settings.defaultModel?.modelId === m.id;
                    const isOcr =
                      settings.ocrModel?.providerId === activeProvider.id && settings.ocrModel?.modelId === m.id;
                    const usable = isProviderUsable(activeProvider);
                    return (
                      <li key={m.id} class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[13px]">
                        <div class="min-w-0 flex-1">
                          <span class="font-mono font-medium text-on-surface break-all">{m.id}</span>
                          {m.nickname && m.nickname !== m.id && (
                            <span class="ml-2 text-[12px] text-on-surface-variant">{m.nickname}</span>
                          )}
                        </div>
                        <div class="flex flex-wrap items-center gap-3">
                          <label class="inline-flex items-center gap-1 text-[12px] text-on-surface-variant cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={m.capabilities.includes('vision')}
                              onChange={() => handleToggleCapability(activeProvider, m.id, 'vision')}
                              class="accent-primary"
                            />
                            视觉
                          </label>
                          <label class="inline-flex items-center gap-1 text-[12px] text-on-surface-variant cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={m.capabilities.includes('reasoning')}
                              onChange={() => handleToggleCapability(activeProvider, m.id, 'reasoning')}
                              class="accent-primary"
                            />
                            推理
                          </label>
                          <button
                            type="button"
                            disabled={!usable}
                            onClick={() =>
                              commit(prev => ({
                                ...prev,
                                defaultModel: { providerId: activeProvider.id, modelId: m.id },
                              }))
                            }
                            class={`rounded-full px-2.5 py-0.5 text-[11px] font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              isMain
                                ? 'bg-primary text-on-primary'
                                : 'bg-surface-container text-on-surface-variant hover:text-primary'
                            }`}
                          >
                            {isMain ? '当前主模型' : '设为主模型'}
                          </button>
                          <button
                            type="button"
                            disabled={!usable}
                            onClick={() =>
                              commit(prev => ({
                                ...prev,
                                ocrModel: isOcr ? null : { providerId: activeProvider.id, modelId: m.id },
                              }))
                            }
                            class={`rounded-full px-2.5 py-0.5 text-[11px] font-medium cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              isOcr
                                ? 'bg-secondary-container text-on-secondary-container'
                                : 'bg-surface-container text-on-surface-variant hover:text-primary'
                            }`}
                          >
                            {isOcr ? 'OCR 槽位 ✓' : '设为 OCR'}
                          </button>
                          <button
                            type="button"
                            aria-label={`移除模型 ${m.id}`}
                            onClick={() => handleRemoveModel(activeProvider, m.id)}
                            class="text-[12px] text-on-surface-variant hover:text-error cursor-pointer px-1"
                          >
                            移除
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p class="text-[12px] text-on-surface-variant">暂无模型，请在下方手动输入模型 ID 或点击「拉取模型列表」。</p>
              )}

              <div class="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newModelId}
                  onInput={e => setNewModelId((e.target as HTMLInputElement).value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && newModelId.trim()) {
                      e.preventDefault();
                      handleAddModel(activeProvider, {
                        id: newModelId.trim(),
                        capabilities: inferModelCapabilities(newModelId.trim()),
                      });
                    }
                  }}
                  placeholder="手动添加模型 ID（如 gpt-5 / gemini-3-flash-preview / deepseek-chat）"
                  class="h-9 flex-1 min-w-[200px] rounded-xl border border-outline-variant bg-surface-lowest px-3 font-mono text-[13px] text-on-surface outline-none focus:border-primary"
                />
                <Button
                  variant="tonal"
                  size="sm"
                  icon="plus"
                  disabled={!newModelId.trim()}
                  onClick={() =>
                    handleAddModel(activeProvider, {
                      id: newModelId.trim(),
                      capabilities: inferModelCapabilities(newModelId.trim()),
                    })
                  }
                >
                  添加模型
                </Button>
              </div>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
