import { useEffect, useState } from 'preact/hooks';
import { appBaseURL } from './app-base';

export type AiApiType = 'openai-compatible' | 'gemini';
export type AiModelCapability = 'vision' | 'reasoning';
export type AiStorageMode = 'local' | 'session';
export type AiModelSlot = 'default' | 'ocr';
export type AiReasoningEffort = 'default' | 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';

export const AI_REASONING_EFFORT_OPTIONS: ReadonlyArray<{
  value: AiReasoningEffort;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  { value: 'default', label: '默认（模型自适应）', shortLabel: '默认', description: '不显式传参，沿用模型默认思考策略' },
  { value: 'off', label: '关闭思考 (off / none)', shortLabel: '关闭', description: '尽量关闭内部思考以获得最快响应' },
  { value: 'minimal', label: '极低 (minimal)', shortLabel: '极低', description: '极少量思考（Gemini 新模型 / GPT-5 等支持）' },
  { value: 'low', label: '低 (low)', shortLabel: '低', description: '轻量推理，兼顾速度与基础步骤核验' },
  { value: 'medium', label: '中 (medium)', shortLabel: '中', description: '均衡推理深度与响应耗时' },
  { value: 'high', label: '高 (high)', shortLabel: '高', description: '深度多步推理，适合难题推导与复杂批改' },
  { value: 'xhigh', label: '极高 (xhigh)', shortLabel: '极高', description: '最大思考深度（Gemini/OpenAI 旗舰新模型支持，不支持时自动降级）' },
];

const VALID_REASONING_EFFORTS = new Set<AiReasoningEffort>([
  'default',
  'off',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
]);

export function normalizeReasoningEffort(raw: unknown): AiReasoningEffort {
  return typeof raw === 'string' && VALID_REASONING_EFFORTS.has(raw as AiReasoningEffort)
    ? (raw as AiReasoningEffort)
    : 'default';
}

export interface AiModelInfo {
  id: string;
  nickname?: string;
  capabilities: AiModelCapability[];
}

export interface AiProviderConfig {
  id: string;
  name: string;
  apiType: AiApiType;
  apiHost: string;
  apiPath?: string;
  apiKey: string;
  models: AiModelInfo[];
  builtin?: boolean;
  /** Optional Gemini fallback: pass API key via `?key=` query param if proxy/browser blocks `x-goog-api-key` preflight */
  geminiKeyInQuery?: boolean;
}

export interface AiModelRef {
  providerId: string;
  modelId: string;
}

export interface AiSettings {
  version: 1;
  enabled: boolean;
  storageMode: AiStorageMode;
  providers: AiProviderConfig[];
  defaultModel: AiModelRef | null;
  ocrModel: AiModelRef | null;
  reasoningEffort: AiReasoningEffort;
}

export interface AiResolvedTarget {
  slot: AiModelSlot;
  provider: AiProviderConfig;
  model: AiModelInfo;
}

export type AiVisionMode = 'direct' | 'ocr' | 'none';

export interface AiStatusSnapshot {
  settings: AiSettings;
  configured: boolean;
  ready: boolean;
  online: boolean;
  visionMode: AiVisionMode;
}

export function getAiStorageKey(): string {
  return 'zhixing-ai:' + appBaseURL().pathname;
}

export function getAiSetupPromptDismissedKey(): string {
  return 'zhixing-ai-prompt-dismissed:' + appBaseURL().pathname;
}

export function isAiSetupPromptDismissed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(getAiSetupPromptDismissedKey()) === '1';
  } catch {
    return false;
  }
}

export function setAiSetupPromptDismissed(dismissed: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (dismissed) localStorage.setItem(getAiSetupPromptDismissedKey(), '1');
    else localStorage.removeItem(getAiSetupPromptDismissedKey());
  } catch {
    /* ignore storage errors */
  }
}

export const BUILTIN_PROVIDERS: ReadonlyArray<AiProviderConfig> = [
  {
    id: 'openai',
    name: 'OpenAI',
    apiType: 'openai-compatible',
    apiHost: 'https://api.openai.com',
    apiPath: '/v1/chat/completions',
    apiKey: '',
    builtin: true,
    models: [
      { id: 'gpt-4o-mini', nickname: 'GPT-4o mini', capabilities: ['vision'] },
      { id: 'gpt-4o', nickname: 'GPT-4o', capabilities: ['vision'] },
      { id: 'o4-mini', nickname: 'o4-mini', capabilities: ['vision', 'reasoning'] },
    ],
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    apiType: 'gemini',
    apiHost: 'https://generativelanguage.googleapis.com',
    apiKey: '',
    builtin: true,
    models: [
      { id: 'gemini-2.5-flash', nickname: 'Gemini 2.5 Flash', capabilities: ['vision', 'reasoning'] },
      { id: 'gemini-2.5-pro', nickname: 'Gemini 2.5 Pro', capabilities: ['vision', 'reasoning'] },
      { id: 'gemini-3-flash-preview', nickname: 'Gemini 3 Flash', capabilities: ['vision', 'reasoning'] },
      { id: 'gemini-2.0-flash', nickname: 'Gemini 2.0 Flash', capabilities: ['vision'] },
    ],
  },
];

export function defaultAiSettings(): AiSettings {
  return {
    version: 1,
    enabled: false,
    storageMode: 'local',
    providers: BUILTIN_PROVIDERS.map(p => ({
      ...p,
      models: p.models.map(m => ({ ...m, capabilities: [...m.capabilities] })),
    })),
    defaultModel: null,
    ocrModel: null,
    reasoningEffort: 'default',
  };
}

export function createCustomProvider(partial: {
  id?: string;
  name?: string;
  apiType?: AiApiType;
  apiHost?: string;
  apiPath?: string;
  apiKey?: string;
  models?: AiModelInfo[];
}): AiProviderConfig {
  const apiType: AiApiType = partial.apiType === 'gemini' ? 'gemini' : 'openai-compatible';
  const id =
    (partial.id && partial.id.trim()) ||
    `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    name: (partial.name || '').trim() || (apiType === 'gemini' ? '自定义 Gemini' : '自定义 OpenAI 兼容'),
    apiType,
    apiHost: (partial.apiHost || '').trim(),
    apiPath: apiType === 'openai-compatible' ? (partial.apiPath || '/v1/chat/completions').trim() : undefined,
    apiKey: (partial.apiKey || '').trim(),
    models: Array.isArray(partial.models) ? partial.models.map(normalizeModelInfo).filter(Boolean) as AiModelInfo[] : [],
    builtin: false,
  };
}

function normalizeCapabilities(raw: unknown): AiModelCapability[] {
  if (!Array.isArray(raw)) return [];
  const out: AiModelCapability[] = [];
  if (raw.includes('vision')) out.push('vision');
  if (raw.includes('reasoning')) out.push('reasoning');
  return out;
}

function normalizeModelInfo(raw: unknown): AiModelInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  if (!id) return null;
  const nickname = typeof obj.nickname === 'string' && obj.nickname.trim() ? obj.nickname.trim() : undefined;
  return {
    id,
    ...(nickname ? { nickname } : {}),
    capabilities: normalizeCapabilities(obj.capabilities),
  };
}

function normalizeProvider(raw: unknown): AiProviderConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim() : '';
  if (!id) return null;
  const apiType: AiApiType = obj.apiType === 'gemini' ? 'gemini' : 'openai-compatible';
  const builtin = BUILTIN_PROVIDERS.find(p => p.id === id);
  const modelsRaw = Array.isArray(obj.models) ? obj.models : [];
  const seen = new Set<string>();
  const models: AiModelInfo[] = [];
  for (const item of modelsRaw) {
    const m = normalizeModelInfo(item);
    if (m && !seen.has(m.id)) {
      seen.add(m.id);
      models.push(m);
    }
  }
  return {
    id,
    name: (typeof obj.name === 'string' && obj.name.trim()) || builtin?.name || id,
    apiType,
    apiHost: typeof obj.apiHost === 'string' ? obj.apiHost.trim() : builtin?.apiHost || '',
    apiPath:
      apiType === 'openai-compatible'
        ? (typeof obj.apiPath === 'string' && obj.apiPath.trim()) || builtin?.apiPath || '/v1/chat/completions'
        : undefined,
    apiKey: typeof obj.apiKey === 'string' ? obj.apiKey.trim() : '',
    models,
    builtin: Boolean(builtin || obj.builtin),
    ...(obj.geminiKeyInQuery ? { geminiKeyInQuery: true } : {}),
  };
}

function normalizeModelRef(raw: unknown): AiModelRef | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const providerId = typeof obj.providerId === 'string' ? obj.providerId.trim() : '';
  const modelId = typeof obj.modelId === 'string' ? obj.modelId.trim() : '';
  if (!providerId || !modelId) return null;
  return { providerId, modelId };
}

export function normalizeAiSettings(raw: unknown, fallbackMode: AiStorageMode = 'local'): AiSettings {
  const defaults = defaultAiSettings();
  if (!raw || typeof raw !== 'object') {
    return { ...defaults, storageMode: fallbackMode };
  }
  const obj = raw as Record<string, unknown>;
  const storageMode: AiStorageMode = obj.storageMode === 'session' ? 'session' : 'local';

  const parsedProviders: AiProviderConfig[] = [];
  const seenIds = new Set<string>();
  if (Array.isArray(obj.providers)) {
    for (const item of obj.providers) {
      const p = normalizeProvider(item);
      if (p && !seenIds.has(p.id)) {
        seenIds.add(p.id);
        parsedProviders.push(p);
      }
    }
  }

  // Ensure built-in templates are always available in the registry
  for (const builtin of BUILTIN_PROVIDERS) {
    if (!seenIds.has(builtin.id)) {
      parsedProviders.unshift({
        ...builtin,
        models: builtin.models.map(m => ({ ...m, capabilities: [...m.capabilities] })),
      });
      seenIds.add(builtin.id);
    }
  }

  const defaultModel = normalizeModelRef(obj.defaultModel);
  const ocrModel = normalizeModelRef(obj.ocrModel);
  const reasoningEffort = normalizeReasoningEffort(obj.reasoningEffort);

  return {
    version: 1,
    enabled: Boolean(obj.enabled),
    storageMode,
    providers: parsedProviders,
    defaultModel,
    ocrModel,
    reasoningEffort,
  };
}

export function isLocalAiHost(host: string): boolean {
  try {
    const u = new URL(host.trim());
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]';
  } catch {
    return false;
  }
}

export function isValidAiHost(host: string): boolean {
  try {
    const u = new URL(host.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isProviderUsable(provider: AiProviderConfig | undefined | null): boolean {
  if (!provider) return false;
  if (!isValidAiHost(provider.apiHost)) return false;
  if (provider.apiKey.trim().length > 0) return true;
  // Allow keyless access only for explicitly configured custom localhost endpoints (e.g., Ollama / LM Studio)
  return !provider.builtin && isLocalAiHost(provider.apiHost);
}

export function resolveModelTarget(settings: AiSettings, slot: AiModelSlot): AiResolvedTarget | null {
  const ref = slot === 'ocr' ? settings.ocrModel : settings.defaultModel;
  if (!ref) return null;
  const provider = settings.providers.find(p => p.id === ref.providerId);
  if (!isProviderUsable(provider)) return null;
  const model = provider!.models.find(m => m.id === ref.modelId);
  if (!model) return null;
  return { slot, provider: provider!, model };
}

export interface UsableModelGroup {
  provider: AiProviderConfig;
  models: AiModelInfo[];
}

export function listUsableModelGroups(settings: AiSettings): UsableModelGroup[] {
  const groups: UsableModelGroup[] = [];
  for (const p of settings.providers) {
    if (!isProviderUsable(p) || p.models.length === 0) continue;
    groups.push({ provider: p, models: p.models });
  }
  return groups;
}

export function encodeModelRef(ref: AiModelRef | null): string {
  return ref ? `${ref.providerId}::${ref.modelId}` : '';
}

export function decodeModelRef(raw: string): AiModelRef | null {
  const idx = raw.indexOf('::');
  if (idx <= 0) return null;
  const providerId = raw.slice(0, idx);
  const modelId = raw.slice(idx + 2);
  if (!providerId || !modelId) return null;
  return { providerId, modelId };
}

export function isAiConfigured(settings: AiSettings): boolean {
  if (!settings.enabled) return false;
  return resolveModelTarget(settings, 'default') !== null;
}

export function getAiVisionMode(settings: AiSettings): AiVisionMode {
  const main = resolveModelTarget(settings, 'default');
  if (main && main.model.capabilities.includes('vision')) return 'direct';
  const ocr = resolveModelTarget(settings, 'ocr');
  if (ocr) return 'ocr';
  return 'none';
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

// ---------------------------------------------------------------------------
// Storage isolation (localStorage / sessionStorage only; never study DB/sync)
// ---------------------------------------------------------------------------

function safeGetStorage(kind: AiStorageMode): Storage | null {
  try {
    if (kind === 'session') return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadAiSettingsFromStorage(): AiSettings {
  const key = getAiStorageKey();
  const sessionStore = safeGetStorage('session');
  try {
    const rawSession = sessionStore?.getItem(key);
    if (rawSession) {
      return normalizeAiSettings(JSON.parse(rawSession), 'session');
    }
  } catch {
    /* ignore corrupt session data */
  }

  const localStore = safeGetStorage('local');
  try {
    const rawLocal = localStore?.getItem(key);
    if (rawLocal) {
      return normalizeAiSettings(JSON.parse(rawLocal), 'local');
    }
  } catch {
    /* ignore corrupt local data */
  }

  return defaultAiSettings();
}

export function writeAiSettingsToStorage(settings: AiSettings): AiSettings {
  const normalized = normalizeAiSettings(settings, settings.storageMode);
  const key = getAiStorageKey();
  const serialized = JSON.stringify(normalized);
  const localStore = safeGetStorage('local');
  const sessionStore = safeGetStorage('session');

  if (normalized.storageMode === 'session') {
    try {
      sessionStore?.setItem(key, serialized);
    } catch {
      /* ignore quota errors */
    }
    try {
      localStore?.removeItem(key);
    } catch {
      /* ignore */
    }
  } else {
    try {
      localStore?.setItem(key, serialized);
    } catch {
      /* ignore quota errors */
    }
    try {
      sessionStore?.removeItem(key);
    } catch {
      /* ignore */
    }
  }
  return normalized;
}

export function clearAiSettingsFromStorage(): void {
  const key = getAiStorageKey();
  try {
    safeGetStorage('local')?.removeItem(key);
  } catch {
    /* ignore */
  }
  try {
    safeGetStorage('session')?.removeItem(key);
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Reactive client-side cache & hooks
// ---------------------------------------------------------------------------

type Listener = () => void;
const listeners = new Set<Listener>();
let cachedSettings: AiSettings | null = null;
let browserListenersAttached = false;

function currentOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

function notifyListeners(): void {
  for (const fn of listeners) fn();
}

function attachBrowserListeners(): void {
  if (browserListenersAttached || typeof window === 'undefined') return;
  browserListenersAttached = true;
  window.addEventListener('storage', e => {
    if (e.key === null || e.key === getAiStorageKey()) {
      cachedSettings = loadAiSettingsFromStorage();
      notifyListeners();
    }
  });
  window.addEventListener('online', notifyListeners);
  window.addEventListener('offline', notifyListeners);
}

export function getAiSettings(): AiSettings {
  attachBrowserListeners();
  if (!cachedSettings) {
    cachedSettings = loadAiSettingsFromStorage();
  }
  return cachedSettings;
}

export function reloadAiSettings(): AiSettings {
  cachedSettings = loadAiSettingsFromStorage();
  notifyListeners();
  return cachedSettings;
}

export function saveAiSettings(next: AiSettings): AiSettings {
  cachedSettings = writeAiSettingsToStorage(next);
  notifyListeners();
  return cachedSettings;
}

export function clearAiSettings(): AiSettings {
  clearAiSettingsFromStorage();
  cachedSettings = defaultAiSettings();
  notifyListeners();
  return cachedSettings;
}

export function subscribeAiSettings(listener: Listener): () => void {
  attachBrowserListeners();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isAiReady(online?: boolean): boolean {
  const isOnline = online ?? currentOnline();
  if (!isOnline) return false;
  return isAiConfigured(getAiSettings());
}

export function getAiStatusSnapshot(online?: boolean): AiStatusSnapshot {
  const settings = getAiSettings();
  const isOnline = online ?? currentOnline();
  const configured = isAiConfigured(settings);
  return {
    settings,
    configured,
    ready: configured && isOnline,
    online: isOnline,
    visionMode: getAiVisionMode(settings),
  };
}

export function useAiStatus(): AiStatusSnapshot {
  const [snap, setSnap] = useState<AiStatusSnapshot>(() => getAiStatusSnapshot());
  useEffect(() => {
    setSnap(getAiStatusSnapshot());
    return subscribeAiSettings(() => setSnap(getAiStatusSnapshot()));
  }, []);
  return snap;
}
