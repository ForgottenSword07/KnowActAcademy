import {
  createExam,
  examQuestions,
  filterQuestions,
  getBankIndex,
  isScorable,
  judge,
  pauseExamQuestion,
  recordAttempt,
} from './bank';
import type { AiGradeResult, GradeVerdict } from './ai-prompts';

export interface ExamChapterRef {
  subjectId: string;
  chapterId: string;
}

export type ExamGradingMode = 'auto' | 'ai';

export interface ExamPoolSummary {
  autoQuestions: any[];
  solutionQuestions: any[];
  totalScorable: number;
}

export interface CompactAiGrade {
  verdict: GradeVerdict;
  score: number;
  summary: string;
  errors: Array<{ step: string; reason: string; fix: string }>;
  suggestion: string;
  referenceDisputed: boolean;
  modelLabel?: string;
  routeKind?: 'text-only' | 'multimodal-direct' | 'two-stage-ocr' | 'local-blank' | 'manual';
  parseFailed?: boolean;
  manualOverride?: boolean;
}

export interface FinalizedQuestionGradeInput {
  grade: CompactAiGrade;
  correct?: boolean | null;
}

function clampText(raw: unknown, maxLen = 240): string {
  return String(raw ?? '').trim().slice(0, maxLen);
}

/**
 * Convert selected chapter IDs into the `{ subjectId, chapterId }` shape expected by
 * `@legacy/core.mjs` (`examQuestions` / `filterQuestions`).
 */
export function toChapterRefs(subjectId: string, chapterIds: string[]): ExamChapterRef[] | null {
  if (!subjectId || !Array.isArray(chapterIds) || !chapterIds.length) return null;
  const seen = new Set<string>();
  const refs: ExamChapterRef[] = [];
  for (const chapterId of chapterIds) {
    if (!chapterId || seen.has(chapterId)) continue;
    seen.add(chapterId);
    refs.push({ subjectId, chapterId });
  }
  return refs.length ? refs : null;
}

/**
 * Summarize available objective (auto-gradable) and subjective (`solution`) scorable questions
 * for a subject and optional set of top-level chapter IDs.
 */
export function examPoolSummary(bank: any, subjectId: string, chapterIds: string[]): ExamPoolSummary {
  const chapters = toChapterRefs(subjectId, chapterIds);
  const autoQuestions: any[] = (examQuestions as any)(bank, { subjectId, chapters });
  const solutionQuestions = filterQuestions(bank, { subjectId, chapters }).filter(
    (q: any) => isScorable(q) && q.type === 'solution',
  );
  return {
    autoQuestions,
    solutionQuestions,
    totalScorable: autoQuestions.length + solutionQuestions.length,
  };
}

/**
 * Count available auto-gradable and solution questions per chapter ID (including descendants).
 */
export function chapterPoolCounts(
  bank: any,
  subjectId: string,
  chapterIds: string[],
): Map<string, { auto: number; solution: number }> {
  const result = new Map<string, { auto: number; solution: number }>();
  const chapterMap = getBankIndex(bank).chapterQuestions.get(subjectId);
  for (const chId of chapterIds) {
    const list = chapterMap?.get(chId) ?? [];
    let auto = 0;
    let solution = 0;
    for (const q of list) {
      if (!isScorable(q)) continue;
      if (q.type === 'solution') solution += 1;
      else auto += 1;
    }
    result.set(chId, { auto, solution });
  }
  return result;
}

/**
 * Derive an exam-scoped handwriting ink key isolated from practice mode and guaranteed to satisfy
 * `backend/cf-worker/src/worker.mjs` `INK_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/` without `..`.
 */
export function examInkKey(examId: string, questionId: string): string {
  const sanitize = (raw: string) =>
    String(raw ?? '')
      .replace(/[^A-Za-z0-9._:-]/g, '_')
      .replace(/\.{2,}/g, '_');
  const safeExamId = sanitize(examId).slice(0, 16) || 'exam';
  const safeQuestionId = sanitize(questionId).slice(0, 100) || 'q';
  return `exam:${safeExamId}:${safeQuestionId}`;
}

export function compactAiGrade(
  result: AiGradeResult,
  meta?: {
    modelLabel?: string;
    routeKind?: CompactAiGrade['routeKind'];
    manualOverride?: boolean;
  },
): CompactAiGrade {
  const rawScore = Number(result.score);
  const score = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 0;
  const errors = Array.isArray(result.errors)
    ? result.errors
        .slice(0, 6)
        .map(item => ({
          step: clampText(item?.step, 240),
          reason: clampText(item?.reason, 240),
          fix: clampText(item?.fix, 240),
        }))
        .filter(item => item.step || item.reason || item.fix)
    : [];

  return {
    verdict: result.verdict,
    score,
    summary: clampText(result.summary, 240),
    errors,
    suggestion: clampText(result.suggestion, 240),
    referenceDisputed: Boolean(result.referenceDisputed),
    ...(meta?.modelLabel ? { modelLabel: clampText(meta.modelLabel, 120) } : {}),
    ...(meta?.routeKind ? { routeKind: meta.routeKind } : {}),
    ...(result.parseFailed ? { parseFailed: true } : {}),
    ...(meta?.manualOverride ? { manualOverride: true } : {}),
  };
}

export function aiVerdictToCorrect(grade: Pick<CompactAiGrade, 'verdict' | 'parseFailed'>): boolean | null {
  if (grade.parseFailed) return null;
  return grade.verdict === 'correct';
}

export function computeAiExamSummary(
  questionIds: string[],
  results: Record<string, boolean | null | undefined>,
  aiGrades: Record<string, CompactAiGrade | undefined>,
): { score: number; correct: number; gradedCount: number } {
  if (!questionIds.length) return { score: 0, correct: 0, gradedCount: 0 };
  let correct = 0;
  let gradedCount = 0;
  let totalPoints = 0;

  for (const id of questionIds) {
    const res = results[id];
    if (res === true) correct += 1;
    if (typeof res === 'boolean') gradedCount += 1;
    const grade = aiGrades[id];
    if (grade && !grade.parseFailed && Number.isFinite(grade.score)) {
      totalPoints += Math.max(0, Math.min(100, grade.score));
    } else if (res === true) {
      totalPoints += 100;
    }
  }

  return {
    score: Math.round(totalPoints / questionIds.length),
    correct,
    gradedCount,
  };
}

export function createStandardExam(
  ids: string[],
  minutes: number,
  subjectId: string,
  chapters: ExamChapterRef[] | null,
  now = Date.now(),
) {
  const exam: any = createExam(ids, minutes, subjectId, now);
  if (chapters?.length) exam.chapters = chapters.map(c => ({ subjectId: c.subjectId, chapterId: c.chapterId }));
  return exam;
}

export function createAiExam(
  ids: string[],
  minutes: number,
  subjectId: string,
  chapters: ExamChapterRef[] | null,
  now = Date.now(),
) {
  const exam: any = createExam(ids, minutes, subjectId, now);
  exam.gradingMode = 'ai' as const;
  if (chapters?.length) exam.chapters = chapters.map(c => ({ subjectId: c.subjectId, chapterId: c.chapterId }));
  return exam;
}

export function finalizeAiExam(
  state: any,
  bank: any,
  exam: any,
  gradedEntries: Record<string, FinalizedQuestionGradeInput>,
  now = Date.now(),
) {
  if (exam.status === 'submitted') return exam;
  pauseExamQuestion(exam, now);
  const questions = new Map<string, any>(bank.questions.map((q: any) => [q.id, q]));
  if (exam.questionIds.some((id: string) => !questions.has(id))) {
    throw new Error('考试题目已不在当前题库中，请恢复原题库');
  }

  const results: Record<string, boolean | null> = {};
  const aiGrades: Record<string, CompactAiGrade> = {};

  for (const id of exam.questionIds) {
    const q = questions.get(id)!;
    const answer = exam.answers?.[id] ?? (q.type === 'multiple' ? [] : '');
    let result: boolean | null = null;
    if (q.type === 'solution') {
      const entry = gradedEntries[id];
      if (entry) {
        aiGrades[id] = entry.grade;
        result = entry.correct !== undefined ? entry.correct : aiVerdictToCorrect(entry.grade);
      } else {
        result = null;
      }
    } else {
      result = judge(q, answer);
    }
    results[id] = result;
    recordAttempt(state, q, answer, result, {
      id: `exam:${exam.id}:${id}`,
      examId: exam.id,
      mode: 'exam',
      manual: q.type === 'solution',
      at: Math.min(now, exam.endsAt),
      durationMs: exam.questionTimes?.[id] ?? 0,
      uncertain: exam.uncertainIds?.includes(id),
    });
  }

  const { score, correct } = computeAiExamSummary(exam.questionIds, results, aiGrades);
  Object.assign(exam, {
    status: 'submitted',
    submittedAt: now,
    timedOut: now >= exam.endsAt,
    gradingMode: 'ai',
    score,
    correct,
    results,
    aiGrades,
  });
  return exam;
}

export function overrideExamQuestionResult(
  state: any,
  bank: any,
  exam: any,
  questionId: string,
  correct: boolean,
  now = Date.now(),
) {
  if (!exam || exam.status !== 'submitted' || !Array.isArray(exam.questionIds) || !exam.questionIds.includes(questionId)) {
    return exam;
  }

  const prevCorrect = exam.results?.[questionId];
  exam.results = { ...(exam.results ?? {}), [questionId]: correct };

  const prevGrade: CompactAiGrade | undefined = exam.aiGrades?.[questionId];
  const nextGrade: CompactAiGrade = prevGrade
    ? {
        ...prevGrade,
        verdict: correct ? 'correct' : 'wrong',
        score: correct ? 100 : 0,
        parseFailed: false,
        manualOverride: true,
      }
    : {
        verdict: correct ? 'correct' : 'wrong',
        score: correct ? 100 : 0,
        summary: correct ? '人工复核判定为正确' : '人工复核判定为错误',
        errors: [],
        suggestion: '',
        referenceDisputed: false,
        routeKind: 'manual',
        manualOverride: true,
      };
  exam.aiGrades = { ...(exam.aiGrades ?? {}), [questionId]: nextGrade };

  const summary = computeAiExamSummary(exam.questionIds, exam.results, exam.aiGrades);
  exam.score = summary.score;
  exam.correct = summary.correct;

  const attemptId = `exam:${exam.id}:${questionId}`;
  const attempt = Array.isArray(state.attempts)
    ? state.attempts.find((a: any) => a?.id === attemptId)
    : undefined;
  const q = getBankIndex(bank).questions.get(questionId);

  if (attempt) {
    attempt.correct = correct;
    attempt.manual = true;
  } else if (q) {
    const answer = exam.answers?.[questionId] ?? (q.type === 'multiple' ? [] : '');
    recordAttempt(state, q, answer, correct, {
      id: attemptId,
      examId: exam.id,
      mode: 'exam',
      manual: true,
      at: Math.min(now, exam.endsAt ?? now),
      durationMs: exam.questionTimes?.[questionId] ?? 0,
      uncertain: exam.uncertainIds?.includes(questionId),
    });
  }

  state.mistakes = { ...(state.mistakes ?? {}) };
  if (correct === false) {
    const existing = state.mistakes[questionId];
    if (prevCorrect !== false) {
      state.mistakes[questionId] = {
        firstAt: existing?.firstAt ?? now,
        lastAt: now,
        wrongCount: (existing?.wrongCount ?? 0) + 1,
        resolved: false,
      };
    } else if (existing) {
      state.mistakes[questionId] = { ...existing, lastAt: now, resolved: false };
    }
  } else if (prevCorrect === false) {
    const existing = state.mistakes[questionId];
    if (existing && (existing.wrongCount ?? 0) <= 1) {
      state.mistakes[questionId] = { ...existing, resolved: true };
    }
  }

  return exam;
}
