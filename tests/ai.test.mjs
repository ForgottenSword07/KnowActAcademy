import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(rootDir, 'src');

// Lightweight resolver hook so Node's native TS stripping resolves `@/*` and extensionless `.ts` files under `src/`.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const target = path.join(srcDir, specifier.slice(2));
      for (const candidate of [target, `${target}.ts`, `${target}.tsx`, `${target}.mjs`]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const base = path.resolve(parentDir, specifier);
      if (!path.extname(base)) {
        for (const ext of ['.ts', '.tsx', '.mjs', '.js']) {
          if (fs.existsSync(base + ext)) {
            return { url: pathToFileURL(base + ext).href, shortCircuit: true };
          }
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

// Minimal mock browser storage helpers
function createMemoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key(i) {
      return Array.from(map.keys())[i] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(String(k), String(v));
    },
    removeItem(k) {
      map.delete(String(k));
    },
    clear() {
      map.clear();
    },
    _dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

globalThis.localStorage = createMemoryStorage();
globalThis.sessionStorage = createMemoryStorage();

const aiConfig = await import('../src/infra/ai-config.ts');
const aiClient = await import('../src/infra/ai-client.ts');
const aiMedia = await import('../src/infra/ai-media.ts');
const aiPrompts = await import('../src/domain/ai-prompts.ts');
const aiCodec = await import('../src/domain/ai-question-codec.ts');

function resetStores() {
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  aiConfig.clearAiSettings();
}

function makeConfiguredSettings({
  apiType = 'openai-compatible',
  vision = true,
  withOcr = false,
  enabled = true,
  storageMode = 'local',
} = {}) {
  const base = aiConfig.defaultAiSettings();
  base.enabled = enabled;
  base.storageMode = storageMode;
  const providerId = apiType === 'gemini' ? 'gemini' : 'openai';
  const provider = base.providers.find(p => p.id === providerId);
  provider.apiKey = 'sk-test-secret-1234567890';
  provider.models = [
    { id: apiType === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini', capabilities: vision ? ['vision'] : [] },
  ];
  base.defaultModel = { providerId, modelId: provider.models[0].id };

  if (withOcr) {
    const ocrProv = aiConfig.createCustomProvider({
      id: 'ocr-provider',
      name: 'OCR Vision',
      apiType: 'openai-compatible',
      apiHost: 'https://ocr.example.com',
      apiKey: 'sk-ocr-9999',
      models: [{ id: 'qwen-vl-max', capabilities: ['vision'] }],
    });
    base.providers.push(ocrProv);
    base.ocrModel = { providerId: 'ocr-provider', modelId: 'qwen-vl-max' };
  }

  return base;
}

// ---------------------------------------------------------------------------
// 1. ai-config tests
// ---------------------------------------------------------------------------

test('ai-config: storage isolation between localStorage and sessionStorage, and full clear', () => {
  resetStores();
  const key = aiConfig.getAiStorageKey();
  assert.ok(key.startsWith('zhixing-ai:'));

  // Default state is unconfigured / not ready
  assert.equal(aiConfig.isAiReady(true), false);

  // Save in local mode -> only localStorage populated
  const localCfg = makeConfiguredSettings({ storageMode: 'local' });
  aiConfig.saveAiSettings(localCfg);
  assert.ok(globalThis.localStorage.getItem(key));
  assert.equal(globalThis.sessionStorage.getItem(key), null);
  assert.equal(aiConfig.isAiReady(true), true);
  assert.equal(aiConfig.isAiReady(false), false, 'offline must disable AI readiness');

  // Switch to session mode -> moved to sessionStorage and purged from localStorage
  aiConfig.saveAiSettings({ ...localCfg, storageMode: 'session' });
  assert.equal(globalThis.localStorage.getItem(key), null);
  assert.ok(globalThis.sessionStorage.getItem(key));
  assert.equal(aiConfig.reloadAiSettings().storageMode, 'session');

  // Clear wipes both storages and disables readiness
  aiConfig.clearAiSettings();
  assert.equal(globalThis.localStorage.getItem(key), null);
  assert.equal(globalThis.sessionStorage.getItem(key), null);
  assert.equal(aiConfig.isAiReady(true), false);

  // Dashboard setup prompt permanent dismissal flag is stored independently
  assert.equal(aiConfig.isAiSetupPromptDismissed(), false);
  aiConfig.setAiSetupPromptDismissed(true);
  assert.equal(aiConfig.isAiSetupPromptDismissed(), true);
  aiConfig.setAiSetupPromptDismissed(false);
  assert.equal(aiConfig.isAiSetupPromptDismissed(), false);
});

test('ai-config: key masking and built-in/custom keyless rules', () => {
  assert.equal(aiConfig.maskApiKey(''), '');
  assert.equal(aiConfig.maskApiKey('123456'), '••••••••');
  assert.equal(aiConfig.maskApiKey('sk-1234567890abcd'), 'sk-1••••abcd');

  // Built-in provider with empty key is NOT usable
  const settings = aiConfig.defaultAiSettings();
  settings.enabled = true;
  settings.defaultModel = { providerId: 'openai', modelId: 'gpt-4o-mini' };
  assert.equal(aiConfig.isAiConfigured(settings), false);

  // Custom localhost provider (e.g. Ollama) is usable without key
  const localOllama = aiConfig.createCustomProvider({
    id: 'ollama',
    name: 'Ollama',
    apiType: 'openai-compatible',
    apiHost: 'http://127.0.0.1:11434',
    apiKey: '',
    models: [{ id: 'qwen2.5:7b', capabilities: [] }],
  });
  settings.providers.push(localOllama);
  settings.defaultModel = { providerId: 'ollama', modelId: 'qwen2.5:7b' };
  assert.equal(aiConfig.isAiConfigured(settings), true);
});

// ---------------------------------------------------------------------------
// 2. ai-client tests (OpenAI-compatible + Gemini + SSE streaming + errors)
// ---------------------------------------------------------------------------

test('ai-client: builds OpenAI-compatible & Gemini requests accurately', () => {
  const openAiSettings = makeConfiguredSettings({ apiType: 'openai-compatible' });
  const openAiTarget = aiConfig.resolveModelTarget(openAiSettings, 'default');

  const oaReq = aiClient.buildOpenAiRequest(openAiTarget, {
    system: 'SYS',
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'solve' },
          { type: 'image', mimeType: 'image/png', dataBase64: 'AAAA', label: '[图1: 题干图片]' },
        ],
      },
    ],
    temperature: 0.1,
    maxOutputTokens: 900,
    jsonMode: true,
    stream: true, // jsonMode disables streaming
  });

  assert.equal(oaReq.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(oaReq.headers.Authorization, 'Bearer sk-test-secret-1234567890');
  assert.deepEqual(oaReq.body.response_format, { type: 'json_object' });
  assert.equal(oaReq.body.stream, undefined);
  assert.equal(oaReq.body.messages[0].role, 'system');
  assert.equal(oaReq.body.messages[1].content[2].image_url.url, 'data:image/png;base64,AAAA');

  // Gemini header vs query key + stream URL
  const gemSettings = makeConfiguredSettings({ apiType: 'gemini' });
  const gemTarget = aiConfig.resolveModelTarget(gemSettings, 'default');
  const gemReq = aiClient.buildGeminiRequest(gemTarget, {
    system: 'SYS',
    messages: [{ role: 'user', content: 'hello' }],
    temperature: 0.3,
    maxOutputTokens: 400,
    stream: true,
  });
  assert.equal(
    gemReq.url,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse',
  );
  assert.equal(gemReq.headers['x-goog-api-key'], 'sk-test-secret-1234567890');
  assert.equal(gemReq.body.systemInstruction.parts[0].text, 'SYS');

  // Gemini key in query fallback
  gemTarget.provider.geminiKeyInQuery = true;
  const gemQueryReq = aiClient.buildGeminiRequest(gemTarget, {
    system: 'SYS',
    messages: [{ role: 'user', content: 'hello' }],
    jsonMode: true,
  });
  assert.equal(gemQueryReq.headers['x-goog-api-key'], undefined);
  assert.ok(gemQueryReq.url.includes('?key=sk-test-secret-1234567890'));
  assert.equal(gemQueryReq.body.generationConfig.responseMimeType, 'application/json');
});

test('ai-client: SSE streaming works for OpenAI and Gemini, and falls back on non-SSE JSON', async () => {
  const encoder = new TextEncoder();
  const makeSseResponse = (chunks, contentType = 'text/event-stream') =>
    new Response(
      new ReadableStream({
        start(controller) {
          for (const c of chunks) controller.enqueue(encoder.encode(c));
          controller.close();
        },
      }),
      { status: 200, headers: { 'Content-Type': contentType } },
    );

  // OpenAI SSE
  const oaTarget = aiConfig.resolveModelTarget(makeConfiguredSettings({ apiType: 'openai-compatible' }), 'default');
  const oaDeltas = [];
  const oaRes = await aiClient.callAi(
    oaTarget,
    {
      system: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      stream: true,
      onDelta: d => oaDeltas.push(d),
    },
    async () =>
      makeSseResponse([
        'data: {"choices":[{"delta":{"content":"你好"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"，同学"},"finish_reason":"stop"}]}\n\n',
        'data: [DONE]\n\n',
      ]),
  );
  assert.equal(oaRes.text, '你好，同学');
  assert.deepEqual(oaDeltas, ['你好', '，同学']);
  assert.equal(oaRes.streamed, true);

  // Gemini SSE
  const gemTarget = aiConfig.resolveModelTarget(makeConfiguredSettings({ apiType: 'gemini' }), 'default');
  const gemDeltas = [];
  const gemRes = await aiClient.callAi(
    gemTarget,
    {
      system: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      stream: true,
      onDelta: d => gemDeltas.push(d),
    },
    async () =>
      makeSseResponse([
        'data: {"candidates":[{"content":{"parts":[{"text":"第一步："}]}}]}\r\n\r\n',
        'data: {"candidates":[{"content":{"parts":[{"text":"求导"}]},"finishReason":"STOP"}]}\r\n\r\n',
      ]),
  );
  assert.equal(gemRes.text, '第一步：求导');
  assert.deepEqual(gemDeltas, ['第一步：', '求导']);

  // Graceful fallback when server ignores stream=true and returns application/json
  const fallbackDeltas = [];
  const fbRes = await aiClient.callAi(
    oaTarget,
    {
      system: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      stream: true,
      onDelta: d => fallbackDeltas.push(d),
    },
    async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: '整段返回' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  assert.equal(fbRes.text, '整段返回');
  assert.deepEqual(fallbackDeltas, ['整段返回']);
});

test('ai-client: OpenAI jsonMode retries without response_format on 400 rejection, and classifies errors', async () => {
  const oaTarget = aiConfig.resolveModelTarget(makeConfiguredSettings({ apiType: 'openai-compatible' }), 'default');
  let callCount = 0;
  const res = await aiClient.callAi(
    oaTarget,
    {
      system: 'sys',
      messages: [{ role: 'user', content: 'grade' }],
      jsonMode: true,
    },
    async (_url, init) => {
      callCount += 1;
      const body = JSON.parse(init.body);
      if (callCount === 1) {
        assert.deepEqual(body.response_format, { type: 'json_object' });
        return new Response(JSON.stringify({ error: { message: 'response_format json_object is not supported' } }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      assert.equal(body.response_format, undefined);
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"verdict":"correct","score":100}' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  );
  assert.equal(callCount, 2);
  assert.ok(res.text.includes('"correct"'));

  // Auth error classification
  await assert.rejects(
    () =>
      aiClient.callAi(
        oaTarget,
        { system: 's', messages: [{ role: 'user', content: 'u' }] },
        async () => new Response('{"error":{"message":"invalid api key"}}', { status: 401 }),
      ),
    err => err instanceof aiClient.AiClientError && err.code === 'auth' && err.status === 401,
  );

  // CORS / network error classification
  await assert.rejects(
    () =>
      aiClient.callAi(
        oaTarget,
        { system: 's', messages: [{ role: 'user', content: 'u' }] },
        async () => {
          throw new TypeError('Failed to fetch');
        },
      ),
    err => err instanceof aiClient.AiClientError && err.code === 'cors_or_network',
  );
});

// ---------------------------------------------------------------------------
// 3. ai-media tests (detection, 4-tier routing, hard gatekeeper, priority cap)
// ---------------------------------------------------------------------------

test('ai-media: extracts image refs, respects hint analysis boundary, and enforces 4-tier routing', () => {
  const htmlQuestion = {
    type: 'single',
    stem: '<p>求极限 <img data-src="/api/question-figure/0123456789abcdef/0123456789abcdef01234567"></p>',
    options: [
      { id: 'A', text: '<img src="./question-figures/a.png">' },
      { id: 'B', text: '1' },
    ],
    analysis: '<p>见图</p><img src="./course-pack-assets/chem/fig1.webp">',
  };

  // In hint mode, analysis images are NEVER included
  const hintMedia = aiMedia.inspectQuestionMedia(htmlQuestion, { mode: 'hint' });
  assert.equal(hintMedia.stemImageRefs.length, 1);
  assert.equal(hintMedia.optionImageRefs.length, 1);
  assert.equal(hintMedia.analysisImageRefs.length, 0);
  assert.equal(hintMedia.includeAnalysisImages, false);
  assert.equal(hintMedia.needsVisualCapability, true);

  // In explain mode, sparse analysis text (<15 chars) auto-includes analysis images
  const explainMedia = aiMedia.inspectQuestionMedia(htmlQuestion, { mode: 'explain' });
  assert.equal(explainMedia.includeAnalysisImages, true);
  assert.equal(explainMedia.selectedRefsCount, 3);

  // 4-tier routing
  const textOnlySettings = makeConfiguredSettings({ vision: false, withOcr: false });
  assert.equal(aiMedia.planAiMediaRoute(textOnlySettings, false).kind, 'text-only');

  // Hard gatekeeper: image/handwriting + no vision + no OCR => BLOCKED
  const blocked = aiMedia.planAiMediaRoute(textOnlySettings, true);
  assert.equal(blocked.kind, 'blocked');
  assert.equal(blocked.reason, 'missing_vision_or_ocr');

  // Two-stage OCR route
  const ocrSettings = makeConfiguredSettings({ vision: false, withOcr: true });
  const twoStage = aiMedia.planAiMediaRoute(ocrSettings, true);
  assert.equal(twoStage.kind, 'two-stage-ocr');
  assert.equal(twoStage.ocrTarget.model.id, 'qwen-vl-max');

  // Direct multimodal route
  const visionSettings = makeConfiguredSettings({ vision: true, withOcr: false });
  assert.equal(aiMedia.planAiMediaRoute(visionSettings, true).kind, 'multimodal-direct');
});

test('ai-media: image budget prioritizes handwriting -> stem -> option -> analysis (max 6)', () => {
  const { selected, droppedCount } = aiMedia.selectImagesWithinBudget(
    {
      handwriting: [{ source: 'handwriting', label: 'hw' }],
      stem: [
        { source: 'stem', label: 's1' },
        { source: 'stem', label: 's2' },
      ],
      option: [
        { source: 'option', label: 'o1' },
        { source: 'option', label: 'o2' },
        { source: 'option', label: 'o3' },
      ],
      analysis: [
        { source: 'analysis', label: 'a1' },
        { source: 'analysis', label: 'a2' },
      ],
    },
    6,
  );
  assert.equal(selected.length, 6);
  assert.equal(droppedCount, 2);
  assert.deepEqual(
    selected.map(i => i.label),
    ['hw', 's1', 's2', 'o1', 'o2', 'o3'],
  );

  const d1 = aiMedia.computeImageSetDigest([{ label: 'a', dataBase64: '123456' }]);
  const d2 = aiMedia.computeImageSetDigest([{ label: 'a', dataBase64: '123457' }]);
  assert.notEqual(d1, d2);
});

// ---------------------------------------------------------------------------
// 4. ai-prompts tests (hint zero-leakage, dynamic patches, grade JSON, sliding window)
// ---------------------------------------------------------------------------

test('ai-prompts: hint mode strictly prevents answer/analysis/origin/mistakes leakage', () => {
  const q = {
    id: 'chem-1',
    type: 'single',
    stem: '下列分子中属于极性分子的是？',
    options: [
      { id: 'A', text: 'CO2' },
      { id: 'B', text: 'H2O' },
    ],
    answer: 'B',
    acceptedAnswers: ['H2O_SECRET_ACCEPTED'],
    analysis: 'SECRET_ANALYSIS_EXPLANATION_WATER_IS_BENT',
    answerOrigin: 'ai',
    analysisMissing: false,
  };

  const sys = aiPrompts.buildSystemPrompt('hint', { question: q, hintLevel: 'L1' });
  const usr = aiPrompts.buildInitialUserContext('hint', {
    question: q,
    subjectName: '普通化学',
    chapterName: '分子结构',
    userAnswer: 'A',
    wrongCount: 3,
    uncertain: true,
    hintLevel: 'L1',
  });

  assert.ok(sys.includes('禁止剧透'));
  assert.ok(!sys.includes('参考答案与解析由 AI 生成'), 'hint should not inject answerOrigin patch');
  assert.ok(!usr.includes('H2O_SECRET_ACCEPTED'));
  assert.ok(!usr.includes('SECRET_ANALYSIS_EXPLANATION_WATER_IS_BENT'));
  assert.ok(!usr.includes('【参考答案】'));
  assert.ok(!usr.includes('【参考解析】'));
  assert.ok(!usr.includes('累计错题次数'));
  assert.ok(!usr.includes('拿不准'));
});

test('ai-prompts: dynamic patches for answerOrigin=ai, analysisMissing, grade sub-modes, and deepen uncertain', () => {
  const chemQ = {
    type: 'solution',
    stem: '计算平衡常数 K',
    answer: 'K = 2.5',
    analysis: '',
    answerOrigin: 'ai',
    analysisMissing: true,
  };

  const gradeSys = aiPrompts.buildSystemPrompt('grade', { question: chemQ });
  assert.ok(gradeSys.includes('参考答案可能存在争议'));
  assert.ok(gradeSys.includes('暂缺参考解析'));
  assert.ok(gradeSys.includes('解答题批改'));

  const fillSys = aiPrompts.buildSystemPrompt('grade', { question: { ...chemQ, type: 'fill' } });
  assert.ok(fillSys.includes('填空题等价复判'));

  const deepenUsr = aiPrompts.buildInitialUserContext('deepen', {
    question: chemQ,
    uncertain: true,
    wrongCount: 2,
    solutionDraft: '先写平衡式...',
  });
  assert.ok(deepenUsr.includes('拿不准'));
  assert.ok(deepenUsr.includes('此前曾错 2 次'));
  assert.ok(deepenUsr.includes('【参考答案】'));
});

test('ai-prompts: parseGradeResult tolerates code fences, wrapped prose, and invalid JSON', () => {
  const fenced = '```json\n{"verdict":"partial","score":72.6,"summary":"思路对，符号反了","errors":[{"step":"第2步","reason":"少负号","fix":"改为 -x"}],"suggestion":"注意链式法则符号","referenceDisputed":true}\n```';
  const r1 = aiPrompts.parseGradeResult(fenced);
  assert.equal(r1.verdict, 'partial');
  assert.equal(r1.score, 73);
  assert.equal(r1.errors.length, 1);
  assert.equal(r1.referenceDisputed, true);
  assert.equal(r1.parseFailed, undefined);

  const wrapped = '评判结果如下：\n{"verdict":"correct","score":120,"summary":"完全正确","errors":[],"suggestion":"继续保持"}\n以上。';
  const r2 = aiPrompts.parseGradeResult(wrapped);
  assert.equal(r2.verdict, 'correct');
  assert.equal(r2.score, 100);

  const broken = '抱歉，我觉得你的思路大体是对的，但没有输出 JSON。';
  const r3 = aiPrompts.parseGradeResult(broken);
  assert.equal(r3.parseFailed, true);
  assert.equal(r3.rawFallback, broken);
});

test('ai-prompts: prepareFollowupMessages keeps anchor, trims old turns, and strips old images', () => {
  const msgs = [
    {
      role: 'user',
      content: [
        { type: 'text', text: 'ANCHOR_QUESTION' },
        { type: 'image', mimeType: 'image/png', dataBase64: 'OLD_IMG' },
      ],
    },
    { role: 'assistant', content: 'INIT_REPLY' },
  ];
  for (let i = 1; i <= 10; i++) {
    msgs.push({ role: 'user', content: `Q${i}` });
    msgs.push({ role: 'assistant', content: `A${i}` });
  }
  msgs.push({
    role: 'user',
    content: [
      { type: 'text', text: 'LATEST_Q' },
      { type: 'image', mimeType: 'image/png', dataBase64: 'NEW_DRAFT_IMG' },
    ],
  });

  const withoutLastImg = aiPrompts.prepareFollowupMessages(msgs, { maxTurns: 6, keepLastUserImages: false });
  assert.equal(withoutLastImg[0].content, 'ANCHOR_QUESTION');
  assert.equal(typeof withoutLastImg[withoutLastImg.length - 1].content, 'string');
  assert.ok(withoutLastImg.length <= 16);
  assert.ok(!withoutLastImg.some(m => typeof m.content === 'string' && m.content === 'Q1'));

  const withLastImg = aiPrompts.prepareFollowupMessages(msgs, { maxTurns: 6, keepLastUserImages: true });
  assert.equal(typeof withLastImg[0].content, 'string', 'anchor old image must be stripped');
  assert.ok(Array.isArray(withLastImg[withLastImg.length - 1].content), 'latest user image preserved when requested');

  assert.deepEqual(aiPrompts.getQuickFollowupChips('hint'), ['再提示一步', '为什么用这个定理']);
  assert.ok(aiPrompts.getQuickFollowupChips('deepen').includes('有没有更快的方法'));
  assert.ok(aiPrompts.getQuickFollowupChips('grade', 'correct').includes('检查我的草稿是否严谨'));
  assert.ok(aiPrompts.getQuickFollowupChips('grade', 'wrong').includes('这一步没看懂'));
});

// ---------------------------------------------------------------------------
// 5. Reasoning / thinking effort tests (minimal, low, medium, high, xhigh, off, fallback)
// ---------------------------------------------------------------------------

test('ai-config & ai-client: reasoningEffort maps to OpenAI reasoning_effort, Gemini 2.5 thinkingBudget, and Gemini 3+ thinkingLevel (incl. minimal & xhigh)', async () => {
  resetStores();
  const cfg = makeConfiguredSettings({ apiType: 'gemini', vision: true });
  cfg.reasoningEffort = 'xhigh';
  aiConfig.saveAiSettings(cfg);
  assert.equal(aiConfig.reloadAiSettings().reasoningEffort, 'xhigh');

  // Gemini 2.5 -> thinkingBudget
  const gem25Target = {
    slot: 'default',
    provider: cfg.providers.find(p => p.id === 'gemini'),
    model: { id: 'gemini-2.5-pro', capabilities: ['vision', 'reasoning'] },
  };
  const g25Min = aiClient.buildGeminiRequest(gem25Target, {
    system: 'sys',
    messages: [{ role: 'user', content: 'q' }],
    maxOutputTokens: 900,
    reasoningEffort: 'minimal',
  });
  assert.deepEqual(g25Min.body.generationConfig.thinkingConfig, { thinkingBudget: 512 });

  const g25Xhigh = aiClient.buildGeminiRequest(gem25Target, {
    system: 'sys',
    messages: [{ role: 'user', content: 'q' }],
    maxOutputTokens: 900,
    reasoningEffort: 'xhigh',
  });
  assert.deepEqual(g25Xhigh.body.generationConfig.thinkingConfig, { thinkingBudget: 24576 });
  assert.ok(g25Xhigh.body.generationConfig.maxOutputTokens > 900, 'thought headroom expands maxOutputTokens');

  // Gemini 3+ -> thinkingLevel (MINIMAL / XHIGH)
  const gem3Target = {
    slot: 'default',
    provider: cfg.providers.find(p => p.id === 'gemini'),
    model: { id: 'gemini-3-flash-preview', capabilities: ['vision', 'reasoning'] },
  };
  const g3Min = aiClient.buildGeminiRequest(gem3Target, {
    system: 'sys',
    messages: [{ role: 'user', content: 'q' }],
    reasoningEffort: 'minimal',
  });
  assert.deepEqual(g3Min.body.generationConfig.thinkingConfig, { thinkingLevel: 'MINIMAL' });

  const g3Xhigh = aiClient.buildGeminiRequest(gem3Target, {
    system: 'sys',
    messages: [{ role: 'user', content: 'q' }],
    reasoningEffort: 'xhigh',
  });
  assert.deepEqual(g3Xhigh.body.generationConfig.thinkingConfig, { thinkingLevel: 'XHIGH' });

  // OpenAI reasoning model -> reasoning_effort & omits conflicting temperature
  const oaCfg = makeConfiguredSettings({ apiType: 'openai-compatible', vision: true });
  const oaReasonTarget = {
    slot: 'default',
    provider: oaCfg.providers.find(p => p.id === 'openai'),
    model: { id: 'gpt-5', capabilities: ['vision', 'reasoning'] },
  };
  const oaReq = aiClient.buildOpenAiRequest(oaReasonTarget, {
    system: 'sys',
    messages: [{ role: 'user', content: 'q' }],
    temperature: 0.3,
    maxOutputTokens: 800,
    reasoningEffort: 'xhigh',
  });
  assert.equal(oaReq.body.reasoning_effort, 'xhigh');
  assert.equal(oaReq.body.temperature, undefined);
  assert.ok(oaReq.body.max_completion_tokens > 800);

  // OpenAI 'off' -> 'none'
  const oaOff = aiClient.buildOpenAiRequest(oaReasonTarget, {
    system: 'sys',
    messages: [{ role: 'user', content: 'q' }],
    reasoningEffort: 'off',
  });
  assert.equal(oaOff.body.reasoning_effort, 'none');

  // Non-reasoning model does NOT send reasoning_effort
  const oaPlainTarget = {
    slot: 'default',
    provider: oaCfg.providers.find(p => p.id === 'openai'),
    model: { id: 'gpt-4o-mini', capabilities: ['vision'] },
  };
  const oaPlain = aiClient.buildOpenAiRequest(oaPlainTarget, {
    system: 'sys',
    messages: [{ role: 'user', content: 'q' }],
    reasoningEffort: 'xhigh',
  });
  assert.equal(oaPlain.body.reasoning_effort, undefined);

  // 400 fallback when Gemini rejects unsupported thinkingLevel (e.g. XHIGH on a variant that only supports HIGH)
  let attempts = 0;
  const fallbackRes = await aiClient.callAi(
    gem3Target,
    {
      system: 'sys',
      messages: [{ role: 'user', content: 'q' }],
      reasoningEffort: 'xhigh',
    },
    async (_url, init) => {
      attempts += 1;
      const body = JSON.parse(init.body);
      if (attempts === 1) {
        assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: 'XHIGH' });
        return new Response(
          JSON.stringify({ error: { message: 'INVALID_ARGUMENT: thinkingLevel XHIGH is not supported' } }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      assert.equal(body.generationConfig?.thinkingConfig, undefined);
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok after fallback' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    },
  );
  assert.equal(attempts, 2);
  assert.equal(fallbackRes.text, 'ok after fallback');
});

// ---------------------------------------------------------------------------
// 6. Cross-subject prompt compatibility, question generation & single-question codec
// ---------------------------------------------------------------------------

test('ai-prompts: base/ocr/grade/deepen/generate prompts are cross-subject compatible', () => {
  assert.ok(aiPrompts.BASE_SYSTEM_PROMPT.includes('任意大学课程'));
  assert.ok(aiPrompts.BASE_SYSTEM_PROMPT.includes('外语类'));
  assert.ok(aiPrompts.OCR_SYSTEM_PROMPT.includes('代码块'));
  assert.ok(aiPrompts.GENERATE_SYSTEM_PROMPT.includes('任意大学课程'));
  assert.ok(aiPrompts.GENERATE_SYSTEM_PROMPT.includes('外语类'));
  assert.ok(
    aiPrompts.GENERATE_SYSTEM_PROMPT.indexOf('"derivation"') < aiPrompts.GENERATE_SYSTEM_PROMPT.indexOf('"answer"'),
    'derivation must appear before answer in generation schema',
  );

  const topicSys = aiPrompts.buildGenerateSystemPrompt('topic');
  assert.ok(topicSys.includes('按指定章节'));
  assert.ok(!topicSys.includes('原题举一反三'));

  const varSys = aiPrompts.buildGenerateSystemPrompt('variation');
  assert.ok(varSys.includes('原题举一反三'));
  assert.ok(varSys.includes('variationNote'));

  const usrPrompt = aiPrompts.buildGenerateUserPrompt({
    source: 'topic',
    subjectName: '大学物理',
    chapterName: '静电场',
    questionType: 'single',
    difficulty: 'challenge',
    count: 99, // clamped to 5
    knowledgeCardText: '高斯定理要点',
    articleTitle: '电场专题',
    articleText: '电通量定义',
    mistakeSamples: ['求带电球壳电场'],
    customNote: '避免繁琐数值',
  });
  assert.ok(usrPrompt.includes('数量：5 题'));
  assert.ok(usrPrompt.includes('大学物理'));
  assert.ok(usrPrompt.includes('高斯定理要点'));
  assert.ok(usrPrompt.includes('电场专题'));
  assert.ok(usrPrompt.includes('求带电球壳电场'));
  assert.ok(usrPrompt.includes('避免繁琐数值'));

  const varPrompt = aiPrompts.buildGenerateUserPrompt({
    source: 'variation',
    subjectName: '高等数学',
    questionType: 'fill',
    difficulty: 'standard',
    count: 1,
    referenceQuestion: {
      type: 'fill',
      stem: '<p>求极限</p>',
      answer: '1',
      ocrText: '[图1] lim x->0 sin(x)/x',
    },
  });
  assert.ok(varPrompt.includes('原题图片 OCR 转写'));
  assert.ok(varPrompt.includes('lim x->0 sin(x)/x'));
});

test('ai-prompts: parseGeneratedQuestions validates all 4 types, strips HTML, and skips bad items', () => {
  const payload = '```json\n' + JSON.stringify({
    questions: [
      {
        type: 'single',
        difficulty: 'basic',
        knowledgePoints: ['极限'],
        stem: '求 <script>alert(1)</script>$\\lim_{x\\to 0}\\frac{\\sin x}{x}$',
        derivation: '重要极限等于 1',
        answer: 'b',
        options: [
          { id: 'A', text: '0' },
          { id: 'B', text: '1' },
          { id: 'C', text: '2' },
          { id: 'D', text: '不存在' },
        ],
        analysis: '由第一重要极限得 1。',
      },
      {
        type: 'multiple',
        difficulty: 'standard',
        stem: '下列哪些叙述正确？',
        answer: ['C', 'A', 'A'],
        options: [
          { id: 'A', text: '甲' },
          { id: 'B', text: '乙' },
          { id: 'C', text: '丙' },
        ],
        analysis: 'A 与 C 正确。',
      },
      {
        type: 'fill',
        difficulty: 'standard',
        stem: '填写 $2+3=$',
        answer: '5',
        acceptedAnswers: ['5.0', '5'],
        analysis: '相加得 5。',
      },
      {
        type: 'solution',
        difficulty: 'challenge',
        stem: '简述高斯定理。',
        answer: '闭合曲面电通量等于包围电荷除以 $\\varepsilon_0$',
        analysis: '按积分形式说明即可。',
      },
      {
        type: 'single',
        stem: '坏题：答案不在选项中',
        answer: 'Z',
        options: [
          { id: 'A', text: '1' },
          { id: 'B', text: '2' },
        ],
        analysis: '无',
      },
    ],
  }) + '\n```';

  const { questions, warnings } = aiPrompts.parseGeneratedQuestions(payload, {
    subjectName: '高等数学',
    chapterName: '极限',
  });
  assert.equal(questions.length, 4);
  assert.equal(warnings.length, 1);
  assert.ok(!questions[0].stem.includes('<script>'));
  assert.equal(questions[0].answer, 'B');
  assert.deepEqual(questions[1].answer, ['A', 'C']);
  assert.deepEqual(questions[2].acceptedAnswers, ['5.0']);
  assert.equal(questions[3].type, 'solution');
  assert.equal(questions[0].origin, 'ai-generated');
});

test('ai-question-codec: single-question round-trip, omits derivation, strips HTML, and rejects multi/bank imports', () => {
  const sample = {
    id: 'ai-gen-1',
    type: 'single',
    difficulty: 'standard',
    knowledgePoints: ['牛顿第二定律'],
    stem: '物体质量为 $2\\text{kg}$，受合力 $6\\text{N}$，加速度为？',
    derivation: 'INTERNAL_SCRATCH_DERIVATION',
    answer: 'B',
    options: [
      { id: 'A', text: '$2\\text{ m/s}^2$' },
      { id: 'B', text: '$3\\text{ m/s}^2$' },
      { id: 'C', text: '$4\\text{ m/s}^2$' },
      { id: 'D', text: '$6\\text{ m/s}^2$' },
    ],
    analysis: '由 $a=F/m=3\\text{ m/s}^2$。',
    subjectName: '大学物理',
    chapterName: '牛顿力学',
    origin: 'ai-generated',
    createdAt: 1700000000000,
  };

  const env = aiCodec.serializeSingleAiQuestion(sample);
  assert.equal(env.format, 'zhixing.ai-question.v1');
  assert.equal(env.question.derivation, undefined, 'export omits internal derivation scratch');

  const imported = aiCodec.parseSingleAiQuestionImport(JSON.stringify(env));
  assert.equal(imported.origin, 'temp-import');
  assert.equal(imported.subjectName, '大学物理');
  assert.equal(imported.answer, 'B');
  assert.equal(imported.options?.length, 4);

  // Reject array
  assert.throws(() => aiCodec.parseSingleAiQuestionImport(JSON.stringify([env.question])), /仅支持导入单道/);
  // Reject multi-question object
  assert.throws(
    () => aiCodec.parseSingleAiQuestionImport(JSON.stringify({ questions: [env.question, env.question] })),
    /仅支持导入单道/,
  );
  // Reject full bank format
  assert.throws(
    () => aiCodec.parseSingleAiQuestionImport(JSON.stringify({ format: 'local-neumathe.bank.v1', questions: [] })),
    /仅支持导入单道/,
  );
  // Reject oversized input
  assert.throws(
    () => aiCodec.parseSingleAiQuestionImport('{"a":"' + 'x'.repeat(aiCodec.MAX_SINGLE_AI_QUESTION_BYTES) + '"}'),
    /过大/,
  );
});
