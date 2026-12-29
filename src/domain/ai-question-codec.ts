import {
  sanitizePlainText,
  validateAndNormalizeAiQuestion,
  type AiGeneratedQuestion,
  type AiQuestionDifficulty,
  type AiQuestionType,
} from './ai-prompts';

export const AI_SINGLE_QUESTION_FORMAT = 'zhixing.ai-question.v1';
export const MAX_SINGLE_AI_QUESTION_BYTES = 128 * 1024;

export interface SingleAiQuestionEnvelope {
  format: typeof AI_SINGLE_QUESTION_FORMAT;
  exportedAt: string;
  subjectName?: string;
  chapterName?: string;
  question: {
    type: AiQuestionType;
    difficulty: AiQuestionDifficulty;
    knowledgePoints: string[];
    stem: string;
    answer: string | string[];
    acceptedAnswers?: string[];
    options?: Array<{ id: string; text: string }>;
    analysis: string;
    variationNote?: string;
  };
}

/**
 * Serialize one AI-generated or temporarily imported question into the portable
 * single-question JSON envelope (`zhixing.ai-question.v1`). Internal scratch `derivation`
 * is intentionally omitted to keep the exported file clean and student-facing.
 */
export function serializeSingleAiQuestion(q: AiGeneratedQuestion): SingleAiQuestionEnvelope {
  return {
    format: AI_SINGLE_QUESTION_FORMAT,
    exportedAt: new Date().toISOString(),
    ...(q.subjectName ? { subjectName: q.subjectName } : {}),
    ...(q.chapterName ? { chapterName: q.chapterName } : {}),
    question: {
      type: q.type,
      difficulty: q.difficulty,
      knowledgePoints: [...(q.knowledgePoints ?? [])],
      stem: q.stem,
      answer: Array.isArray(q.answer) ? [...q.answer] : q.answer,
      ...(q.acceptedAnswers?.length ? { acceptedAnswers: [...q.acceptedAnswers] } : {}),
      ...(q.options?.length ? { options: q.options.map(o => ({ id: o.id, text: o.text })) } : {}),
      analysis: q.analysis,
      ...(q.variationNote ? { variationNote: q.variationNote } : {}),
    },
  };
}

/**
 * Strictly parse a single temporary question JSON string.
 * Rejects arrays, multi-question packs, full bank files, and oversized payloads.
 */
export function parseSingleAiQuestionImport(raw: string): AiGeneratedQuestion {
  const text = String(raw ?? '').trim();
  if (!text) {
    throw new Error('请先选择 JSON 文件或粘贴单题 JSON 内容。');
  }

  const byteLength = new TextEncoder().encode(text).length;
  if (byteLength > MAX_SINGLE_AI_QUESTION_BYTES) {
    throw new Error(`单题文件过大（超过 ${Math.round(MAX_SINGLE_AI_QUESTION_BYTES / 1024)} KB 上限），仅支持临时导入单道题目。`);
  }

  const unfenced = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed: any;
  try {
    parsed = JSON.parse(unfenced);
  } catch {
    throw new Error('JSON 解析失败，请检查内容是否为合法 JSON。');
  }

  if (Array.isArray(parsed)) {
    throw new Error('仅支持导入单道临时题目（zhixing.ai-question.v1），不支持数组或批量题库导入。');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('导入内容必须是 JSON 对象。');
  }

  // Reject full bank / backup formats explicitly
  if (
    parsed.format === 'local-neumathe.bank.v1' ||
    parsed.format === 'local-neumathe.backup.v1' ||
    parsed.format === 'zhixing.backup.v2' ||
    parsed.format === 'zhixing.progress-backup.v1'
  ) {
    throw new Error('仅支持导入单道临时题目（zhixing.ai-question.v1），请勿在此处导入完整题库或学习备份。');
  }

  let rawQuestion: any;
  let subjectName: string | undefined;
  let chapterName: string | undefined;

  if (parsed.format === AI_SINGLE_QUESTION_FORMAT) {
    if (!parsed.question || typeof parsed.question !== 'object' || Array.isArray(parsed.question)) {
      throw new Error('zhixing.ai-question.v1 缺少有效的 question 对象。');
    }
    rawQuestion = parsed.question;
    subjectName = sanitizePlainText(parsed.subjectName) || undefined;
    chapterName = sanitizePlainText(parsed.chapterName) || undefined;
  } else if (Array.isArray(parsed.questions)) {
    if (parsed.questions.length !== 1) {
      throw new Error('仅支持导入单道临时题目（zhixing.ai-question.v1），不支持批量导入多道题目。');
    }
    rawQuestion = parsed.questions[0];
    subjectName = sanitizePlainText(parsed.subjectName) || undefined;
    chapterName = sanitizePlainText(parsed.chapterName) || undefined;
  } else {
    rawQuestion = parsed;
    subjectName = sanitizePlainText(parsed.subjectName) || undefined;
    chapterName = sanitizePlainText(parsed.chapterName) || undefined;
  }

  const res = validateAndNormalizeAiQuestion(rawQuestion, {
    subjectName,
    chapterName,
    origin: 'temp-import',
    idPrefix: 'ai-imp',
  });

  if (!res.question) {
    throw new Error(`单题格式校验未通过：${res.error || '未知错误'}`);
  }

  return res.question;
}
