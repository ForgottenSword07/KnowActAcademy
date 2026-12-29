import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Button, Chip } from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import {
  AI_REASONING_EFFORT_OPTIONS,
  decodeModelRef,
  encodeModelRef,
  getAiSettings,
  listUsableModelGroups,
  resolveModelTarget,
  saveAiSettings,
  useAiStatus,
  type AiReasoningEffort,
} from '@/infra/ai-config';
import { AiClientError, callAi, type AiContentPart, type AiMessage } from '@/infra/ai-client';
import {
  collectQuestionImages,
  computeImageSetDigest,
  extractImageRefsFromHtml,
  imagesToContentParts,
  inspectQuestionMedia,
  planAiMediaRoute,
  stripHtmlToPlainText,
  ANALYSIS_SPARSE_TEXT_THRESHOLD,
} from '@/infra/ai-media';
import { loadInk } from '@/infra/ink-store';
import { loadMath } from '@/infra/resources';
import {
  AI_MODE_PARAMS,
  MAX_FOLLOWUP_INPUT_CHARS,
  OCR_SYSTEM_PROMPT,
  buildInitialUserContext,
  buildOcrUserPrompt,
  buildSystemPrompt,
  clampFollowupInput,
  getQuickFollowupChips,
  parseGradeResult,
  prepareFollowupMessages,
  type AiGradeResult,
  type AiMode,
  type HintLevel,
} from '@/domain/ai-prompts';
import { renderInkToDataUrl } from './HandwritingPad';

export interface AiTurn {
  id: string;
  role: 'user' | 'assistant';
  displayText: string;
  rawText: string;
  mode?: AiMode;
  hintLevel?: HintLevel;
  gradeResult?: AiGradeResult;
  hasImages?: boolean;
  streaming?: boolean;
}

export interface AiThread {
  questionId: string;
  mode: AiMode;
  hintLevel: HintLevel;
  anchorText: string;
  turns: AiTurn[];
  ocrText?: string;
  ocrModelLabel?: string;
  ocrDigest?: string;
  routeKind?: 'text-only' | 'multimodal-direct' | 'two-stage-ocr';
  modelLabel?: string;
  droppedImagesCount?: number;
  failedImagesCount?: number;
  lastGradeResult?: AiGradeResult;
  priorHintSummary?: string;
}

export interface AiTriggerRequest {
  mode: AiMode;
  seq: number;
  hintLevel?: HintLevel;
}

export interface AiAssistantPanelProps {
  question: any;
  subjectName?: string;
  chapterName?: string;
  trigger?: AiTriggerRequest | null;
  userAnswer?: string;
  solutionDraft?: string;
  uncertain?: boolean;
  wrongCount?: number;
  hasHandwriting?: boolean;
  isSolutionHandwritingMode?: boolean;
  canSelfGrade?: boolean;
  onApplySelfGrade?: (correct: boolean) => void;
  onNavigateSettings: () => void;
  onClose?: () => void;
}

// Session-only in-memory caches (never persisted to study DB, backup, or cloud sync)
const threadStore = new Map<string, AiThread>();
const ocrCache = new Map<string, { text: string; modelLabel: string }>();

export function hasAiThreadForQuestion(questionId: string): boolean {
  return threadStore.has(questionId);
}

let turnSeq = 0;
function nextTurnId(): string {
  turnSeq += 1;
  return `ai-turn-${turnSeq}`;
}

const MODE_LABELS: Record<AiMode, string> = {
  hint: '部分提示',
  grade: 'AI 评判',
  explain: '错题解析',
  deepen: '答对详解',
};

const NEXT_HINT_LEVEL: Record<HintLevel, HintLevel | null> = {
  L1: 'L2',
  L2: 'L3',
  L3: null,
};

// ---------------------------------------------------------------------------
// XSS-safe AI Markdown & KaTeX Renderer (ZERO innerHTML on raw AI output)
// ---------------------------------------------------------------------------

type MathToken =
  | { kind: 'text'; value: string }
  | { kind: 'inline-math'; expr: string }
  | { kind: 'block-math'; expr: string };

function tokenizeMath(input: string): MathToken[] {
  const tokens: MathToken[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<!\\)\$([^$\n]+?)(?<!\\)\$/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    if (match.index > last) {
      tokens.push({ kind: 'text', value: input.slice(last, match.index) });
    }
    if (match[1] !== undefined) {
      tokens.push({ kind: 'block-math', expr: match[1].trim() });
    } else if (match[2] !== undefined) {
      tokens.push({ kind: 'block-math', expr: match[2].trim() });
    } else if (match[3] !== undefined) {
      tokens.push({ kind: 'inline-math', expr: match[3].trim() });
    } else if (match[4] !== undefined) {
      tokens.push({ kind: 'inline-math', expr: match[4].trim() });
    }
    last = re.lastIndex;
  }
  if (last < input.length) {
    tokens.push({ kind: 'text', value: input.slice(last) });
  }
  return tokens;
}

function renderInlineFormatting(text: string, keyPrefix: string): ComponentChildren[] {
  // Handle **bold** and `code` purely as Preact nodes
  const out: ComponentChildren[] = [];
  const re = /\*\*([^*]+?)\*\*|`([^`]+?)`/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) {
      out.push(text.slice(last, match.index));
    }
    if (match[1] !== undefined) {
      out.push(
        <strong key={`${keyPrefix}-b-${idx++}`} class="font-semibold text-on-surface">
          {match[1]}
        </strong>,
      );
    } else if (match[2] !== undefined) {
      out.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          class="rounded bg-surface-container px-1.5 py-0.5 font-mono text-[12.5px] text-on-surface"
        >
          {match[2]}
        </code>,
      );
    }
    last = re.lastIndex;
  }
  if (last < text.length) {
    out.push(text.slice(last));
  }
  return out;
}

function KatexSpan({ expr, displayMode }: { expr: string; displayMode: boolean }) {
  const katex = (globalThis as any).katex;
  const html = useMemo(() => {
    if (!katex || typeof katex.renderToString !== 'function') return null;
    try {
      return katex.renderToString(expr, {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
      });
    } catch {
      return null;
    }
  }, [katex, expr, displayMode]);

  if (!html) {
    return displayMode ? (
      <div class="my-1.5 overflow-x-auto rounded-lg bg-surface-container/60 px-3 py-2 font-mono text-[13px]">
        {expr}
      </div>
    ) : (
      <code class="font-mono text-[13px]">{expr}</code>
    );
  }

  return displayMode ? (
    <div
      class="my-2 overflow-x-auto py-0.5"
      // Strictly KaTeX output generated with `trust: false`
      dangerouslySetInnerHTML={{ __html: html }}
    />
  ) : (
    <span
      class="inline-block align-baseline"
      // Strictly KaTeX output generated with `trust: false`
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function SafeAiText({ text, katexReady }: { text: string; katexReady: boolean }) {
  const tokens = useMemo(() => tokenizeMath(text), [text, katexReady]);

  return (
    <div class="space-y-1 text-[14px] leading-relaxed text-on-surface break-words whitespace-pre-wrap">
      {tokens.map((tok, i) => {
        if (tok.kind === 'block-math') {
          return <KatexSpan key={i} expr={tok.expr} displayMode={true} />;
        }
        if (tok.kind === 'inline-math') {
          return <KatexSpan key={i} expr={tok.expr} displayMode={false} />;
        }
        return <span key={i}>{renderInlineFormatting(tok.value, `t-${i}`)}</span>;
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Structured Grade Card
// ---------------------------------------------------------------------------

function GradeCard({
  result,
  katexReady,
  canSelfGrade,
  onApplySelfGrade,
}: {
  result: AiGradeResult;
  katexReady: boolean;
  canSelfGrade?: boolean;
  onApplySelfGrade?: (correct: boolean) => void;
}) {
  const verdictMeta =
    result.verdict === 'correct'
      ? { label: '判定正确', tone: 'success' as const, border: 'border-success/50 bg-success-container/25' }
      : result.verdict === 'partial'
        ? { label: '部分正确', tone: 'warning' as const, border: 'border-warning/50 bg-warning-container/25' }
        : { label: '存在错误', tone: 'error' as const, border: 'border-error/50 bg-error-container/25' };

  return (
    <div class={`space-y-3 rounded-2xl border p-3.5 ${verdictMeta.border}`}>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <Chip tone={verdictMeta.tone}>{verdictMeta.label}</Chip>
          {!result.parseFailed && (
            <span class="text-[13px] font-semibold tabular-nums text-on-surface">参考得分 {result.score} / 100</span>
          )}
        </div>
        {result.referenceDisputed && <Chip tone="warning">参考答案可能存在争议</Chip>}
      </div>

      {result.referenceDisputed && (
        <div class="rounded-xl border border-warning/40 bg-warning-container/40 px-3 py-2 text-[12px] text-on-warning-container">
          AI 检测到你的推导与题库参考答案可能存在分歧（例如 AI 预生成参考答案误差），请结合下方核验说明独立判断。
        </div>
      )}

      <SafeAiText text={result.summary} katexReady={katexReady} />

      {result.errors.length > 0 && (
        <div class="space-y-2 border-t border-outline-variant/40 pt-2.5">
          <div class="text-[12px] font-semibold text-on-surface-variant">定位到的问题</div>
          <ul class="space-y-2">
            {result.errors.map((err, idx) => (
              <li key={idx} class="rounded-xl bg-surface-lowest/80 px-3 py-2 text-[13px] space-y-1">
                {err.step && (
                  <div>
                    <span class="font-semibold text-on-surface">步骤：</span>
                    <SafeAiText text={err.step} katexReady={katexReady} />
                  </div>
                )}
                {err.reason && (
                  <div>
                    <span class="font-semibold text-error">原因：</span>
                    <SafeAiText text={err.reason} katexReady={katexReady} />
                  </div>
                )}
                {err.fix && (
                  <div>
                    <span class="font-semibold text-primary">修正方向：</span>
                    <SafeAiText text={err.fix} katexReady={katexReady} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {result.suggestion && (
        <div class="border-t border-outline-variant/40 pt-2 text-[13px]">
          <span class="font-semibold text-on-surface-variant">巩固建议：</span>
          <SafeAiText text={result.suggestion} katexReady={katexReady} />
        </div>
      )}

      {result.parseFailed && result.rawFallback && (
        <details class="rounded-xl border border-outline-variant/50 bg-surface-lowest/80 p-2.5 text-[12px]">
          <summary class="cursor-pointer font-medium text-on-surface-variant">查看模型原始回复</summary>
          <div class="mt-2">
            <SafeAiText text={result.rawFallback} katexReady={katexReady} />
          </div>
        </details>
      )}

      {canSelfGrade && onApplySelfGrade && (
        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant/40 pt-2.5">
          <span class="text-[12px] text-on-surface-variant">AI 评判仅供参考，确认后将按原学习流程记入记录：</span>
          <div class="flex items-center gap-2">
            <Button
              variant={result.verdict === 'correct' ? 'filled' : 'outlined'}
              size="sm"
              icon="check"
              onClick={() => onApplySelfGrade(true)}
            >
              确认记为「会做」
            </Button>
            <Button
              variant={result.verdict !== 'correct' ? 'filled' : 'outlined'}
              tone={result.verdict !== 'correct' ? 'danger' : 'default'}
              size="sm"
              onClick={() => onApplySelfGrade(false)}
            >
              确认记为「不会做」
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main Panel
// ---------------------------------------------------------------------------

export default function AiAssistantPanel({
  question,
  subjectName,
  chapterName,
  trigger,
  userAnswer,
  solutionDraft,
  uncertain,
  wrongCount,
  hasHandwriting = false,
  isSolutionHandwritingMode = false,
  canSelfGrade = false,
  onApplySelfGrade,
  onNavigateSettings,
  onClose,
}: AiAssistantPanelProps) {
  const aiStatus = useAiStatus();
  const settings = aiStatus.settings;
  const usableModelGroups = useMemo(() => listUsableModelGroups(settings), [settings]);
  const activeMainTarget = useMemo(() => resolveModelTarget(settings, 'default'), [settings]);
  const activeHasReasoning = Boolean(activeMainTarget?.model.capabilities.includes('reasoning'));

  const [thread, setThread] = useState<AiThread | null>(() => threadStore.get(question?.id) ?? null);
  const [running, setRunning] = useState(false);
  const [phaseLabel, setPhaseLabel] = useState('');
  const [errorBox, setErrorBox] = useState<{ message: string; hint?: string } | null>(null);
  const [blockedMessage, setBlockedMessage] = useState('');
  const [followupInput, setFollowupInput] = useState('');
  const [attachHandwriting, setAttachHandwriting] = useState(false);
  const [includeAnalysisImgs, setIncludeAnalysisImgs] = useState(false);
  const [katexReady, setKatexReady] = useState(() => typeof (globalThis as any).katex?.renderToString === 'function');

  const abortRef = useRef<AbortController | null>(null);
  const handledTriggerSeqRef = useRef<number>(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Load KaTeX lazily once for safe math rendering
  useEffect(() => {
    if (katexReady) return;
    let alive = true;
    void loadMath()
      .then(() => {
        if (alive && typeof (globalThis as any).katex?.renderToString === 'function') {
          setKatexReady(true);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [katexReady]);

  // Restore session thread when switching questions, and cancel any in-flight request
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setRunning(false);
    setPhaseLabel('');
    setErrorBox(null);
    setBlockedMessage('');
    setFollowupInput('');
    setAttachHandwriting(false);
    setIncludeAnalysisImgs(false);
    setThread(question?.id ? threadStore.get(question.id) ?? null : null);
  }, [question?.id]);

  // Abort on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const hasSkippedAnalysisImages = useMemo(() => {
    if (!question?.analysis) return false;
    const refs = extractImageRefsFromHtml(question.analysis);
    if (!refs.length) return false;
    return stripHtmlToPlainText(question.analysis).length >= ANALYSIS_SPARSE_TEXT_THRESHOLD;
  }, [question?.analysis]);

  const commitThread = (next: AiThread | null) => {
    if (!question?.id) return;
    if (next) threadStore.set(question.id, next);
    else threadStore.delete(question.id);
    setThread(next);
  };

  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const exportHandwritingSnapshot = async (): Promise<string | null> => {
    if (!question?.id) return null;
    const doc = await loadInk(question.id);
    if (!doc || !doc.strokes.length) return null;
    return renderInkToDataUrl(doc.strokes, doc.width || 720, doc.height || 300, {
      dark: false,
      maxDim: 1280,
      crop: true,
    });
  };

  const executeAction = async (
    mode: AiMode,
    opts: { hintLevel?: HintLevel; forceAttachHandwriting?: boolean; forceAnalysisImgs?: boolean } = {},
  ) => {
    if (!question?.id) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setErrorBox(null);
    setBlockedMessage('');

    const settings = getAiSettings();
    const existing = threadStore.get(question.id) ?? null;
    const shouldIncludeHandwriting =
      opts.forceAttachHandwriting ??
      (mode === 'grade' && question.type === 'solution' && (isSolutionHandwritingMode || hasHandwriting)
        ? hasHandwriting
        : attachHandwriting && hasHandwriting);

    const forceAnalysisImgs = opts.forceAnalysisImgs ?? includeAnalysisImgs;

    const mediaSummary = inspectQuestionMedia(question, {
      mode,
      questionType: question.type,
      includeHandwriting: shouldIncludeHandwriting,
      hasHandwriting,
      forceIncludeAnalysisImages: forceAnalysisImgs,
    });

    const route = planAiMediaRoute(settings, mediaSummary.needsVisualCapability);
    if (route.kind === 'blocked') {
      setBlockedMessage(route.message);
      setRunning(false);
      abortRef.current = null;
      return;
    }

    // Carry over compact summary when upgrading from pre-submit hint -> post-submit explain/deepen
    let priorHintSummary: string | undefined;
    if (existing && existing.mode === 'hint' && (mode === 'explain' || mode === 'deepen')) {
      const hintReplies = existing.turns
        .filter(t => t.role === 'assistant' && t.rawText.trim())
        .map(t => t.rawText.trim().slice(0, 180));
      if (hintReplies.length) {
        priorHintSummary = hintReplies.join('\n---\n').slice(0, 420);
      }
    }

    const hintLevel: HintLevel = opts.hintLevel ?? (mode === 'hint' ? 'L1' : existing?.hintLevel ?? 'L1');
    const modelLabel = `${route.target.provider.name} / ${route.target.model.id}`;

    try {
      let collectedImages: Awaited<ReturnType<typeof collectQuestionImages>> = {
        images: [],
        droppedCount: 0,
        failedCount: 0,
      };
      let ocrText = '';
      let ocrModelLabel = '';
      let ocrDigest = '';

      if (mediaSummary.needsVisualCapability) {
        setPhaseLabel('正在准备题目图片与白底手写稿…');
        const hwUrl = mediaSummary.hasHandwriting ? await exportHandwritingSnapshot() : null;
        collectedImages = await collectQuestionImages(question, mediaSummary, hwUrl);
      }

      if (route.kind === 'two-stage-ocr' && collectedImages.images.length > 0) {
        ocrDigest = computeImageSetDigest(collectedImages.images);
        const cacheKey = `${question.id}::${ocrDigest}`;
        const cachedOcr = ocrCache.get(cacheKey);
        if (cachedOcr) {
          ocrText = cachedOcr.text;
          ocrModelLabel = cachedOcr.modelLabel;
        } else {
          ocrModelLabel = `${route.ocrTarget.provider.name} / ${route.ocrTarget.model.id}`;
          setPhaseLabel(`第 1 步：正在使用 ${route.ocrTarget.model.id} 转写图片与手写公式…`);
          const ocrParts: AiContentPart[] = [
            { type: 'text', text: buildOcrUserPrompt(collectedImages.images.map(i => i.label)) },
            ...imagesToContentParts(collectedImages.images),
          ];
          const ocrRes = await callAi(route.ocrTarget, {
            system: OCR_SYSTEM_PROMPT,
            messages: [{ role: 'user', content: ocrParts }],
            temperature: AI_MODE_PARAMS.ocr.temperature,
            maxOutputTokens: AI_MODE_PARAMS.ocr.maxOutputTokens,
            reasoningEffort: 'off',
            stream: false,
            signal: controller.signal,
          });
          ocrText = ocrRes.text.trim();
          if (ocrText) {
            ocrCache.set(cacheKey, { text: ocrText, modelLabel: ocrModelLabel });
          }
        }
      }

      const systemPrompt = buildSystemPrompt(mode, {
        question,
        hintLevel,
        isFollowup: false,
      });

      const anchorText = buildInitialUserContext(mode, {
        question,
        subjectName,
        chapterName,
        userAnswer,
        solutionDraft,
        uncertain,
        wrongCount,
        ocrText: ocrText || undefined,
        hintLevel,
        priorHintSummary,
        hasHandwritingAttached: Boolean(mediaSummary.hasHandwriting && collectedImages.images.some(i => i.source === 'handwriting')),
      });

      const userContent: string | AiContentPart[] =
        route.kind === 'multimodal-direct' && collectedImages.images.length > 0
          ? [{ type: 'text', text: anchorText }, ...imagesToContentParts(collectedImages.images)]
          : anchorText;

      const userDisplay =
        mode === 'hint'
          ? `请求 ${hintLevel} 提示`
          : mode === 'grade'
            ? question.type === 'fill'
              ? '请求 AI 等价复判'
              : '请求 AI 批改'
            : mode === 'deepen'
              ? uncertain
                ? '请求答对详解与「拿不准」复盘'
                : '请求答对详解与拓展'
              : '请求 AI 错题深度解析';

      const assistantTurnId = nextTurnId();
      const baseThread: AiThread = {
        questionId: question.id,
        mode,
        hintLevel,
        anchorText,
        ocrText: ocrText || undefined,
        ocrModelLabel: ocrModelLabel || undefined,
        ocrDigest: ocrDigest || undefined,
        routeKind: route.kind,
        modelLabel,
        droppedImagesCount: collectedImages.droppedCount,
        failedImagesCount: collectedImages.failedCount,
        priorHintSummary,
        turns: [
          {
            id: nextTurnId(),
            role: 'user',
            displayText: userDisplay,
            rawText: anchorText,
            mode,
            hintLevel,
            hasImages: collectedImages.images.length > 0,
          },
          {
            id: assistantTurnId,
            role: 'assistant',
            displayText: '',
            rawText: '',
            mode,
            hintLevel,
            streaming: mode !== 'grade',
          },
        ],
      };
      commitThread(baseThread);

      const useStream = mode !== 'grade';
      setPhaseLabel(
        mode === 'grade'
          ? `正在使用 ${route.target.model.id} 核验评判…`
          : `正在流式生成（${route.target.model.id}）…`,
      );

      let latestText = '';
      const res = await callAi(route.target, {
        system: systemPrompt,
        messages: [{ role: 'user', content: userContent }],
        temperature: AI_MODE_PARAMS[mode].temperature,
        maxOutputTokens: AI_MODE_PARAMS[mode].maxOutputTokens,
        reasoningEffort: settings.reasoningEffort,
        jsonMode: mode === 'grade',
        stream: useStream,
        signal: controller.signal,
        onDelta: (_delta, accumulated) => {
          latestText = accumulated;
          const updated: AiThread = {
            ...baseThread,
            turns: baseThread.turns.map(t =>
              t.id === assistantTurnId ? { ...t, displayText: accumulated, rawText: accumulated, streaming: true } : t,
            ),
          };
          commitThread(updated);
        },
      });

      const finalText = (res.text || latestText).trim();
      const gradeResult = mode === 'grade' ? parseGradeResult(finalText) : undefined;
      const doneThread: AiThread = {
        ...baseThread,
        lastGradeResult: gradeResult ?? baseThread.lastGradeResult,
        turns: baseThread.turns.map(t =>
          t.id === assistantTurnId
            ? {
                ...t,
                displayText: finalText,
                rawText: finalText,
                gradeResult,
                streaming: false,
              }
            : t,
        ),
      };
      commitThread(doneThread);
    } catch (err: any) {
      if (err instanceof AiClientError && err.code === 'aborted') {
        const cur = threadStore.get(question.id);
        if (cur) {
          commitThread({
            ...cur,
            turns: cur.turns.map(t =>
              t.streaming
                ? {
                    ...t,
                    displayText: t.displayText ? `${t.displayText}\n\n（已停止生成）` : '（已停止生成）',
                    rawText: t.rawText || '（已停止生成）',
                    streaming: false,
                  }
                : t,
            ),
          });
        }
      } else if (err instanceof AiClientError) {
        setErrorBox({ message: err.message, hint: err.hint });
        const cur = threadStore.get(question.id);
        if (cur) {
          commitThread({ ...cur, turns: cur.turns.filter(t => !t.streaming || t.rawText.trim()) });
        }
      } else {
        setErrorBox({ message: err?.message || '请求 AI 失败，请重试。' });
      }
    } finally {
      setRunning(false);
      setPhaseLabel('');
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  // Respond to external trigger prop (e.g. clicking "给点提示" / "AI 批改" / "AI 错题解析" / "AI 详解 / 追问")
  useEffect(() => {
    if (!trigger || !question?.id) return;
    if (trigger.seq === handledTriggerSeqRef.current) return;
    handledTriggerSeqRef.current = trigger.seq;

    const existing = threadStore.get(question.id);
    // Reuse an existing completed thread of the same non-grade mode to avoid duplicate token spend;
    // `grade` always re-runs so users can edit their draft/handwriting and re-submit for grading.
    if (
      trigger.mode !== 'grade' &&
      existing &&
      existing.mode === trigger.mode &&
      (!trigger.hintLevel || existing.hintLevel === trigger.hintLevel)
    ) {
      setThread(existing);
      return;
    }
    void executeAction(trigger.mode, { hintLevel: trigger.hintLevel });
  }, [trigger?.seq, question?.id]);

  const sendFollowup = async (rawMessage: string, overrideHintLevel?: HintLevel) => {
    if (!question?.id || running) return;
    const cur = threadStore.get(question.id);
    if (!cur) return;
    const text = clampFollowupInput(rawMessage);
    if (!text) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setRunning(true);
    setErrorBox(null);
    setBlockedMessage('');
    setFollowupInput('');

    const settings = getAiSettings();
    const wantsNewHandwriting = attachHandwriting && hasHandwriting;
    const route = planAiMediaRoute(settings, wantsNewHandwriting);

    if (route.kind === 'blocked') {
      setBlockedMessage(route.message);
      setRunning(false);
      abortRef.current = null;
      return;
    }

    const nextHintLevel = overrideHintLevel ?? cur.hintLevel;

    try {
      let extraUserParts: AiContentPart[] | null = null;
      let followupOcrAppendix = '';
      let extraOcrLabel = '';

      if (wantsNewHandwriting) {
        setPhaseLabel('正在导出最新手写草稿…');
        const hwUrl = await exportHandwritingSnapshot();
        if (hwUrl) {
          const collected = await collectQuestionImages(
            question,
            {
              stemImageRefs: [],
              optionImageRefs: [],
              analysisImageRefs: [],
              analysisTextLength: 0,
              includeAnalysisImages: false,
              hasHandwriting: true,
              selectedRefsCount: 1,
              needsVisualCapability: true,
            },
            hwUrl,
          );
          if (collected.images.length > 0) {
            if (route.kind === 'two-stage-ocr') {
              const digest = computeImageSetDigest(collected.images);
              const cacheKey = `${question.id}::${digest}`;
              const cached = ocrCache.get(cacheKey);
              if (cached) {
                followupOcrAppendix = cached.text;
                extraOcrLabel = cached.modelLabel;
              } else {
                extraOcrLabel = `${route.ocrTarget.provider.name} / ${route.ocrTarget.model.id}`;
                setPhaseLabel(`第 1 步：正在使用 ${route.ocrTarget.model.id} 转写最新手写草稿…`);
                const ocrRes = await callAi(route.ocrTarget, {
                  system: OCR_SYSTEM_PROMPT,
                  messages: [
                    {
                      role: 'user',
                      content: [
                        { type: 'text', text: buildOcrUserPrompt(collected.images.map(i => i.label)) },
                        ...imagesToContentParts(collected.images),
                      ],
                    },
                  ],
                  temperature: AI_MODE_PARAMS.ocr.temperature,
                  maxOutputTokens: AI_MODE_PARAMS.ocr.maxOutputTokens,
                  reasoningEffort: 'off',
                  stream: false,
                  signal: controller.signal,
                });
                followupOcrAppendix = ocrRes.text.trim();
                if (followupOcrAppendix) {
                  ocrCache.set(cacheKey, { text: followupOcrAppendix, modelLabel: extraOcrLabel });
                }
              }
            } else if (route.kind === 'multimodal-direct') {
              extraUserParts = [{ type: 'text', text }, ...imagesToContentParts(collected.images)];
            }
          }
        }
      }

      const rawUserText = followupOcrAppendix
        ? `${text}\n\n【最新手写草稿 OCR 转写】\n${followupOcrAppendix}`
        : text;

      const userTurn: AiTurn = {
        id: nextTurnId(),
        role: 'user',
        displayText: text,
        rawText: rawUserText,
        hintLevel: nextHintLevel,
        hasImages: Boolean(extraUserParts || followupOcrAppendix),
      };
      const assistantTurnId = nextTurnId();
      const assistantTurn: AiTurn = {
        id: assistantTurnId,
        role: 'assistant',
        displayText: '',
        rawText: '',
        streaming: true,
      };

      const workingThread: AiThread = {
        ...cur,
        hintLevel: nextHintLevel,
        ocrText: followupOcrAppendix
          ? [cur.ocrText, `【追问附带手写转写】\n${followupOcrAppendix}`].filter(Boolean).join('\n\n')
          : cur.ocrText,
        ocrModelLabel: extraOcrLabel || cur.ocrModelLabel,
        turns: [...cur.turns, userTurn, assistantTurn],
      };
      commitThread(workingThread);

      // Build API message history (anchor + turns), sliding-window pruned & historical images stripped
      const rawHistory: AiMessage[] = workingThread.turns
        .slice(0, -1)
        .map((t, idx, arr) => {
          const isLast = idx === arr.length - 1;
          if (isLast && extraUserParts) {
            return { role: t.role, content: extraUserParts };
          }
          return { role: t.role, content: t.rawText };
        });

      const preparedMessages = prepareFollowupMessages(rawHistory, {
        keepLastUserImages: Boolean(extraUserParts),
      });

      const sysPrompt = buildSystemPrompt(workingThread.mode, {
        question,
        hintLevel: nextHintLevel,
        isFollowup: true,
      });

      setPhaseLabel(`正在流式回复（${route.target.model.id}）…`);
      let latestText = '';
      const res = await callAi(route.target, {
        system: sysPrompt,
        messages: preparedMessages,
        temperature: AI_MODE_PARAMS.followup.temperature,
        maxOutputTokens: AI_MODE_PARAMS.followup.maxOutputTokens,
        reasoningEffort: settings.reasoningEffort,
        stream: true,
        signal: controller.signal,
        onDelta: (_delta, accumulated) => {
          latestText = accumulated;
          commitThread({
            ...workingThread,
            turns: workingThread.turns.map(t =>
              t.id === assistantTurnId ? { ...t, displayText: accumulated, rawText: accumulated, streaming: true } : t,
            ),
          });
        },
      });

      const finalText = (res.text || latestText).trim();
      commitThread({
        ...workingThread,
        turns: workingThread.turns.map(t =>
          t.id === assistantTurnId ? { ...t, displayText: finalText, rawText: finalText, streaming: false } : t,
        ),
      });
      setAttachHandwriting(false);
    } catch (err: any) {
      if (err instanceof AiClientError && err.code === 'aborted') {
        const latest = threadStore.get(question.id);
        if (latest) {
          commitThread({
            ...latest,
            turns: latest.turns.map(t =>
              t.streaming
                ? {
                    ...t,
                    displayText: t.displayText ? `${t.displayText}\n\n（已停止生成）` : '（已停止生成）',
                    rawText: t.rawText || '（已停止生成）',
                    streaming: false,
                  }
                : t,
            ),
          });
        }
      } else if (err instanceof AiClientError) {
        setErrorBox({ message: err.message, hint: err.hint });
        const latest = threadStore.get(question.id);
        if (latest) {
          commitThread({ ...latest, turns: latest.turns.filter(t => !t.streaming || t.rawText.trim()) });
        }
      } else {
        setErrorBox({ message: err?.message || '追问请求失败，请重试。' });
      }
    } finally {
      setRunning(false);
      setPhaseLabel('');
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const handleQuickChip = (chip: string) => {
    if (!thread || running) return;
    if (thread.mode === 'hint' && chip === '再提示一步') {
      const nextLvl = NEXT_HINT_LEVEL[thread.hintLevel];
      if (nextLvl) {
        void sendFollowup(`请给我 ${nextLvl} 级别的进一步提示（仍不要透露最终答案）。`, nextLvl);
      } else {
        void sendFollowup('请再围绕最后一个关键变形点拨一下，但不要直接给最终答案。', 'L3');
      }
      return;
    }
    void sendFollowup(chip);
  };

  const handleClearThread = () => {
    stopGeneration();
    commitThread(null);
    setErrorBox(null);
    setBlockedMessage('');
  };

  const quickChips = thread ? getQuickFollowupChips(thread.mode, thread.lastGradeResult?.verdict) : [];

  return (
    <div class="rounded-2xl border border-primary/30 bg-surface-low/80 p-4 space-y-3.5 md-enter">
      {/* Header */}
      <div class="space-y-2 border-b border-outline-variant/50 pb-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary-container text-on-primary-container">
              <Icon name="sparkle" size={16} />
            </span>
            <span class="text-[14px] font-semibold text-on-surface">
              AI 助教{thread ? ` · ${MODE_LABELS[thread.mode]}` : ''}
            </span>
            {thread?.mode === 'hint' && <Chip tone="primary">{thread.hintLevel}</Chip>}
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            {running && (
              <Button variant="tonal" tone="danger" size="sm" onClick={stopGeneration}>
                停止生成
              </Button>
            )}
            {thread && !running && (
              <>
                <Button
                  variant="text"
                  size="sm"
                  icon="refresh"
                  onClick={() => void executeAction(thread.mode, { hintLevel: thread.hintLevel })}
                >
                  重新生成
                </Button>
                <Button variant="text" size="sm" icon="delete" onClick={handleClearThread}>
                  清空对话
                </Button>
              </>
            )}
            {onClose && (
              <Button variant="text" size="sm" icon="close" onClick={onClose}>
                收起
              </Button>
            )}
          </div>
        </div>

        {/* Live Model & Reasoning Effort Switcher */}
        <div class="flex flex-wrap items-center gap-2 text-[12px]">
          <label class="inline-flex items-center gap-1.5 text-on-surface-variant">
            <span class="shrink-0">模型</span>
            <select
              aria-label="切换 AI 模型"
              disabled={running}
              value={encodeModelRef(settings.defaultModel)}
              onChange={e => {
                const nextRef = decodeModelRef((e.target as HTMLSelectElement).value);
                if (nextRef) saveAiSettings({ ...settings, defaultModel: nextRef });
              }}
              class="h-7 max-w-[220px] rounded-full border border-outline-variant bg-surface-lowest px-2.5 font-mono text-[11.5px] text-on-surface outline-none focus:border-primary disabled:opacity-50"
            >
              {usableModelGroups.map(group => (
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
          </label>

          {activeHasReasoning ? (
            <label class="inline-flex items-center gap-1.5 text-on-surface-variant">
              <span class="shrink-0">思考强度</span>
              <select
                aria-label="切换思考强度"
                disabled={running}
                value={settings.reasoningEffort}
                onChange={e =>
                  saveAiSettings({
                    ...settings,
                    reasoningEffort: (e.target as HTMLSelectElement).value as AiReasoningEffort,
                  })
                }
                class="h-7 rounded-full border border-outline-variant bg-surface-lowest px-2.5 text-[11.5px] text-on-surface outline-none focus:border-primary disabled:opacity-50"
              >
                {AI_REASONING_EFFORT_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.shortLabel}
                    {opt.value !== 'default' && opt.value !== 'off' ? ` (${opt.value})` : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <span class="rounded-full bg-surface-container px-2.5 py-0.5 text-[11px] text-on-surface-variant">
              非推理模型
            </span>
          )}
        </div>
      </div>

      {/* Hard gatekeeper banner */}
      {blockedMessage && (
        <div class="space-y-2.5 rounded-2xl border border-warning/50 bg-warning-container/45 p-3.5 text-[13px] text-on-warning-container">
          <div class="flex items-start gap-2">
            <Icon name="warning" size={18} class="mt-0.5 shrink-0" />
            <div class="space-y-1">
              <div class="font-semibold">需要视觉或 OCR 模型能力</div>
              <p class="leading-relaxed">{blockedMessage}</p>
            </div>
          </div>
          <div>
            <Button variant="filled" size="sm" icon="tune" onClick={onNavigateSettings}>
              前往 AI设置
            </Button>
          </div>
        </div>
      )}

      {/* Image budget / failure notice */}
      {thread && ((thread.droppedImagesCount ?? 0) > 0 || (thread.failedImagesCount ?? 0) > 0) && (
        <div class="rounded-xl bg-surface-container px-3 py-2 text-[12px] text-on-surface-variant">
          {(thread.droppedImagesCount ?? 0) > 0 &&
            `注：本题图片超过单次上限（6 张），已按“手写稿→题干→选项→解析”优先级截断 ${thread.droppedImagesCount} 张。`}
          {(thread.failedImagesCount ?? 0) > 0 && `有 ${thread.failedImagesCount} 张插图加载失败未能发送。`}
        </div>
      )}

      {/* Collapsible Two-Stage OCR Transcript */}
      {thread?.ocrText && (
        <details class="rounded-xl border border-outline-variant/60 bg-surface-lowest px-3.5 py-2.5 text-[12px]">
          <summary class="cursor-pointer font-medium text-on-surface-variant select-none">
            已由独立 OCR 模型（{thread.ocrModelLabel || 'OCR'}）转写图片/手写内容（点击展开核对）
          </summary>
          <div class="mt-2 border-t border-outline-variant/40 pt-2">
            <SafeAiText text={thread.ocrText} katexReady={katexReady} />
          </div>
        </details>
      )}

      {/* Prior hint carry-over notice */}
      {thread?.priorHintSummary && (
        <details class="rounded-xl border border-outline-variant/50 bg-surface-lowest/70 px-3 py-2 text-[12px] text-on-surface-variant">
          <summary class="cursor-pointer select-none">已带入提交前的提示摘要（避免重复讲解）</summary>
          <div class="mt-1.5 whitespace-pre-wrap">{thread.priorHintSummary}</div>
        </details>
      )}

      {/* Conversation turns */}
      {thread && (
        <div ref={scrollRef} class="space-y-3 max-h-[480px] overflow-y-auto pr-1">
          {thread.turns.map(turn => (
            <div key={turn.id} class={turn.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
              {turn.role === 'user' ? (
                <div class="max-w-[85%] rounded-2xl rounded-tr-sm bg-primary-container/80 px-3.5 py-2 text-[13px] text-on-primary-container">
                  <div class="whitespace-pre-wrap break-words">{turn.displayText}</div>
                  {turn.hasImages && (
                    <div class="mt-1 text-[11px] opacity-80">已附带题目/手写图片</div>
                  )}
                </div>
              ) : (
                <div class="w-full rounded-2xl rounded-tl-sm border border-outline-variant/50 bg-surface-lowest p-3.5 space-y-2">
                  {turn.gradeResult ? (
                    <GradeCard
                      result={turn.gradeResult}
                      katexReady={katexReady}
                      canSelfGrade={canSelfGrade}
                      onApplySelfGrade={onApplySelfGrade}
                    />
                  ) : turn.displayText ? (
                    <SafeAiText text={turn.displayText} katexReady={katexReady} />
                  ) : (
                    <p class="text-[13px] text-on-surface-variant">正在思考并生成回复…</p>
                  )}
                  {turn.streaming && (
                    <div class="text-[11px] text-primary animate-pulse">正在流式输出…</div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Progress status */}
      {running && phaseLabel && (
        <div class="flex items-center gap-2 text-[12px] text-primary">
          <span class="h-2 w-2 rounded-full bg-primary animate-pulse" />
          <span>{phaseLabel}</span>
        </div>
      )}

      {/* Error banner */}
      {errorBox && (
        <div class="rounded-2xl border border-error/50 bg-error-container/45 px-3.5 py-2.5 text-[13px] text-on-error-container space-y-1">
          <div class="font-semibold">{errorBox.message}</div>
          {errorBox.hint && <div class="text-[12px] opacity-90">{errorBox.hint}</div>}
        </div>
      )}

      {/* Action / Follow-up area */}
      {thread && !blockedMessage && (
        <div class="space-y-2.5 border-t border-outline-variant/40 pt-3">
          {/* Quick follow-up chips + hint level upgrade */}
          <div class="flex flex-wrap items-center gap-1.5">
            {quickChips.map(chip => (
              <button
                key={chip}
                type="button"
                disabled={running}
                onClick={() => handleQuickChip(chip)}
                class="rounded-full border border-outline-variant/70 bg-surface-lowest px-3 py-1 text-[12px] font-medium text-on-surface hover:border-primary hover:text-primary cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                {chip}
              </button>
            ))}
            {thread.mode === 'grade' && !running && (
              <button
                type="button"
                onClick={() =>
                  void sendFollowup('请按步骤展开完整解析，并说明容易出错的关键点。')
                }
                class="rounded-full border border-primary/50 bg-primary-container/40 px-3 py-1 text-[12px] font-medium text-on-primary-container hover:bg-primary-container cursor-pointer transition-colors"
              >
                展开详解
              </button>
            )}
          </div>

          {/* Optional context attachment switches */}
          {(hasHandwriting || (hasSkippedAnalysisImages && (thread.mode === 'explain' || thread.mode === 'deepen'))) && (
            <div class="flex flex-wrap items-center gap-4 text-[12px] text-on-surface-variant">
              {hasHandwriting && (
                <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={attachHandwriting}
                    disabled={running}
                    onChange={e => setAttachHandwriting((e.target as HTMLInputElement).checked)}
                    class="accent-primary"
                  />
                  本轮追问附带最新手写草稿
                </label>
              )}
              {hasSkippedAnalysisImages && (thread.mode === 'explain' || thread.mode === 'deepen') && (
                <button
                  type="button"
                  disabled={running}
                  onClick={() => {
                    setIncludeAnalysisImgs(true);
                    void executeAction(thread.mode, { forceAnalysisImgs: true });
                  }}
                  class="text-primary hover:underline cursor-pointer disabled:opacity-45"
                >
                  对照官方解析图重新解析
                </button>
              )}
            </div>
          )}

          {/* Composer */}
          <div class="flex items-end gap-2">
            <textarea
              value={followupInput}
              disabled={running}
              maxLength={MAX_FOLLOWUP_INPUT_CHARS}
              rows={2}
              placeholder={
                thread.mode === 'hint'
                  ? '对提示有疑问？继续追问卡点（提交前不会剧透答案）…'
                  : '继续追问这一步的原理、换一种解法或核对你的草稿（Ctrl+Enter 发送）…'
              }
              onInput={e => setFollowupInput((e.target as HTMLTextAreaElement).value)}
              onKeyDown={e => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && followupInput.trim() && !running) {
                  e.preventDefault();
                  void sendFollowup(followupInput);
                }
              }}
              class="min-h-[44px] flex-1 resize-y rounded-2xl border border-outline-variant bg-surface-lowest px-3.5 py-2 text-[13px] leading-relaxed text-on-surface outline-none focus:border-primary disabled:opacity-60"
            />
            <Button
              variant="filled"
              size="sm"
              disabled={running || !followupInput.trim()}
              onClick={() => void sendFollowup(followupInput)}
              class="h-10 px-4"
            >
              发送
            </Button>
          </div>
          {followupInput.length > 1500 && (
            <div class="text-right text-[11px] tabular-nums text-on-surface-variant">
              {followupInput.length} / {MAX_FOLLOWUP_INPUT_CHARS}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
