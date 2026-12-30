// Lightweight session-only registry of questions that currently have an AI thread.
// Kept in a small module so lazy-loaded views can check thread existence without
// importing the full AiAssistantPanel chunk.

const activeThreadQuestionIds = new Set<string>();

export function markAiThread(questionId: string): void {
  if (questionId) activeThreadQuestionIds.add(questionId);
}

export function unmarkAiThread(questionId: string): void {
  if (questionId) activeThreadQuestionIds.delete(questionId);
}

export function hasAiThreadForQuestion(questionId: string): boolean {
  return Boolean(questionId) && activeThreadQuestionIds.has(questionId);
}
