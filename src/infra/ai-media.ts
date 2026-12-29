import {
  resolveModelTarget,
  type AiResolvedTarget,
  type AiSettings,
} from './ai-config';
import { loadNativeFigure, nativeFigureChunk, nativeFigureID, questionImageURL } from './assets';
import type { AiContentPart } from './ai-client';

export type AiMediaMode = 'hint' | 'grade' | 'explain' | 'deepen';

export const MAX_AI_IMAGES = 6;
export const MAX_AI_IMAGE_DIM = 1280;
export const ANALYSIS_SPARSE_TEXT_THRESHOLD = 15;

export interface AiImagePayload {
  label: string;
  source: 'handwriting' | 'stem' | 'option' | 'analysis';
  mimeType: string;
  dataBase64: string;
}

export interface QuestionMediaSummary {
  stemImageRefs: string[];
  optionImageRefs: Array<{ key: string; ref: string }>;
  analysisImageRefs: string[];
  analysisTextLength: number;
  includeAnalysisImages: boolean;
  hasHandwriting: boolean;
  selectedRefsCount: number;
  needsVisualCapability: boolean;
}

export type AiMediaRoute =
  | { kind: 'text-only'; target: AiResolvedTarget }
  | { kind: 'multimodal-direct'; target: AiResolvedTarget }
  | { kind: 'two-stage-ocr'; target: AiResolvedTarget; ocrTarget: AiResolvedTarget }
  | { kind: 'blocked'; reason: 'not_configured' | 'missing_vision_or_ocr'; message: string };

const IMG_TAG_RE = /<img\b[^>]*>/gi;
const ATTR_RE = /\b(data-src|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

export function extractImageRefsFromHtml(html: unknown): string[] {
  const raw = String(html ?? '');
  if (!raw || !raw.includes('<img')) return [];
  const refs: string[] = [];
  const seen = new Set<string>();
  let tagMatch: RegExpExecArray | null;
  IMG_TAG_RE.lastIndex = 0;
  while ((tagMatch = IMG_TAG_RE.exec(raw)) !== null) {
    const tag = tagMatch[0];
    let dataSrc = '';
    let src = '';
    ATTR_RE.lastIndex = 0;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = ATTR_RE.exec(tag)) !== null) {
      const name = attrMatch[1].toLowerCase();
      const val = (attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '').trim();
      if (!val) continue;
      if (name === 'data-src') dataSrc = val;
      else if (name === 'src') src = val;
    }
    const chosen = dataSrc || src;
    if (chosen && !seen.has(chosen)) {
      seen.add(chosen);
      refs.push(chosen);
    }
  }
  return refs;
}

export function stripHtmlToPlainText(html: unknown): string {
  return String(html ?? '')
    .replace(/<img\b[^>]*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface InspectMediaOptions {
  mode: AiMediaMode;
  questionType?: string;
  includeHandwriting?: boolean;
  hasHandwriting?: boolean;
  forceIncludeAnalysisImages?: boolean;
}

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export function inspectQuestionMedia(question: any, opts: InspectMediaOptions): QuestionMediaSummary {
  const stemImageRefs = extractImageRefsFromHtml(question?.stem);
  const qType = opts.questionType ?? question?.type ?? 'single';
  const includeOptions = opts.mode !== 'grade' && Array.isArray(question?.options) && question.options.length > 0;
  const optionImageRefs: Array<{ key: string; ref: string }> = [];
  if (includeOptions) {
    question.options.forEach((opt: any, idx: number) => {
      const key = opt?.id ?? opt?.label ?? OPTION_KEYS[idx] ?? String(idx + 1);
      for (const ref of extractImageRefsFromHtml(opt?.text)) {
        optionImageRefs.push({ key: String(key), ref });
      }
    });
  }

  // HARD RULE: `hint` mode must NEVER read or include `analysis` images.
  const analysisTextLength = opts.mode === 'hint' ? 0 : stripHtmlToPlainText(question?.analysis).length;
  const analysisImageRefs = opts.mode === 'hint' ? [] : extractImageRefsFromHtml(question?.analysis);

  let includeAnalysisImages = false;
  if (opts.mode === 'explain' || opts.mode === 'deepen') {
    includeAnalysisImages =
      analysisImageRefs.length > 0 &&
      (Boolean(opts.forceIncludeAnalysisImages) || analysisTextLength < ANALYSIS_SPARSE_TEXT_THRESHOLD);
  } else if (opts.mode === 'grade' && qType === 'solution') {
    const answerText = stripHtmlToPlainText(
      Array.isArray(question?.answer) ? question.answer.join(' ') : question?.answer,
    );
    includeAnalysisImages =
      analysisImageRefs.length > 0 &&
      (Boolean(opts.forceIncludeAnalysisImages) ||
        (!answerText && analysisTextLength < ANALYSIS_SPARSE_TEXT_THRESHOLD));
  }

  const hasHandwriting = Boolean(opts.includeHandwriting && opts.hasHandwriting);
  const selectedRefsCount =
    (hasHandwriting ? 1 : 0) +
    stemImageRefs.length +
    optionImageRefs.length +
    (includeAnalysisImages ? analysisImageRefs.length : 0);

  return {
    stemImageRefs,
    optionImageRefs,
    analysisImageRefs,
    analysisTextLength,
    includeAnalysisImages,
    hasHandwriting,
    selectedRefsCount,
    needsVisualCapability: selectedRefsCount > 0,
  };
}

export function planAiMediaRoute(settings: AiSettings, needsVisualCapability: boolean): AiMediaRoute {
  const mainTarget = resolveModelTarget(settings, 'default');
  if (!settings.enabled || !mainTarget) {
    return {
      kind: 'blocked',
      reason: 'not_configured',
      message: '尚未启用或配置可用的默认 AI 模型，请前往「AI 助教配置」完成配置。',
    };
  }

  if (!needsVisualCapability) {
    return { kind: 'text-only', target: mainTarget };
  }

  if (mainTarget.model.capabilities.includes('vision')) {
    return { kind: 'multimodal-direct', target: mainTarget };
  }

  const ocrTarget = resolveModelTarget(settings, 'ocr');
  if (ocrTarget) {
    return { kind: 'two-stage-ocr', target: mainTarget, ocrTarget };
  }

  return {
    kind: 'blocked',
    reason: 'missing_vision_or_ocr',
    message:
      '本题包含公式插图或手写草稿，但当前主模型未勾选「视觉（vision）」能力且未配置独立 OCR 模型。为防止漏看题干或公式，已拦截本次发送；请前往「AI 助教配置」为支持视觉的模型勾选视觉能力，或配置独立视觉/OCR 槽位。',
  };
}

export interface PrioritizedImageItem {
  source: 'handwriting' | 'stem' | 'option' | 'analysis';
  label: string;
  ref?: string;
  dataUrl?: string;
}

/**
 * Enforce single-request image cap (default 6) in strict priority order:
 * handwriting -> stem -> option -> analysis.
 */
export function selectImagesWithinBudget(
  buckets: {
    handwriting?: PrioritizedImageItem[];
    stem?: PrioritizedImageItem[];
    option?: PrioritizedImageItem[];
    analysis?: PrioritizedImageItem[];
  },
  maxImages = MAX_AI_IMAGES,
): { selected: PrioritizedImageItem[]; droppedCount: number } {
  const ordered = [
    ...(buckets.handwriting ?? []),
    ...(buckets.stem ?? []),
    ...(buckets.option ?? []),
    ...(buckets.analysis ?? []),
  ];
  const selected = ordered.slice(0, maxImages);
  return {
    selected,
    droppedCount: Math.max(0, ordered.length - selected.length),
  };
}

/**
 * Deterministic lightweight hash (FNV-1a 32-bit hex) for in-memory OCR cache keys.
 */
export function computeImageSetDigest(images: Array<{ label: string; dataBase64: string }>): string {
  let hash = 0x811c9dc5;
  const feed = (str: string) => {
    for (let i = 0; i < str.length; i++) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
  };
  for (const img of images) {
    feed(img.label);
    feed(`:${img.dataBase64.length}:`);
    feed(img.dataBase64.slice(0, 128));
    feed(img.dataBase64.slice(-128));
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function imagesToContentParts(images: AiImagePayload[]): AiContentPart[] {
  return images.map((img, idx) => ({
    type: 'image',
    mimeType: img.mimeType,
    dataBase64: img.dataBase64,
    label: `[图${idx + 1}: ${img.label}]`,
  }));
}

// ---------------------------------------------------------------------------
// Browser image fetching & white-background normalization
// ---------------------------------------------------------------------------

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('图片读取失败'));
    reader.readAsDataURL(blob);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = src;
  });
}

function splitDataUrl(dataUrl: string): { mimeType: string; dataBase64: string } {
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!m) throw new Error('无效的 Data URL');
  return { mimeType: m[1], dataBase64: m[2] };
}

/**
 * Draw an image Data URL onto a white-background offscreen canvas (ignoring dark-mode invert CSS)
 * and downscale so max(width, height) <= maxDim.
 */
export async function normalizeImageDataUrl(
  dataUrl: string,
  { maxDim = MAX_AI_IMAGE_DIM, quality = 0.88 }: { maxDim?: number; quality?: number } = {},
): Promise<{ mimeType: string; dataBase64: string }> {
  if (typeof document === 'undefined') {
    return splitDataUrl(dataUrl);
  }
  const img = await loadHtmlImage(dataUrl);
  const srcW = img.naturalWidth || img.width || 1;
  const srcH = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return splitDataUrl(dataUrl);

  // Always composite onto solid white background so transparent dark-ink formulas remain crisp.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Prefer PNG for crisp formulas/line art unless JPEG is meaningfully smaller.
  const pngUrl = canvas.toDataURL('image/png');
  const jpegUrl = canvas.toDataURL('image/jpeg', quality);
  const chosen = pngUrl.length <= 160_000 || pngUrl.length <= jpegUrl.length * 1.15 ? pngUrl : jpegUrl;
  return splitDataUrl(chosen);
}

export async function resolveImageRefToDataUrl(ref: string): Promise<string> {
  if (ref.startsWith('data:image/')) return ref;
  const fid = nativeFigureID(ref);
  if (fid) {
    return loadNativeFigure(fid, undefined, fetch, nativeFigureChunk(ref));
  }
  const resolved = questionImageURL(ref);
  const res = await fetch(resolved, { cache: 'force-cache' });
  if (!res.ok) throw new Error(`题目插图加载失败（HTTP ${res.status}）`);
  const blob = await res.blob();
  return blobToDataUrl(blob);
}

export async function collectQuestionImages(
  question: any,
  summary: QuestionMediaSummary,
  handwritingDataUrl?: string | null,
): Promise<{ images: AiImagePayload[]; droppedCount: number; failedCount: number }> {
  const buckets: {
    handwriting: PrioritizedImageItem[];
    stem: PrioritizedImageItem[];
    option: PrioritizedImageItem[];
    analysis: PrioritizedImageItem[];
  } = {
    handwriting: [],
    stem: [],
    option: [],
    analysis: [],
  };

  if (summary.hasHandwriting && handwritingDataUrl) {
    buckets.handwriting.push({
      source: 'handwriting',
      label: '学生手写草稿',
      dataUrl: handwritingDataUrl,
    });
  }

  summary.stemImageRefs.forEach((ref, idx) => {
    buckets.stem.push({
      source: 'stem',
      label: summary.stemImageRefs.length > 1 ? `题干图片 ${idx + 1}` : '题干图片',
      ref,
    });
  });

  summary.optionImageRefs.forEach(item => {
    buckets.option.push({
      source: 'option',
      label: `选项 ${item.key} 图片`,
      ref: item.ref,
    });
  });

  if (summary.includeAnalysisImages) {
    summary.analysisImageRefs.forEach((ref, idx) => {
      buckets.analysis.push({
        source: 'analysis',
        label: summary.analysisImageRefs.length > 1 ? `参考解析图片 ${idx + 1}` : '参考解析图片',
        ref,
      });
    });
  }

  const { selected, droppedCount } = selectImagesWithinBudget(buckets, MAX_AI_IMAGES);
  const images: AiImagePayload[] = [];
  let failedCount = 0;

  for (const item of selected) {
    try {
      const rawDataUrl = item.dataUrl ?? (item.ref ? await resolveImageRefToDataUrl(item.ref) : '');
      if (!rawDataUrl) continue;
      const normalized = await normalizeImageDataUrl(rawDataUrl, { maxDim: MAX_AI_IMAGE_DIM });
      images.push({
        label: item.label,
        source: item.source,
        mimeType: normalized.mimeType,
        dataBase64: normalized.dataBase64,
      });
    } catch {
      failedCount += 1;
    }
  }

  return { images, droppedCount, failedCount };
}
