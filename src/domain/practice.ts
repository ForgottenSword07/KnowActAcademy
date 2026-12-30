import {
  DEFAULT_TEXTBOOK_ID,
  changeScope,
  chapterTextbookId,
  chaptersForTextbook,
  createPractice,
  descendants,
  filterPracticeStatus,
  filterQuestions,
  getBankIndex,
  resolveActiveTextbookId,
  resolveSubjectTextbooks,
  shuffle,
  topLevelChapters,
} from '@/domain/bank';

export type PracticeOrder = 'sequential' | 'random';
export type PracticeView = 'questions' | 'chapters';
export type PracticeStatusFilter = '' | 'unseen' | 'unmastered' | 'fragile';

export const PRACTICE_BATCH_PRESETS = [5, 10, 20, 30, 0] as const;
export const PRACTICE_PAGE_SIZE = 12;

export const QUESTION_TYPE_LABELS: Record<string, string> = {
  single: '单选题',
  multiple: '多选题',
  boolean: '判断题',
  judge: '判断题',
  fill: '填空题',
  solution: '解答题',
};

export interface ChapterNode {
  id: string;
  name: string;
  parentId?: string | null;
}

export interface PracticeScope {
  subjectId: string;
  textbookId?: string;
  chapterIds: string[];
  type?: string;
  search?: string;
  status?: PracticeStatusFilter;
  excludedIds?: string[];
}

export interface PracticeResponse {
  answer: string | string[];
  graded: boolean;
  correct: boolean | null;
  uncertain?: boolean;
  unanswered?: boolean;
}

export interface PracticeBatch {
  number: number;
  size: number;
  rest: string[];
}

export interface PracticeSessionScope extends PracticeScope {
  order: PracticeOrder;
  batchSize: number;
  origin?: 'practice' | 'compose';
  timeLimitMinutes?: number;
  aiDisabled?: boolean;
}

export interface PracticeSession {
  id: string;
  questionIds: string[];
  index: number;
  mode: 'sequential' | 'random' | 'explicit';
  responses: Record<string, PracticeResponse>;
  startedAt: number;
  questionStartedAt: number | null;
  questionTimes: Record<string, number>;
  batch?: PracticeBatch;
  scope?: PracticeSessionScope;
  title?: string;
}

export interface PracticeSessionSummary {
  total: number;
  correct: number;
  wrong: number;
  answered: number;
  unanswered: number;
  accuracy: number | null;
  unansweredIndices: number[];
  wrongIndices: number[];
}

export type PracticeRouteDepth = 'root' | 'subject' | 'textbook' | 'chapter' | 'question';

export interface ParsedPracticeQuery {
  subjectId: string;
  textbookId: string;
  focusedChapterId: string;
  sectionId: string;
  focusedQuestionId: string;
  routeDepth: PracticeRouteDepth;
  chapterIds: string[];
  count: number;
  order: PracticeOrder;
  view: PracticeView;
  page: number;
  type: string;
  status: PracticeStatusFilter;
  search: string;
  explicitIds: string[];
  sessionRequested: boolean;
  randomSessionRequested: boolean;
}

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    if (!raw || seen.has(raw)) continue;
    seen.add(raw);
    out.push(raw);
  }
  return out;
}

function hasAncestorSelected(
  byId: Map<string, ChapterNode>,
  selectedSet: Set<string>,
  id: string,
): boolean {
  let parentId = byId.get(id)?.parentId ?? null;
  const visited = new Set<string>();
  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    if (selectedSet.has(parentId)) return true;
    parentId = byId.get(parentId)?.parentId ?? null;
  }
  return false;
}

function ancestorChain(byId: Map<string, ChapterNode>, id: string): string[] {
  const chain: string[] = [];
  let parentId = byId.get(id)?.parentId ?? null;
  const visited = new Set<string>();
  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    chain.push(parentId);
    parentId = byId.get(parentId)?.parentId ?? null;
  }
  return chain;
}

export function normalizeSelectedChapters(chapters: ChapterNode[], rawIds: string[]): string[] {
  const byId = new Map(chapters.map(c => [c.id, c]));
  const valid = uniqueStrings(rawIds.filter(id => byId.has(id)));
  const selectedSet = new Set(valid);
  return valid.filter(id => !hasAncestorSelected(byId, selectedSet, id));
}

export function chapterSelectionState(
  chapters: ChapterNode[],
  selectedIds: string[],
  chapterId: string,
): 'checked' | 'indeterminate' | 'unchecked' {
  const byId = new Map(chapters.map(c => [c.id, c]));
  const normalized = normalizeSelectedChapters(chapters, selectedIds);
  const selectedSet = new Set(normalized);
  if (selectedSet.has(chapterId) || hasAncestorSelected(byId, selectedSet, chapterId)) {
    return 'checked';
  }
  const childIds = descendants(chapters, chapterId);
  for (const cid of childIds) {
    if (selectedSet.has(cid)) return 'indeterminate';
  }
  return 'unchecked';
}

export function toggleChapterSelection(
  chapters: ChapterNode[],
  currentIds: string[],
  targetId: string,
): string[] {
  const byId = new Map(chapters.map(c => [c.id, c]));
  if (!byId.has(targetId)) return normalizeSelectedChapters(chapters, currentIds);

  const normalized = normalizeSelectedChapters(chapters, currentIds);
  const selectedSet = new Set(normalized);

  // Case 1: directly selected -> remove it
  if (selectedSet.has(targetId)) {
    return normalized.filter(id => id !== targetId);
  }

  // Case 2: inherited check via ancestor -> expand ancestors down to targetId, excluding targetId
  const ancestors = ancestorChain(byId, targetId);
  const selectedAncestorIdx = ancestors.findIndex(id => selectedSet.has(id));
  if (selectedAncestorIdx >= 0) {
    const selectedAncestorId = ancestors[selectedAncestorIdx];
    selectedSet.delete(selectedAncestorId);
    // Walk top-down from selectedAncestorId down to targetId's parent
    const pathDown = [selectedAncestorId, ...ancestors.slice(0, selectedAncestorIdx).reverse()];
    let excludedBranch = targetId;
    for (let i = pathDown.length - 1; i >= 0; i--) {
      const parent = pathDown[i];
      for (const ch of chapters) {
        if (ch.parentId === parent && ch.id !== excludedBranch) {
          selectedSet.add(ch.id);
        }
      }
      excludedBranch = parent;
    }
    return normalizeSelectedChapters(chapters, [...selectedSet]);
  }

  // Case 3: unchecked or indeterminate -> select targetId and clear its descendants
  const updated = new Set<string>(changeScope(chapters, normalized, targetId, true));

  // Collapse upward if all direct children of a parent are now selected
  let parentId = byId.get(targetId)?.parentId ?? null;
  const visited = new Set<string>();
  while (parentId && !visited.has(parentId)) {
    visited.add(parentId);
    const directChildren = chapters.filter(c => c.parentId === parentId);
    if (directChildren.length > 0 && directChildren.every(c => updated.has(c.id))) {
      for (const c of directChildren) updated.delete(c.id);
      updated.add(parentId);
      parentId = byId.get(parentId)?.parentId ?? null;
    } else {
      break;
    }
  }

  return normalizeSelectedChapters(chapters, [...updated]);
}

export function resolvePracticePool(
  bank: any,
  state: any,
  scope: PracticeScope,
  options?: { applyExclusions?: boolean },
): any[] {
  if (!bank?.questions?.length) return [];
  if (!scope.chapterIds.length) return [];
  const filtered = filterQuestions(
    bank,
    {
      subjectId: scope.subjectId,
      chapters: scope.chapterIds.map(chapterId => ({ subjectId: scope.subjectId, chapterId })),
      type: scope.type || '',
      search: scope.search || '',
    },
    state,
  );
  const byStatus = filterPracticeStatus(bank, filtered, scope.status || '', state);
  if (options?.applyExclusions === false || !scope.excludedIds?.length) {
    return byStatus;
  }
  const excludedSet = new Set(scope.excludedIds);
  return byStatus.filter((q: any) => !excludedSet.has(q.id));
}

export function isRandomPracticeSession(
  session: Pick<PracticeSession, 'mode' | 'scope'> | null | undefined,
): boolean {
  return Boolean(session && (session.mode === 'random' || session.scope?.order === 'random'));
}

/**
 * Build the next shuffled cycle for an infinite random session.
 * Avoids placing the previous question first when the pool has another option.
 */
export function nextInfiniteRandomCycle(
  poolIds: string[],
  previousId?: string,
  random: () => number = Math.random,
): string[] {
  const unique = uniqueStrings(poolIds);
  if (unique.length <= 1) return unique;
  const ordered = shuffle(unique, random);
  if (previousId && ordered[0] === previousId) {
    const swapIndex = ordered.findIndex(id => id !== previousId);
    if (swapIndex > 0) {
      [ordered[0], ordered[swapIndex]] = [ordered[swapIndex], ordered[0]];
    }
  }
  return ordered;
}

export function buildPracticeSession(
  poolIds: string[],
  options: {
    order: PracticeOrder;
    batchSize: number;
    mode?: 'sequential' | 'random' | 'explicit';
    scope?: PracticeSessionScope;
    title?: string;
    random?: () => number;
  },
): PracticeSession | null {
  const unique = uniqueStrings(poolIds);
  if (!unique.length) return null;

  const ordered = options.order === 'random' ? shuffle(unique, options.random) : unique;
  const rawSize = Number(options.batchSize);
  const size = Number.isSafeInteger(rawSize) && rawSize > 0 ? rawSize : 0;

  let questionIds: string[];
  let batch: PracticeBatch | undefined;
  if (size > 0) {
    questionIds = ordered.slice(0, size);
    const rest = ordered.slice(size);
    batch = { number: 1, size, rest };
  } else {
    questionIds = ordered;
  }

  const mode: PracticeSession['mode'] = options.mode ?? options.order;
  const base = createPractice(questionIds, mode);
  return {
    ...base,
    mode,
    responses: {},
    ...(batch ? { batch } : {}),
    ...(options.scope
      ? {
          scope: {
            ...options.scope,
            chapterIds: [...options.scope.chapterIds],
            ...(options.scope.excludedIds ? { excludedIds: [...options.scope.excludedIds] } : {}),
          },
        }
      : {}),
    ...(options.title ? { title: options.title } : {}),
  };
}

export function swapPracticeBatch(
  session: PracticeSession,
  fullPoolIds: string[],
  random: () => number = Math.random,
): { session: PracticeSession; changed: boolean; wrapped: boolean; message: string } {
  const pool = uniqueStrings(fullPoolIds);
  if (!pool.length) {
    return { session, changed: false, wrapped: false, message: '当前范围暂无可切换的题目' };
  }

  const rawBatchSize = session.batch?.size ?? session.scope?.batchSize ?? 0;
  const batchSize = Number.isSafeInteger(rawBatchSize) && rawBatchSize > 0 ? rawBatchSize : 0;
  const isRandom = session.mode === 'random' || session.scope?.order === 'random';
  const nextNumber = (session.batch?.number ?? 1) + 1;
  const currentSet = new Set(session.questionIds);
  const poolSet = new Set(pool);

  if (batchSize > 0) {
    const remaining = uniqueStrings(
      (session.batch?.rest ?? []).filter(id => poolSet.has(id) && !currentSet.has(id)),
    );

    let nextIds: string[];
    let nextRest: string[];
    let wrapped = false;

    if (remaining.length >= batchSize) {
      nextIds = remaining.slice(0, batchSize);
      nextRest = remaining.slice(batchSize);
    } else if (remaining.length > 0 && !isRandom) {
      nextIds = remaining;
      nextRest = [];
    } else if (remaining.length > 0 && isRandom) {
      const remainingSet = new Set(remaining);
      const targetSize = Math.min(batchSize, pool.length);
      const fresh = shuffle(
        pool.filter(id => !remainingSet.has(id) && !currentSet.has(id)),
        random,
      );
      const picked = [...remaining, ...fresh.slice(0, Math.max(0, targetSize - remaining.length))];
      if (picked.length < targetSize) {
        const pickedSet = new Set(picked);
        const overlap = shuffle(
          pool.filter(id => !pickedSet.has(id)),
          random,
        );
        picked.push(...overlap.slice(0, targetSize - picked.length));
      }
      const pickedSet = new Set(picked);
      nextIds = picked;
      nextRest = shuffle(pool.filter(id => !pickedSet.has(id)), random);
      wrapped = true;
    } else {
      if (!isRandom) {
        if (
          pool.length <= batchSize &&
          pool.length === session.questionIds.length &&
          pool.every((id, i) => id === session.questionIds[i])
        ) {
          return {
            session,
            changed: false,
            wrapped: false,
            message: `当前范围共 ${pool.length} 题，已全部在本组中`,
          };
        }
        nextIds = pool.slice(0, batchSize);
        nextRest = pool.slice(batchSize);
        wrapped = true;
      } else {
        if (pool.length <= 1) {
          return {
            session,
            changed: false,
            wrapped: false,
            message: '当前范围仅 1 题，无法切换新题',
          };
        }
        const fresh = shuffle(pool.filter(id => !currentSet.has(id)), random);
        const overlap = shuffle(pool.filter(id => currentSet.has(id)), random);
        const combined = [...fresh, ...overlap];
        nextIds = combined.slice(0, batchSize);
        nextRest = combined.slice(batchSize);
        wrapped = true;
      }
    }

    const nextIdSet = new Set(nextIds);
    const cleanRest = nextRest.filter(id => !nextIdSet.has(id));
    const base = createPractice(nextIds, session.mode);
    const nextSession: PracticeSession = {
      ...base,
      mode: session.mode,
      responses: {},
      batch: { number: nextNumber, size: batchSize, rest: cleanRest },
      ...(session.scope
        ? {
            scope: {
              ...session.scope,
              chapterIds: [...session.scope.chapterIds],
              ...(session.scope.excludedIds ? { excludedIds: [...session.scope.excludedIds] } : {}),
            },
          }
        : {}),
      ...(session.title ? { title: session.title } : {}),
    };
    return {
      session: nextSession,
      changed: true,
      wrapped,
      message: isRandom
        ? `已换一组（${nextIds.length} 题）`
        : wrapped
          ? `已开启新一轮第 ${nextNumber} 组（${nextIds.length} 题）`
          : `已切换到第 ${nextNumber} 组（${nextIds.length} 题）`,
    };
  }

  // Full-pool mode (batchSize === 0)
  if (isRandom && pool.length > 1) {
    const nextIds = shuffle(pool, random);
    const base = createPractice(nextIds, session.mode);
    const nextSession: PracticeSession = {
      ...base,
      mode: session.mode,
      responses: {},
      ...(session.scope
        ? {
            scope: {
              ...session.scope,
              chapterIds: [...session.scope.chapterIds],
              ...(session.scope.excludedIds ? { excludedIds: [...session.scope.excludedIds] } : {}),
            },
          }
        : {}),
      ...(session.title ? { title: session.title } : {}),
    };
    return {
      session: nextSession,
      changed: true,
      wrapped: true,
      message: '已重新随机打乱本组题目',
    };
  }

  return {
    session,
    changed: false,
    wrapped: false,
    message: `当前范围共 ${pool.length} 题，已全部在本组中`,
  };
}

export function isValidPracticeSession(session: any, bank: any): session is PracticeSession {
  if (!session || typeof session !== 'object' || Array.isArray(session)) return false;
  if (!Array.isArray(session.questionIds) || !session.questionIds.length) return false;
  const questionMap = getBankIndex(bank).questions;
  const seen = new Set<string>();
  for (const id of session.questionIds) {
    if (typeof id !== 'string' || seen.has(id) || !questionMap.has(id)) return false;
    seen.add(id);
  }
  if (!Number.isInteger(session.index) || session.index < 0 || session.index >= session.questionIds.length) {
    return false;
  }
  if (!session.responses || typeof session.responses !== 'object' || Array.isArray(session.responses)) {
    return false;
  }
  if (session.batch !== undefined) {
    if (!session.batch || typeof session.batch !== 'object' || Array.isArray(session.batch)) return false;
    if (!Number.isSafeInteger(session.batch.size) || session.batch.size <= 0) return false;
    if (!Array.isArray(session.batch.rest)) return false;
    const allIds = new Set<string>(seen);
    for (const id of session.batch.rest) {
      if (typeof id !== 'string' || allIds.has(id) || !questionMap.has(id)) return false;
      allIds.add(id);
    }
  }
  return true;
}

export function markQuestionUnanswered(
  session: PracticeSession,
  questionId: string,
  draftAnswer?: string | string[],
): PracticeSession {
  const existing = session.responses[questionId];
  if (existing?.graded && typeof existing.correct === 'boolean') {
    return session;
  }
  const nextResponse: PracticeResponse = {
    ...(existing ?? { answer: '', graded: false, correct: null }),
    answer: draftAnswer !== undefined ? draftAnswer : existing?.answer ?? '',
    graded: existing?.graded ?? false,
    correct: null,
    unanswered: true,
  };
  return {
    ...session,
    responses: {
      ...session.responses,
      [questionId]: nextResponse,
    },
  };
}

export function summarizePracticeSession(session: PracticeSession, _bank?: any): PracticeSessionSummary {
  let correct = 0;
  let wrong = 0;
  const unansweredIndices: number[] = [];
  const wrongIndices: number[] = [];

  session.questionIds.forEach((id, idx) => {
    const r = session.responses[id];
    if (r?.graded && r.correct === true) {
      correct += 1;
    } else if (r?.graded && r.correct === false) {
      wrong += 1;
      wrongIndices.push(idx);
    } else {
      unansweredIndices.push(idx);
    }
  });

  const total = session.questionIds.length;
  const answered = correct + wrong;
  const unanswered = total - answered;
  const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : null;

  return {
    total,
    correct,
    wrong,
    answered,
    unanswered,
    accuracy,
    unansweredIndices,
    wrongIndices,
  };
}

function safeDecodeSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function parsePracticeRoute(
  path: string,
  query: URLSearchParams,
  bank: any,
  fallbackSubjectId: string,
  studySettings?: { textbooks?: Record<string, string>; school?: string } | null,
): ParsedPracticeQuery {
  const subjects: any[] = bank?.subjects ?? [];
  const rawSegments = String(path || '/practice')
    .replace(/^\/practice\/?/, '')
    .split('/')
    .filter(Boolean)
    .map(safeDecodeSegment);
  const [segSubject, segTextbook, segChapter, segQuestion] = rawSegments;

  const requestedSubject = segSubject || query.get('subject') || '';
  const validSubject =
    subjects.find(s => s.id === requestedSubject) ??
    subjects.find(s => s.id === fallbackSubjectId) ??
    subjects[0];
  const subjectId = validSubject?.id || '';
  const allSubjectChapters: ChapterNode[] = validSubject?.chapters ?? [];
  const subjectChapterMap = new Map(allSubjectChapters.map((c: any) => [c.id, c]));
  const textbooks = resolveSubjectTextbooks(validSubject);
  const validTextbookIds = new Set(textbooks.map(tb => tb.id));

  let textbookId =
    segTextbook && validTextbookIds.has(segTextbook)
      ? segTextbook
      : query.get('textbook') && validTextbookIds.has(query.get('textbook')!)
        ? query.get('textbook')!
        : resolveActiveTextbookId(validSubject, studySettings?.textbooks, studySettings?.school);

  const questionMap = bank?.questions?.length ? getBankIndex(bank).questions : null;
  let focusedChapterId = '';
  let sectionId = '';
  let focusedQuestionId = '';

  const rootChapterOf = (chapterId: string): string => {
    let current = subjectChapterMap.get(chapterId);
    const visited = new Set<string>();
    while (current?.parentId && subjectChapterMap.has(current.parentId) && !visited.has(current.id)) {
      visited.add(current.id);
      current = subjectChapterMap.get(current.parentId);
    }
    return current?.id || chapterId;
  };

  if (segChapter && subjectChapterMap.has(segChapter)) {
    const chObj: any = subjectChapterMap.get(segChapter);
    const rootId = rootChapterOf(segChapter);
    focusedChapterId = rootId;
    if (rootId !== segChapter) {
      const directChild = subjectChapterMap.get(segChapter);
      if (directChild?.parentId === rootId) sectionId = segChapter;
    } else {
      const querySection = query.get('section') || '';
      if (querySection && subjectChapterMap.has(querySection)) {
        const sectionObj = subjectChapterMap.get(querySection);
        if (sectionObj?.parentId === focusedChapterId) sectionId = querySection;
      }
    }
    const chTb = chapterTextbookId(chObj);
    if (validTextbookIds.has(chTb)) {
      textbookId = chTb;
    }
  }

  if (segQuestion && questionMap?.has(segQuestion)) {
    const qObj = questionMap.get(segQuestion);
    if (!subjectId || qObj.subjectId === subjectId) {
      focusedQuestionId = segQuestion;
      if (!focusedChapterId || !subjectChapterMap.has(focusedChapterId)) {
        const qChapter = subjectChapterMap.get(qObj.chapterId);
        focusedChapterId = rootChapterOf(qObj.chapterId);
        if (qObj.chapterId !== focusedChapterId && sectionId !== qObj.chapterId) {
          const directChild = qChapter?.parentId === focusedChapterId ? qObj.chapterId : '';
          if (directChild) sectionId = directChild;
        }
      }
      const qTb = qObj.textbookId || chapterTextbookId(subjectChapterMap.get(qObj.chapterId) as any);
      if (validTextbookIds.has(qTb)) {
        textbookId = qTb;
      }
    }
  }

  const routeDepth: PracticeRouteDepth = focusedQuestionId
    ? 'question'
    : focusedChapterId
      ? 'chapter'
      : segTextbook && validTextbookIds.has(segTextbook)
        ? 'textbook'
        : segSubject && subjects.some(s => s.id === segSubject)
          ? 'subject'
          : 'root';

  const textbookChapters = chaptersForTextbook(validSubject, textbookId);
  const topChapterIds = topLevelChapters(validSubject, textbookId).map(c => c.id);
  const hasExplicitChapterParam =
    query.has('chapter') || query.has('chapters') || query.has('scopeChapter');
  let chapterIds: string[];
  if (focusedChapterId) {
    chapterIds = [sectionId || focusedChapterId];
  } else if (query.get('chapters') === 'none') {
    chapterIds = [];
  } else if (hasExplicitChapterParam) {
    const rawChapterIds: string[] = [];
    const singleChapter = query.get('chapter');
    if (singleChapter) rawChapterIds.push(singleChapter);
    const multiChapters = query.get('chapters');
    if (multiChapters) {
      rawChapterIds.push(...multiChapters.split(',').map(s => s.trim()).filter(Boolean));
    }
    for (const encoded of query.getAll('scopeChapter')) {
      try {
        const parsed = JSON.parse(encoded);
        if (Array.isArray(parsed) && parsed.length === 2 && parsed[0] === subjectId && typeof parsed[1] === 'string') {
          rawChapterIds.push(parsed[1]);
        }
      } catch {
        /* Ignore malformed legacy scopeChapter param */
      }
    }
    // Scope to current textbook chapters; fall back to all subject chapters if an old deep link pointed to another textbook
    const scopedMatches = normalizeSelectedChapters(textbookChapters, rawChapterIds);
    chapterIds = scopedMatches.length > 0 ? scopedMatches : normalizeSelectedChapters(allSubjectChapters, rawChapterIds);
  } else {
    chapterIds = topChapterIds;
  }

  const countParam = query.get('count') ?? query.get('batch');
  let count = 10;
  if (countParam !== null && countParam !== '') {
    const parsedCount = Number(countParam);
    if (Number.isSafeInteger(parsedCount) && parsedCount >= 0) {
      count = parsedCount;
    }
  }

  const order: PracticeOrder = query.get('order') === 'random' ? 'random' : 'sequential';
  const view: PracticeView = query.get('view') === 'chapters' ? 'chapters' : 'questions';

  const pageParam = Number(query.get('page'));
  const page = Number.isSafeInteger(pageParam) && pageParam >= 1 ? pageParam : 1;

  const type = query.get('type') || '';
  const rawStatus = query.get('status') || '';
  const status: PracticeStatusFilter =
    rawStatus === 'unseen' || rawStatus === 'unmastered' || rawStatus === 'fragile' ? rawStatus : '';
  const search = query.get('q') || '';

  const idsParam = query.get('ids') || '';
  const explicitIds = uniqueStrings(
    idsParam
      .split(',')
      .map(s => s.trim())
      .filter(id => id && (!questionMap || questionMap.has(id))),
  );

  const sessionParam = query.get('session') || '';
  const sessionRequested = sessionParam === '1';
  const randomSessionRequested = sessionParam === 'random';

  return {
    subjectId,
    textbookId: textbookId || DEFAULT_TEXTBOOK_ID,
    focusedChapterId,
    sectionId,
    focusedQuestionId,
    routeDepth,
    chapterIds,
    count,
    order,
    view,
    page,
    type,
    status,
    search,
    explicitIds,
    sessionRequested,
    randomSessionRequested,
  };
}

export function parsePracticeQuery(
  query: URLSearchParams,
  bank: any,
  fallbackSubjectId: string,
): ParsedPracticeQuery {
  return parsePracticeRoute('/practice', query, bank, fallbackSubjectId);
}

export interface PracticePathParams {
  subjectId?: string;
  textbookId?: string;
  focusedChapterId?: string;
  sectionId?: string;
  focusedQuestionId?: string;
  chapterIds?: string[];
  allTopChapterIds?: string[];
  count?: number;
  order?: PracticeOrder;
  view?: PracticeView;
  page?: number;
  type?: string;
  status?: PracticeStatusFilter;
  search?: string;
}

export function buildPracticePath(params: PracticePathParams): string {
  const segments = ['practice'];
  if (params.subjectId) {
    segments.push(encodeURIComponent(params.subjectId));
    const tb = params.textbookId || (params.focusedChapterId || params.focusedQuestionId ? DEFAULT_TEXTBOOK_ID : '');
    if (tb) {
      segments.push(encodeURIComponent(tb));
      if (params.focusedChapterId) {
        const chapterSegment = params.focusedQuestionId && params.sectionId
          ? params.sectionId
          : params.focusedChapterId;
        segments.push(encodeURIComponent(chapterSegment));
        if (params.focusedQuestionId) {
          segments.push(encodeURIComponent(params.focusedQuestionId));
        }
      }
    }
  }
  const sp = new URLSearchParams();
  if (params.focusedChapterId && params.sectionId && !params.focusedQuestionId) {
    sp.set('section', params.sectionId);
  }
  if (!params.focusedChapterId && params.chapterIds !== undefined) {
    const allIds = params.allTopChapterIds ?? [];
    const selectedSet = new Set(params.chapterIds);
    const isAllSelected =
      allIds.length > 0 &&
      params.chapterIds.length === allIds.length &&
      allIds.every(id => selectedSet.has(id));
    if (params.chapterIds.length === 0) {
      sp.set('chapters', 'none');
    } else if (!isAllSelected) {
      if (params.chapterIds.length === 1) {
        sp.set('chapter', params.chapterIds[0]);
      } else {
        sp.set('chapters', params.chapterIds.join(','));
      }
    }
  }
  if (params.count !== undefined && params.count !== 10) {
    sp.set('count', String(params.count));
  }
  if (params.order === 'random') {
    sp.set('order', 'random');
  }
  if (params.view === 'chapters') {
    sp.set('view', 'chapters');
  }
  if (params.page !== undefined && params.page > 1) {
    sp.set('page', String(params.page));
  }
  if (params.type) sp.set('type', params.type);
  if (params.status) sp.set('status', params.status);
  if (params.search) sp.set('q', params.search);
  const qs = sp.toString();
  const base = `#/${segments.join('/')}`;
  return qs ? `${base}?${qs}` : base;
}

export function toggleTextbookChapters(
  allSubjectChapters: ChapterNode[],
  selectedIds: string[],
  textbookTopChapterIds: string[],
): string[] {
  if (!textbookTopChapterIds.length) return normalizeSelectedChapters(allSubjectChapters, selectedIds);
  const tbSet = new Set(textbookTopChapterIds);
  const tbDescendants = new Set<string>(textbookTopChapterIds);
  for (const topId of textbookTopChapterIds) {
    for (const childId of descendants(allSubjectChapters, topId)) {
      tbDescendants.add(childId);
    }
  }
  const allChecked = textbookTopChapterIds.every(
    id => chapterSelectionState(allSubjectChapters, selectedIds, id) === 'checked',
  );
  const others = selectedIds.filter(id => !tbDescendants.has(id));
  if (allChecked) {
    return normalizeSelectedChapters(allSubjectChapters, others);
  }
  return normalizeSelectedChapters(allSubjectChapters, [...others, ...tbSet]);
}

export function buildComposeHash(params: {
  subjectId?: string;
  chapterIds?: string[];
  allTopChapterIds?: string[];
  count?: number;
  order?: PracticeOrder;
  page?: number;
  type?: string;
  status?: PracticeStatusFilter;
  search?: string;
  timeLimitMinutes?: number | null;
  aiDisabled?: boolean;
}): string {
  const sp = new URLSearchParams();
  if (params.subjectId) sp.set('subject', params.subjectId);
  if (params.chapterIds !== undefined) {
    const allIds = params.allTopChapterIds ?? [];
    const selectedSet = new Set(params.chapterIds);
    const isAllSelected =
      allIds.length > 0 &&
      params.chapterIds.length === allIds.length &&
      allIds.every(id => selectedSet.has(id));
    if (params.chapterIds.length === 0) {
      sp.set('chapters', 'none');
    } else if (!isAllSelected) {
      if (params.chapterIds.length === 1) {
        sp.set('chapter', params.chapterIds[0]);
      } else {
        sp.set('chapters', params.chapterIds.join(','));
      }
    }
  }
  if (params.count !== undefined && params.count !== 10) {
    sp.set('count', String(params.count));
  }
  if (params.order === 'random') {
    sp.set('order', 'random');
  }
  if (params.page !== undefined && params.page > 1) {
    sp.set('page', String(params.page));
  }
  if (params.type) sp.set('type', params.type);
  if (params.status) sp.set('status', params.status);
  if (params.search) sp.set('q', params.search);
  if (typeof params.timeLimitMinutes === 'number' && Number.isInteger(params.timeLimitMinutes) && params.timeLimitMinutes > 0) {
    sp.set('minutes', String(params.timeLimitMinutes));
  }
  if (params.aiDisabled) sp.set('ai', 'off');
  const qs = sp.toString();
  return qs ? `#/compose?${qs}` : '#/compose';
}

export function buildPracticeHubHash(params: PracticePathParams): string {
  if (params.textbookId || params.focusedChapterId || params.focusedQuestionId) {
    return buildPracticePath(params);
  }
  const sp = new URLSearchParams();
  if (params.subjectId) sp.set('subject', params.subjectId);
  if (params.chapterIds !== undefined) {
    const allIds = params.allTopChapterIds ?? [];
    const selectedSet = new Set(params.chapterIds);
    const isAllSelected =
      allIds.length > 0 &&
      params.chapterIds.length === allIds.length &&
      allIds.every(id => selectedSet.has(id));
    if (params.chapterIds.length === 0) {
      sp.set('chapters', 'none');
    } else if (!isAllSelected) {
      if (params.chapterIds.length === 1) {
        sp.set('chapter', params.chapterIds[0]);
      } else {
        sp.set('chapters', params.chapterIds.join(','));
      }
    }
  }
  if (params.count !== undefined && params.count !== 10) {
    sp.set('count', String(params.count));
  }
  if (params.order === 'random') {
    sp.set('order', 'random');
  }
  if (params.view === 'chapters') {
    sp.set('view', 'chapters');
  }
  if (params.page !== undefined && params.page > 1) {
    sp.set('page', String(params.page));
  }
  if (params.type) sp.set('type', params.type);
  if (params.status) sp.set('status', params.status);
  if (params.search) sp.set('q', params.search);
  const qs = sp.toString();
  return qs ? `#/practice?${qs}` : '#/practice';
}
