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

export interface SubjectMeta {
  id: string;
  name: string;
  description?: string;
  symbol?: string;
  accentRole?: string;
  capabilities?: string[];
  chapters: Array<{ id: string; name: string; parentId?: string; children?: any[] }>;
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

export function topLevelChapters(subject: SubjectMeta | undefined | null) {
  return subject?.chapters?.filter(ch => !ch.parentId) ?? [];
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
