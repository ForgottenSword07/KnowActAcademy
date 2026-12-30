export {
  getBankIndex,
  normalizeBank,
  emptyBank,
  emptyState,
  upgradeBundledBank,
  stats,
  dayKey,
  textOnly,
  shuffle,
  createExam,
  createPractice,
  filterQuestions,
  finishExam,
  examQuestions,
  hasResponse,
  recordAttempt,
  judge,
  isScorable,
  validateBackup,
  BACKUP_FORMAT,
  BANK_FORMAT,
  VERSION,
} from '@legacy/core.mjs';
export { getAttemptIndex } from '@legacy/attempt-index.mjs';
export { pauseExamQuestion } from '@legacy/exam-timing.mjs';
export { changeScope, descendants } from '@legacy/preparation-scope.mjs';
export { questionExcerpt, highlightedText } from '@legacy/question-discovery.mjs';
export { filterPracticeStatus } from '@legacy/study-planning.mjs';
export { spacedReview } from '@legacy/study.mjs';
export { questionCounts, questionCountDescription } from '@legacy/question-counts.mjs';
export { dailyTarget } from '@legacy/daily-target.mjs';
export {
  COMPACT_BACKUP_FORMAT,
  PROGRESS_BACKUP_FORMAT,
  MAX_BACKUP_BYTES,
  createBackup,
} from '@legacy/backup-codec.mjs';

export const DEFAULT_TEXTBOOK_ID = 'default';

export interface TextbookMeta {
  id: string;
  name: string;
  shortName?: string;
  school?: string;
  description?: string;
  isDefault?: boolean;
}

export interface ChapterMeta {
  id: string;
  name: string;
  parentId?: string | null;
  textbookId?: string;
  questionCount?: number;
  documentId?: string;
  children?: ChapterMeta[];
}

export interface SubjectMeta {
  id: string;
  name: string;
  description?: string;
  symbol?: string;
  accentRole?: string;
  capabilities?: string[];
  textbooks?: TextbookMeta[];
  chapters: ChapterMeta[];
}

/**
 * Metadata-driven subject symbol resolution.
 * Prefers `subject.symbol` from course-pack / bank metadata, falling back to first glyph.
 */
export function subjectSymbol(subject: Partial<SubjectMeta> | undefined | null): string {
  if (!subject) return '•';
  if (typeof subject.symbol === 'string' && subject.symbol.trim()) {
    return subject.symbol.trim();
  }
  const fallback: Record<string, string> = {
    calculus: '∫',
    linear: 'A',
    chemistry: 'C',
    probability: 'P',
  };
  return (subject.id && fallback[subject.id]) || subject.name?.slice(0, 1) || '•';
}

const DEFAULT_SUBJECT_TEXTBOOKS: Record<string, TextbookMeta> = {
  calculus: { id: DEFAULT_TEXTBOOK_ID, name: 'NEUMath', school: 'neu', isDefault: true },
  linear: { id: DEFAULT_TEXTBOOK_ID, name: 'NEUMath', school: 'neu', isDefault: true },
  chemistry: { id: DEFAULT_TEXTBOOK_ID, name: '普通化学原理', isDefault: true },
};

export function resolveSubjectTextbooks(subject: SubjectMeta | undefined | null): TextbookMeta[] {
  const list = Array.isArray(subject?.textbooks)
    ? subject!.textbooks.filter(tb => tb && typeof tb.id === 'string' && tb.id.trim() && typeof tb.name === 'string' && tb.name.trim())
    : [];
  if (list.length > 0) return list;
  const fallback = subject?.id ? DEFAULT_SUBJECT_TEXTBOOKS[subject.id] : undefined;
  return [fallback ? { ...fallback } : { id: DEFAULT_TEXTBOOK_ID, name: '默认', isDefault: true }];
}

export function hasMultipleTextbooks(subject: SubjectMeta | undefined | null): boolean {
  return resolveSubjectTextbooks(subject).length > 1;
}

export function resolveActiveTextbookId(
  subject: SubjectMeta | undefined | null,
  preferredBySubject?: Record<string, string>,
  school?: string,
): string {
  const textbooks = resolveSubjectTextbooks(subject);
  const validIds = new Set(textbooks.map(tb => tb.id));
  const preferred = subject?.id ? preferredBySubject?.[subject.id] : undefined;
  if (preferred && validIds.has(preferred)) return preferred;
  const normalizedSchool = typeof school === 'string' ? school.trim() : '';
  if (normalizedSchool) {
    const matchedSchool = textbooks.find(tb => tb.school === normalizedSchool);
    if (matchedSchool) return matchedSchool.id;
  }
  const explicitDefault = textbooks.find(tb => tb.isDefault);
  if (explicitDefault) return explicitDefault.id;
  return textbooks[0]?.id ?? DEFAULT_TEXTBOOK_ID;
}

export function chapterTextbookId(chapter: { textbookId?: string } | undefined | null): string {
  return chapter?.textbookId && chapter.textbookId.trim() ? chapter.textbookId.trim() : DEFAULT_TEXTBOOK_ID;
}

export function chaptersForTextbook(
  subject: SubjectMeta | undefined | null,
  textbookId?: string,
): ChapterMeta[] {
  const chapters = subject?.chapters ?? [];
  if (!textbookId || !hasMultipleTextbooks(subject)) return chapters;
  return chapters.filter(ch => chapterTextbookId(ch) === textbookId);
}

export function topLevelChapters(subject: SubjectMeta | undefined | null, textbookId?: string) {
  return chaptersForTextbook(subject, textbookId).filter(ch => !ch.parentId);
}

export function questionTextbookId(question: any, bankIndex?: any): string {
  if (typeof question?.textbookId === 'string' && question.textbookId.trim()) {
    return question.textbookId.trim();
  }
  const chapter = bankIndex?.chapters?.get(question?.subjectId)?.get(question?.chapterId);
  return chapterTextbookId(chapter);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
