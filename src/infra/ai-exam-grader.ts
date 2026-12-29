import type { AiSettings } from './ai-config';
import { AiClientError, callAi, type AiContentPart } from './ai-client';
import {
  collectQuestionImages,
  imagesToContentParts,
  inspectQuestionMedia,
  planAiMediaRoute,
} from './ai-media';
import { loadInk, type InkDocument, type InkStroke } from './ink-store';
import {
  AI_MODE_PARAMS,
  OCR_SYSTEM_PROMPT,
  buildInitialUserContext,
  buildOcrUserPrompt,
  buildSystemPrompt,
  parseGradeResult,
} from '@/domain/ai-prompts';
import {
  aiVerdictToCorrect,
  compactAiGrade,
  examInkKey,
  type CompactAiGrade,
} from '@/domain/exam';

export type AiExamItemStatus = 'pending' | 'grading' | 'done' | 'failed';

export interface AiExamItemProgress {
  questionId: string;
  status: AiExamItemStatus;
  grade?: CompactAiGrade;
  correct?: boolean | null;
  error?: string;
  hint?: string;
}

export interface AiExamGradingProgress {
  total: number;
  completed: number;
  succeeded: number;
  failed: number;
  activeIds: string[];
  items: Record<string, AiExamItemProgress>;
}

export interface GradeExamDeps {
  loadInkFn?: (key: string) => Promise<InkDocument | null>;
  renderInkFn?: (
    strokes: InkStroke[],
    width: number,
    height: number,
    opts?: { dark?: boolean; maxDim?: number; crop?: boolean; padding?: number },
  ) => string | null | Promise<string | null>;
  collectImagesFn?: typeof collectQuestionImages;
  callAiFn?: typeof callAi;
}

async function defaultRenderInk(
  strokes: InkStroke[],
  width: number,
  height: number,
  opts?: { dark?: boolean; maxDim?: number; crop?: boolean; padding?: number },
): Promise<string | null> {
  const mod = await import('@/features/practice/HandwritingPad');
  return mod.renderInkToDataUrl(strokes, width, height, opts);
}

export async function gradeExamQuestionWithAi(params: {
  exam: any;
  question: any;
  subjectName?: string;
  chapterName?: string;
  settings: AiSettings;
  signal?: AbortSignal;
  deps?: GradeExamDeps;
}): Promise<AiExamItemProgress> {
  const { exam, question, subjectName, chapterName, settings, signal, deps } = params;
  const loadInkFn = deps?.loadInkFn ?? loadInk;
  const renderInkFn = deps?.renderInkFn ?? defaultRenderInk;
  const collectImagesFn = deps?.collectImagesFn ?? collectQuestionImages;
  const callAiFn = deps?.callAiFn ?? callAi;

  const textAnswer = String(exam.answers?.[question.id] ?? '').trim();
  const inkDoc = await loadInkFn(examInkKey(exam.id, question.id));
  const hasHandwriting = Boolean(inkDoc && Array.isArray(inkDoc.strokes) && inkDoc.strokes.length > 0);

  if (!textAnswer && !hasHandwriting) {
    return {
      questionId: question.id,
      status: 'done',
      correct: false,
      grade: {
        verdict: 'wrong',
        score: 0,
        summary: '未填写文字或手写解答，本地直接判为未作答（0 分）。',
        errors: [],
        suggestion: '尝试写出关键公式、思路或第一步推导后再提交。',
        referenceDisputed: false,
        routeKind: 'local-blank',
      },
    };
  }

  const mediaSummary = inspectQuestionMedia(question, {
    mode: 'grade',
    questionType: question.type,
    includeHandwriting: hasHandwriting,
    hasHandwriting,
  });

  const route = planAiMediaRoute(settings, mediaSummary.needsVisualCapability);
  if (route.kind === 'blocked') {
    return {
      questionId: question.id,
      status: 'failed',
      error: route.message,
    };
  }

  try {
    let collectedImages: Awaited<ReturnType<typeof collectQuestionImages>> = {
      images: [],
      droppedCount: 0,
      failedCount: 0,
    };
    let ocrText = '';

    if (mediaSummary.needsVisualCapability) {
      const hwUrl =
        hasHandwriting && inkDoc
          ? await renderInkFn(inkDoc.strokes, inkDoc.width, inkDoc.height, { dark: false, crop: true })
          : null;
      collectedImages = await collectImagesFn(question, mediaSummary, hwUrl);
    }

    if (route.kind === 'two-stage-ocr' && collectedImages.images.length > 0) {
      const ocrParts: AiContentPart[] = [
        { type: 'text', text: buildOcrUserPrompt(collectedImages.images.map(i => i.label)) },
        ...imagesToContentParts(collectedImages.images),
      ];
      const ocrRes = await callAiFn(route.ocrTarget, {
        system: OCR_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: ocrParts }],
        temperature: AI_MODE_PARAMS.ocr.temperature,
        maxOutputTokens: AI_MODE_PARAMS.ocr.maxOutputTokens,
        reasoningEffort: 'off',
        stream: false,
        signal,
      });
      ocrText = ocrRes.text.trim();
    }

    const system = buildSystemPrompt('grade', {
      question,
      isFollowup: false,
    });
    const anchorText = buildInitialUserContext('grade', {
      question,
      subjectName,
      chapterName,
      userAnswer: textAnswer,
      solutionDraft: textAnswer,
      ocrText: ocrText || undefined,
      hasHandwritingAttached: Boolean(
        mediaSummary.hasHandwriting && collectedImages.images.some(i => i.source === 'handwriting'),
      ),
    });

    const userContent: string | AiContentPart[] =
      route.kind === 'multimodal-direct' && collectedImages.images.length > 0
        ? [{ type: 'text', text: anchorText }, ...imagesToContentParts(collectedImages.images)]
        : anchorText;

    const res = await callAiFn(route.target, {
      system,
      messages: [{ role: 'user', content: userContent }],
      temperature: AI_MODE_PARAMS.grade.temperature,
      maxOutputTokens: AI_MODE_PARAMS.grade.maxOutputTokens,
      reasoningEffort: settings.reasoningEffort,
      jsonMode: true,
      stream: false,
      signal,
    });

    const parsed = parseGradeResult(res.text);
    const grade = compactAiGrade(parsed, {
      modelLabel: `${route.target.provider.name} / ${route.target.model.id}`,
      routeKind: route.kind,
    });

    return {
      questionId: question.id,
      status: 'done',
      grade,
      correct: aiVerdictToCorrect(grade),
    };
  } catch (err: any) {
    if ((err instanceof AiClientError && err.code === 'aborted') || signal?.aborted) {
      return {
        questionId: question.id,
        status: 'failed',
        error: '已停止判卷',
      };
    }
    if (err instanceof AiClientError) {
      return {
        questionId: question.id,
        status: 'failed',
        error: err.message,
        hint: err.hint,
      };
    }
    return {
      questionId: question.id,
      status: 'failed',
      error: err?.message || 'AI 判卷失败',
    };
  }
}

function summarizeProgress(
  questionIds: string[],
  items: Record<string, AiExamItemProgress>,
  activeIds: string[],
): AiExamGradingProgress {
  let succeeded = 0;
  let failed = 0;
  for (const id of questionIds) {
    const status = items[id]?.status;
    if (status === 'done') succeeded += 1;
    else if (status === 'failed') failed += 1;
  }
  return {
    total: questionIds.length,
    completed: succeeded + failed,
    succeeded,
    failed,
    activeIds: [...activeIds],
    items: { ...items },
  };
}

export async function gradeExamQuestionsWithAi(params: {
  exam: any;
  questionsById: Map<string, any>;
  bankIndex: any;
  settings: AiSettings;
  concurrency?: number;
  signal?: AbortSignal;
  onlyQuestionIds?: string[];
  initialItems?: Record<string, AiExamItemProgress>;
  onProgress?: (progress: AiExamGradingProgress) => void;
  deps?: GradeExamDeps;
}): Promise<AiExamGradingProgress> {
  const {
    exam,
    questionsById,
    bankIndex,
    settings,
    concurrency = 2,
    signal,
    onlyQuestionIds,
    initialItems,
    onProgress,
    deps,
  } = params;

  const allIds: string[] = Array.isArray(exam.questionIds) ? exam.questionIds : [];
  const items: Record<string, AiExamItemProgress> = {};
  for (const id of allIds) {
    const prev = initialItems?.[id];
    items[id] = prev ? { ...prev } : { questionId: id, status: 'pending' };
  }

  const targetFilter = onlyQuestionIds ? new Set(onlyQuestionIds) : null;
  const queue = allIds.filter(id => {
    if (targetFilter && !targetFilter.has(id)) return false;
    return items[id]?.status !== 'done';
  });

  const activeIds = new Set<string>();
  const emit = () => {
    onProgress?.(summarizeProgress(allIds, items, Array.from(activeIds)));
  };

  for (const id of queue) {
    items[id] = { questionId: id, status: 'pending' };
  }
  emit();

  if (!queue.length) {
    return summarizeProgress(allIds, items, []);
  }

  const workerCount = Math.max(1, Math.min(3, Math.floor(concurrency) || 2, queue.length));
  let cursor = 0;

  const worker = async () => {
    while (cursor < queue.length) {
      if (signal?.aborted) break;
      const idx = cursor++;
      const id = queue[idx];
      const question = questionsById.get(id);
      if (!question) {
        items[id] = { questionId: id, status: 'failed', error: '题目内容未加载' };
        emit();
        continue;
      }

      activeIds.add(id);
      items[id] = { questionId: id, status: 'grading' };
      emit();

      const subjectName = bankIndex?.subjects?.get(question.subjectId)?.name;
      const chapterName = bankIndex?.chapters?.get(question.subjectId)?.get(question.chapterId)?.name;
      const result = await gradeExamQuestionWithAi({
        exam,
        question,
        subjectName,
        chapterName,
        settings,
        signal,
        deps,
      });

      activeIds.delete(id);
      items[id] = result;
      emit();
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  const finalProgress = summarizeProgress(allIds, items, Array.from(activeIds));
  onProgress?.(finalProgress);
  return finalProgress;
}
