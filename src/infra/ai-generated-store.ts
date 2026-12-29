import { appBaseURL } from './app-base';
import { validateAndNormalizeAiQuestion, type AiGeneratedQuestion } from '@/domain/ai-prompts';

const MAX_TEMP_QUESTIONS = 20;

export function getTempAiQuestionsStorageKey(): string {
  return 'zhixing-ai-generated:' + appBaseURL().pathname;
}

/**
 * Load temporarily generated or single-imported AI questions from isolated localStorage.
 * Strictly separate from `zhixing-study:*`, `sync.ts`, and all backup formats.
 */
export function loadTempAiQuestions(): AiGeneratedQuestion[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(getTempAiQuestionsStorageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: AiGeneratedQuestion[] = [];
    for (const item of parsed.slice(0, MAX_TEMP_QUESTIONS)) {
      const origin = item?.origin === 'temp-import' ? 'temp-import' : 'ai-generated';
      const normalized = validateAndNormalizeAiQuestion(item, {
        subjectName: typeof item?.subjectName === 'string' ? item.subjectName : undefined,
        chapterName: typeof item?.chapterName === 'string' ? item.chapterName : undefined,
        origin,
      });
      if (normalized.question) {
        if (typeof item?.id === 'string' && item.id.trim()) {
          normalized.question.id = item.id.trim();
        }
        if (typeof item?.createdAt === 'number' && Number.isFinite(item.createdAt)) {
          normalized.question.createdAt = item.createdAt;
        }
        out.push(normalized.question);
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function saveTempAiQuestions(items: AiGeneratedQuestion[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const trimmed = items.slice(0, MAX_TEMP_QUESTIONS);
    if (!trimmed.length) {
      localStorage.removeItem(getTempAiQuestionsStorageKey());
      return;
    }
    localStorage.setItem(getTempAiQuestionsStorageKey(), JSON.stringify(trimmed));
  } catch {
    /* ignore storage quota errors */
  }
}

export function clearTempAiQuestions(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(getTempAiQuestionsStorageKey());
  } catch {
    /* ignore */
  }
}
