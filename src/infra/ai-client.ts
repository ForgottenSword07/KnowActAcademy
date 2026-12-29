import type {
  AiModelCapability,
  AiModelInfo,
  AiProviderConfig,
  AiReasoningEffort,
  AiResolvedTarget,
} from './ai-config';

export type AiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; mimeType: string; dataBase64: string; label?: string };

export interface AiMessage {
  role: 'user' | 'assistant';
  content: string | AiContentPart[];
}

export interface AiRequest {
  system: string;
  messages: AiMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  reasoningEffort?: AiReasoningEffort;
  jsonMode?: boolean;
  stream?: boolean;
  onDelta?: (delta: string, accumulated: string) => void;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface AiUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface AiResponse {
  text: string;
  usage?: AiUsage;
  finishReason?: string;
  streamed?: boolean;
}

export type AiErrorCode =
  | 'cors_or_network'
  | 'auth'
  | 'not_found'
  | 'rate_limit'
  | 'bad_request'
  | 'server'
  | 'timeout'
  | 'aborted'
  | 'parse_error';

export class AiClientError extends Error {
  code: AiErrorCode;
  status?: number;
  hint: string;

  constructor(code: AiErrorCode, message: string, hint: string, status?: number) {
    super(message);
    this.name = 'AiClientError';
    this.code = code;
    this.hint = hint;
    this.status = status;
  }
}

export interface BuiltHttpRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function trimTrailingSlash(host: string): string {
  return host.trim().replace(/\/+$/, '');
}

function ensureLeadingSlash(p: string): string {
  const clean = p.trim();
  if (!clean) return '/v1/chat/completions';
  return clean.startsWith('/') ? clean : '/' + clean;
}

function isOpenAiReasoningSeries(modelId: string): boolean {
  return /^(o1|o3|o4|gpt-5)([-._]|$)/i.test(modelId.trim());
}

function isGemini25Model(modelId: string): boolean {
  return /^gemini-2\.5/i.test(modelId.replace(/^models\//, '').trim());
}

const GEMINI_25_THINKING_BUDGETS: Record<Exclude<AiReasoningEffort, 'default'>, number> = {
  off: 0,
  minimal: 512,
  low: 1024,
  medium: 4096,
  high: 16384,
  xhigh: 24576,
};

const GEMINI_THINKING_LEVELS: Record<Exclude<AiReasoningEffort, 'default'>, string> = {
  off: 'MINIMAL',
  minimal: 'MINIMAL',
  low: 'LOW',
  medium: 'MEDIUM',
  high: 'HIGH',
  xhigh: 'XHIGH',
};

const REASONING_TOKEN_HEADROOM: Record<AiReasoningEffort, number> = {
  default: 3072,
  off: 0,
  minimal: 512,
  low: 2048,
  medium: 4096,
  high: 12288,
  xhigh: 20480,
};

function effectiveMaxOutputTokens(
  baseMax: number | undefined,
  hasReasoningCap: boolean,
  effort: AiReasoningEffort | undefined,
): number | undefined {
  if (typeof baseMax !== 'number' || baseMax <= 0) return undefined;
  if (!hasReasoningCap) return baseMax;
  const eff = effort ?? 'default';
  if (eff === 'off') return baseMax;
  return baseMax + REASONING_TOKEN_HEADROOM[eff];
}

function toOpenAiContent(content: string | AiContentPart[]): string | Array<Record<string, unknown>> {
  if (typeof content === 'string') return content;
  if (content.length === 1 && content[0].type === 'text') return content[0].text;
  const parts: Array<Record<string, unknown>> = [];
  for (const part of content) {
    if (part.type === 'text') {
      parts.push({ type: 'text', text: part.text });
    } else {
      if (part.label) {
        parts.push({ type: 'text', text: part.label });
      }
      parts.push({
        type: 'image_url',
        image_url: {
          url: `data:${part.mimeType};base64,${part.dataBase64}`,
        },
      });
    }
  }
  return parts;
}

export function buildOpenAiRequest(
  target: AiResolvedTarget,
  request: AiRequest,
  opts: { disableJsonFormat?: boolean; disableReasoningEffort?: boolean } = {},
): BuiltHttpRequest {
  const host = trimTrailingSlash(target.provider.apiHost);
  const path = ensureLeadingSlash(target.provider.apiPath || '/v1/chat/completions');
  const url = `${host}${path}`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (target.provider.apiKey.trim()) {
    headers.Authorization = `Bearer ${target.provider.apiKey.trim()}`;
  }

  const messages: Array<{ role: string; content: string | Array<Record<string, unknown>> }> = [];
  if (request.system.trim()) {
    messages.push({ role: 'system', content: request.system });
  }
  for (const msg of request.messages) {
    messages.push({
      role: msg.role,
      content: toOpenAiContent(msg.content),
    });
  }

  const body: Record<string, unknown> = {
    model: target.model.id,
    messages,
  };

  const hasReasoningCap = target.model.capabilities.includes('reasoning');
  const effort = request.reasoningEffort ?? 'default';
  const sendEffort = !opts.disableReasoningEffort && hasReasoningCap && effort !== 'default';
  const isOSeries = isOpenAiReasoningSeries(target.model.id);

  if (sendEffort) {
    body.reasoning_effort = effort === 'off' ? 'none' : effort;
  }

  // Reasoning models / active reasoning_effort often reject custom temperature
  if (typeof request.temperature === 'number' && !isOSeries && (!sendEffort || effort === 'off')) {
    body.temperature = request.temperature;
  }

  const maxTokens = effectiveMaxOutputTokens(request.maxOutputTokens, hasReasoningCap, effort);
  if (typeof maxTokens === 'number' && maxTokens > 0) {
    if (isOSeries) {
      body.max_completion_tokens = maxTokens;
    } else {
      body.max_tokens = maxTokens;
    }
  }
  if (request.jsonMode && !opts.disableJsonFormat) {
    body.response_format = { type: 'json_object' };
  }
  if (request.stream && !request.jsonMode) {
    body.stream = true;
  }

  return { url, headers, body };
}

function toGeminiParts(content: string | AiContentPart[]): Array<Record<string, unknown>> {
  if (typeof content === 'string') return [{ text: content }];
  const parts: Array<Record<string, unknown>> = [];
  for (const part of content) {
    if (part.type === 'text') {
      parts.push({ text: part.text });
    } else {
      if (part.label) {
        parts.push({ text: part.label });
      }
      parts.push({
        inlineData: {
          mimeType: part.mimeType,
          data: part.dataBase64,
        },
      });
    }
  }
  return parts.length ? parts : [{ text: '' }];
}

export function buildGeminiRequest(
  target: AiResolvedTarget,
  request: AiRequest,
  opts: { disableThinkingConfig?: boolean } = {},
): BuiltHttpRequest {
  const host = trimTrailingSlash(target.provider.apiHost);
  const model = encodeURIComponent(target.model.id.replace(/^models\//, ''));
  const useStream = Boolean(request.stream && !request.jsonMode);
  const action = useStream ? 'streamGenerateContent' : 'generateContent';

  const params = new URLSearchParams();
  if (useStream) params.set('alt', 'sse');

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const key = target.provider.apiKey.trim();
  if (key) {
    if (target.provider.geminiKeyInQuery) {
      params.set('key', key);
    } else {
      headers['x-goog-api-key'] = key;
    }
  }

  const qs = params.toString();
  const url = `${host}/v1beta/models/${model}:${action}${qs ? `?${qs}` : ''}`;

  const hasReasoningCap = target.model.capabilities.includes('reasoning');
  const effort = request.reasoningEffort ?? 'default';

  const generationConfig: Record<string, unknown> = {};
  if (typeof request.temperature === 'number') {
    generationConfig.temperature = request.temperature;
  }
  const maxTokens = effectiveMaxOutputTokens(request.maxOutputTokens, hasReasoningCap, effort);
  if (typeof maxTokens === 'number' && maxTokens > 0) {
    generationConfig.maxOutputTokens = maxTokens;
  }
  if (request.jsonMode) {
    generationConfig.responseMimeType = 'application/json';
  }
  if (!opts.disableThinkingConfig && hasReasoningCap && effort !== 'default') {
    if (isGemini25Model(target.model.id)) {
      generationConfig.thinkingConfig = {
        thinkingBudget: GEMINI_25_THINKING_BUDGETS[effort],
      };
    } else {
      // Gemini 3 / 4 / newer reasoning models use thinkingLevel (MINIMAL | LOW | MEDIUM | HIGH | XHIGH)
      generationConfig.thinkingConfig = {
        thinkingLevel: GEMINI_THINKING_LEVELS[effort],
      };
    }
  }

  const body: Record<string, unknown> = {
    contents: request.messages.map(msg => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: toGeminiParts(msg.content),
    })),
  };
  if (request.system.trim()) {
    body.systemInstruction = { parts: [{ text: request.system }] };
  }
  if (Object.keys(generationConfig).length > 0) {
    body.generationConfig = generationConfig;
  }

  return { url, headers, body };
}

export function parseOpenAiResponse(data: any): AiResponse {
  const choice = data?.choices?.[0];
  const rawContent = choice?.message?.content;
  let text = '';
  if (typeof rawContent === 'string') {
    text = rawContent;
  } else if (Array.isArray(rawContent)) {
    text = rawContent
      .map((part: any) => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
      .join('');
  }
  if (!text && !choice) {
    throw new AiClientError(
      'parse_error',
      '无法解析 OpenAI 兼容接口返回的内容',
      '请检查接口路径是否为标准的 /v1/chat/completions 格式。',
    );
  }
  const usage: AiUsage | undefined = data?.usage
    ? {
        inputTokens: typeof data.usage.prompt_tokens === 'number' ? data.usage.prompt_tokens : undefined,
        outputTokens: typeof data.usage.completion_tokens === 'number' ? data.usage.completion_tokens : undefined,
        totalTokens: typeof data.usage.total_tokens === 'number' ? data.usage.total_tokens : undefined,
      }
    : undefined;
  return {
    text,
    usage,
    finishReason: typeof choice?.finish_reason === 'string' ? choice.finish_reason : undefined,
    streamed: false,
  };
}

export function parseGeminiResponse(data: any): AiResponse {
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts;
  let text = '';
  if (Array.isArray(parts)) {
    text = parts
      .filter((p: any) => typeof p?.text === 'string' && !p?.thought)
      .map((p: any) => p.text)
      .join('');
    if (!text) {
      text = parts
        .filter((p: any) => typeof p?.text === 'string')
        .map((p: any) => p.text)
        .join('');
    }
  }
  if (!candidate && data?.promptFeedback?.blockReason) {
    throw new AiClientError(
      'bad_request',
      `请求被安全策略拦截（${data.promptFeedback.blockReason}）`,
      '可尝试调整表述或关闭附带草稿后重试。',
    );
  }
  if (!candidate && !text) {
    throw new AiClientError(
      'parse_error',
      '无法解析 Gemini 接口返回的内容',
      '请检查 API Host 与模型 ID 是否正确。',
    );
  }
  const meta = data?.usageMetadata;
  const usage: AiUsage | undefined = meta
    ? {
        inputTokens: typeof meta.promptTokenCount === 'number' ? meta.promptTokenCount : undefined,
        outputTokens: typeof meta.candidatesTokenCount === 'number' ? meta.candidatesTokenCount : undefined,
        totalTokens: typeof meta.totalTokenCount === 'number' ? meta.totalTokenCount : undefined,
      }
    : undefined;
  return {
    text,
    usage,
    finishReason: typeof candidate?.finishReason === 'string' ? candidate.finishReason : undefined,
    streamed: false,
  };
}

export interface SseChunkParsed {
  delta: string;
  done?: boolean;
  usage?: AiUsage;
  finishReason?: string;
}

export function parseOpenAiSseData(payload: string): SseChunkParsed | null {
  const trimmed = payload.trim();
  if (!trimmed) return null;
  if (trimmed === '[DONE]') return { delta: '', done: true };
  let json: any;
  try {
    json = JSON.parse(trimmed);
  } catch {
    return null;
  }
  const choice = json?.choices?.[0];
  const deltaContent = choice?.delta?.content;
  let delta = '';
  if (typeof deltaContent === 'string') {
    delta = deltaContent;
  } else if (Array.isArray(deltaContent)) {
    delta = deltaContent
      .map((p: any) => (typeof p === 'string' ? p : typeof p?.text === 'string' ? p.text : ''))
      .join('');
  }
  const usage: AiUsage | undefined = json?.usage
    ? {
        inputTokens: typeof json.usage.prompt_tokens === 'number' ? json.usage.prompt_tokens : undefined,
        outputTokens: typeof json.usage.completion_tokens === 'number' ? json.usage.completion_tokens : undefined,
        totalTokens: typeof json.usage.total_tokens === 'number' ? json.usage.total_tokens : undefined,
      }
    : undefined;
  const finishReason = typeof choice?.finish_reason === 'string' ? choice.finish_reason : undefined;
  return { delta, usage, finishReason };
}

export function parseGeminiSseData(payload: string): SseChunkParsed | null {
  const trimmed = payload.trim();
  if (!trimmed || trimmed === '[DONE]') return trimmed === '[DONE]' ? { delta: '', done: true } : null;
  let json: any;
  try {
    json = JSON.parse(trimmed);
  } catch {
    return null;
  }
  const candidate = json?.candidates?.[0];
  const parts = candidate?.content?.parts;
  let delta = '';
  if (Array.isArray(parts)) {
    delta = parts
      .filter((p: any) => typeof p?.text === 'string' && !p?.thought)
      .map((p: any) => p.text)
      .join('');
  }
  const meta = json?.usageMetadata;
  const usage: AiUsage | undefined = meta
    ? {
        inputTokens: typeof meta.promptTokenCount === 'number' ? meta.promptTokenCount : undefined,
        outputTokens: typeof meta.candidatesTokenCount === 'number' ? meta.candidatesTokenCount : undefined,
        totalTokens: typeof meta.totalTokenCount === 'number' ? meta.totalTokenCount : undefined,
      }
    : undefined;
  const finishReason = typeof candidate?.finishReason === 'string' ? candidate.finishReason : undefined;
  return { delta, usage, finishReason };
}

async function readSseResponse(
  response: Response,
  apiType: 'openai-compatible' | 'gemini',
  onDelta?: (delta: string, accumulated: string) => void,
): Promise<AiResponse> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  // Graceful fallback if proxy ignores stream=true and sends plain JSON
  if (contentType.includes('application/json') && !contentType.includes('text/event-stream')) {
    const json = await response.json();
    const parsed = apiType === 'gemini' ? parseGeminiResponse(json) : parseOpenAiResponse(json);
    if (parsed.text && onDelta) onDelta(parsed.text, parsed.text);
    return parsed;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    const textBody = await response.text();
    try {
      const json = JSON.parse(textBody);
      const parsed = apiType === 'gemini' ? parseGeminiResponse(json) : parseOpenAiResponse(json);
      if (parsed.text && onDelta) onDelta(parsed.text, parsed.text);
      return parsed;
    } catch {
      throw new AiClientError('parse_error', '流式响应不可读', '当前环境不支持流式读取，请重试。');
    }
  }

  const decoder = new TextDecoder('utf-8');
  const parseLine = apiType === 'gemini' ? parseGeminiSseData : parseOpenAiSseData;
  let buffer = '';
  let accumulated = '';
  let usage: AiUsage | undefined;
  let finishReason: string | undefined;
  let eventDataLines: string[] = [];

  const flushEvent = () => {
    if (!eventDataLines.length) return;
    const payload = eventDataLines.join('\n');
    eventDataLines = [];
    const parsed = parseLine(payload);
    if (!parsed) return;
    if (parsed.usage) usage = parsed.usage;
    if (parsed.finishReason) finishReason = parsed.finishReason;
    if (parsed.delta) {
      accumulated += parsed.delta;
      onDelta?.(parsed.delta, accumulated);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line === '') {
          flushEvent();
        } else if (line.startsWith('data:')) {
          eventDataLines.push(line.slice(5).trimStart());
        }
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) {
      for (const line of buffer.split(/\r?\n/)) {
        if (line.startsWith('data:')) {
          eventDataLines.push(line.slice(5).trimStart());
        }
      }
    }
    flushEvent();
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* ignore */
    }
  }

  return {
    text: accumulated,
    usage,
    finishReason,
    streamed: true,
  };
}

async function classifyHttpError(response: Response, apiType: 'openai-compatible' | 'gemini'): Promise<AiClientError> {
  let detail = '';
  try {
    const raw = await response.text();
    try {
      const json = JSON.parse(raw);
      detail =
        json?.error?.message ||
        json?.message ||
        (typeof json?.error === 'string' ? json.error : '') ||
        raw.slice(0, 200);
    } catch {
      detail = raw.slice(0, 200);
    }
  } catch {
    detail = '';
  }

  const status = response.status;
  const suffix = detail ? `：${detail}` : '';

  if (status === 401 || status === 403) {
    return new AiClientError(
      'auth',
      `鉴权失败（HTTP ${status}）${suffix}`,
      '请检查 API Key 是否正确、未过期，以及是否具备当前模型的调用权限。',
      status,
    );
  }
  if (status === 404) {
    return new AiClientError(
      'not_found',
      `接口或模型不存在（HTTP 404）${suffix}`,
      apiType === 'gemini'
        ? '请检查 API Host 与模型 ID（如 gemini-2.5-flash）。'
        : '请检查 API Host、接口路径（如 /v1/chat/completions）与模型 ID 是否正确。',
      status,
    );
  }
  if (status === 429) {
    return new AiClientError(
      'rate_limit',
      `触发速率或配额限制（HTTP 429）${suffix}`,
      '请稍等片刻后重试，或检查对应服务商账户额度。',
      status,
    );
  }
  if (status >= 400 && status < 500) {
    return new AiClientError(
      'bad_request',
      `请求参数被拒绝（HTTP ${status}）${suffix}`,
      '请确认所选模型是否支持图片输入或当前参数设置。',
      status,
    );
  }
  return new AiClientError(
    'server',
    `模型服务异常（HTTP ${status}）${suffix}`,
    '远程模型服务暂时不可用，请稍后重试。',
    status,
  );
}

function createCombinedSignal(timeoutMs: number, externalSignal?: AbortSignal) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    wasTimedOut: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

export async function callAi(
  target: AiResolvedTarget,
  request: AiRequest,
  fetchImpl: typeof fetch = fetch,
): Promise<AiResponse> {
  const timeoutMs = request.timeoutMs ?? (request.stream ? 90_000 : 60_000);
  const { signal, wasTimedOut, cleanup } = createCombinedSignal(timeoutMs, request.signal);

  const runOnce = async (flags: {
    disableJsonFormat?: boolean;
    disableReasoning?: boolean;
  }): Promise<AiResponse> => {
    const built =
      target.provider.apiType === 'gemini'
        ? buildGeminiRequest(target, request, { disableThinkingConfig: flags.disableReasoning })
        : buildOpenAiRequest(target, request, {
            disableJsonFormat: flags.disableJsonFormat,
            disableReasoningEffort: flags.disableReasoning,
          });

    let response: Response;
    try {
      response = await fetchImpl(built.url, {
        method: 'POST',
        headers: built.headers,
        body: JSON.stringify(built.body),
        signal,
      });
    } catch (err: any) {
      if (signal.aborted) {
        if (wasTimedOut()) {
          throw new AiClientError('timeout', 'AI 响应超时', '请检查网络状况或稍后重试，长题可重试一次。');
        }
        throw new AiClientError('aborted', '已停止生成', '');
      }
      const geminiTip =
        target.provider.apiType === 'gemini' && !target.provider.geminiKeyInQuery
          ? ' 若使用 Gemini 中转遇到预检拦截，可在 AI 助教配置中开启「通过查询参数传递 Key」。'
          : '';
      throw new AiClientError(
        'cors_or_network',
        `网络请求失败或被浏览器 CORS 拦截（${err?.message || 'Failed to fetch'}）`,
        `纯前端直连要求目标 API 支持浏览器跨域（CORS）且可正常访问；请检查 API Host 与网络代理。${geminiTip}`,
      );
    }

    if (!response.ok) {
      const httpErr = await classifyHttpError(response, target.provider.apiType);
      // Graceful fallback when an OpenAI-compatible proxy rejects `response_format`
      if (
        !flags.disableJsonFormat &&
        target.provider.apiType === 'openai-compatible' &&
        request.jsonMode &&
        httpErr.status === 400 &&
        /response_format|json_object/i.test(httpErr.message)
      ) {
        return runOnce({ ...flags, disableJsonFormat: true });
      }
      // Graceful fallback when a model/proxy rejects `reasoning_effort` or `thinkingConfig`/`thinkingLevel`/`thinkingBudget`
      if (
        !flags.disableReasoning &&
        request.reasoningEffort &&
        request.reasoningEffort !== 'default' &&
        httpErr.status === 400 &&
        /reasoning_effort|thinking_?config|thinking_?level|thinking_?budget|minimal|xhigh/i.test(httpErr.message)
      ) {
        return runOnce({ ...flags, disableReasoning: true });
      }
      throw httpErr;
    }

    const useStream = Boolean(request.stream && !request.jsonMode);
    try {
      if (useStream) {
        return await readSseResponse(response, target.provider.apiType, request.onDelta);
      }
      const json = await response.json();
      return target.provider.apiType === 'gemini' ? parseGeminiResponse(json) : parseOpenAiResponse(json);
    } catch (err: any) {
      if (err instanceof AiClientError) throw err;
      if (signal.aborted) {
        if (wasTimedOut()) {
          throw new AiClientError('timeout', 'AI 响应超时', '请检查网络状况或稍后重试。');
        }
        throw new AiClientError('aborted', '已停止生成', '');
      }
      throw new AiClientError(
        'parse_error',
        `响应内容解析失败（${err?.message || 'Invalid JSON'}）`,
        '接口返回的不是预期格式，请确认 API Host 与路径配置正确。',
      );
    }
  };

  try {
    return await runOnce({});
  } finally {
    cleanup();
  }
}

export async function testAiConnection(
  target: AiResolvedTarget,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; latencyMs: number; sample: string }> {
  const start = Date.now();
  const res = await callAi(
    target,
    {
      system: 'Reply with OK only.',
      messages: [{ role: 'user', content: 'ping' }],
      temperature: 0,
      maxOutputTokens: 16,
      timeoutMs: 20_000,
    },
    fetchImpl,
  );
  return {
    ok: true,
    latencyMs: Math.max(1, Date.now() - start),
    sample: res.text.trim().slice(0, 60),
  };
}

export function inferModelCapabilities(modelId: string): AiModelCapability[] {
  const id = modelId.toLowerCase();
  const caps: AiModelCapability[] = [];
  if (
    /gpt-4o|gpt-4\.1|gpt-4\.5|gpt-5|o4|o3|claude-3|claude-4|gemini-1\.5|gemini-2|gemini-3|gemini-4|vl|vision|qvq|qwen.*vl|glm-4v|internvl|pixtral|llava|minicpm-v|step-1v/i.test(
      id,
    )
  ) {
    caps.push('vision');
  }
  if (/(^|[-_/])(o1|o3|o4|r1|qwq|qvq|reasoner|thinking)|gpt-5|gemini-2\.5|gemini-3|gemini-4|deepseek-r1/i.test(id)) {
    caps.push('reasoning');
  }
  return caps;
}

export async function listAiModels(
  provider: AiProviderConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<AiModelInfo[]> {
  const host = trimTrailingSlash(provider.apiHost);
  if (!host) {
    throw new AiClientError('bad_request', '请先填写 API Host', '例如 https://api.openai.com');
  }
  const { signal, wasTimedOut, cleanup } = createCombinedSignal(15_000);
  try {
    const headers: Record<string, string> = {};
    let url = '';
    if (provider.apiType === 'gemini') {
      const params = new URLSearchParams();
      if (provider.apiKey.trim()) {
        if (provider.geminiKeyInQuery) params.set('key', provider.apiKey.trim());
        else headers['x-goog-api-key'] = provider.apiKey.trim();
      }
      const qs = params.toString();
      url = `${host}/v1beta/models${qs ? `?${qs}` : ''}`;
    } else {
      if (provider.apiKey.trim()) {
        headers.Authorization = `Bearer ${provider.apiKey.trim()}`;
      }
      url = `${host}/v1/models`;
    }

    let response: Response;
    try {
      response = await fetchImpl(url, { method: 'GET', headers, signal });
    } catch (err: any) {
      if (signal.aborted && wasTimedOut()) {
        throw new AiClientError('timeout', '拉取模型列表超时', '请稍后重试或手动添加模型 ID。');
      }
      throw new AiClientError(
        'cors_or_network',
        `拉取模型列表失败（${err?.message || 'Failed to fetch'}）`,
        '目标服务可能未开启模型列表接口或禁止浏览器跨域访问，可手动添加模型 ID。',
      );
    }

    if (!response.ok) {
      throw await classifyHttpError(response, provider.apiType);
    }

    const json = await response.json();
    const ids: string[] = [];
    if (provider.apiType === 'gemini') {
      for (const item of json?.models ?? []) {
        const methods: string[] = Array.isArray(item?.supportedGenerationMethods) ? item.supportedGenerationMethods : [];
        if (methods.length && !methods.includes('generateContent')) continue;
        const rawName = typeof item?.name === 'string' ? item.name.replace(/^models\//, '').trim() : '';
        if (rawName) ids.push(rawName);
      }
    } else {
      for (const item of json?.data ?? []) {
        const id = typeof item?.id === 'string' ? item.id.trim() : '';
        if (id) ids.push(id);
      }
    }

    const unique = Array.from(new Set(ids)).sort((a, b) => a.localeCompare(b));
    return unique.map(id => ({ id, capabilities: inferModelCapabilities(id) }));
  } finally {
    cleanup();
  }
}
