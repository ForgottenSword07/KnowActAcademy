export interface FinalExamSchool {
  id: string;
  name: string;
  shortName?: string;
}

export interface FinalExamPaperMeta {
  id: string;
  school: string;
  subject: string;
  year: string;
  term: string;
  version: string;
  parts: Record<string, number>;
  revision: string;
  questionCount?: number;
  title?: string;
}

export type RawFinalExamPaper = Omit<FinalExamPaperMeta, 'school' | 'parts'> & {
  school?: string;
  parts?: Record<string, number>;
};

export type FinalExamQuestionType = 'single' | 'multiple' | 'boolean' | 'fill' | 'solution';

export interface FinalExamQuestionOption {
  id: string;
  text: string;
}

export interface FinalExamQuestion {
  id: string;
  type: FinalExamQuestionType;
  stem: string;
  options: FinalExamQuestionOption[];
  answer: string | string[];
  acceptedAnswers: string[];
  analysis: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  section?: string;
  number?: string;
  score?: number;
  answerVerified?: boolean;
  answerOrigin?: string;
  tags?: string[];
  concepts?: string[];
}

export interface FinalExamQuestionsParseResult {
  questions: FinalExamQuestion[];
  invalidReason?: string;
}

export interface FinalExamQuestionResponse {
  answer: string | string[];
  graded: boolean;
  correct: boolean | null;
  uncertain?: boolean;
  unanswered?: boolean;
  revealed?: boolean;
}

export interface FinalExamProgress {
  revision: string;
  index: number;
  responses: Record<string, FinalExamQuestionResponse>;
  updatedAt: number;
  timeLimitMinutes?: number;
  timeStartedAt?: number;
  aiDisabled?: boolean;
}

export interface FinalExamSummary {
  total: number;
  answered: number;
  correct: number;
  wrong: number;
  unanswered: number;
  accuracy: number | null;
  wrongIndices: number[];
  unansweredIndices: number[];
  hasScores: boolean;
  totalScore: number;
  earnedScore: number;
}

export interface RawFinalExamCatalog {
  format?: string;
  defaultSchool?: string;
  schools?: FinalExamSchool[];
  subjects?: Record<string, string>;
  papers?: RawFinalExamPaper[];
}

export interface NormalizedFinalExamCatalog {
  defaultSchool: string;
  schools: FinalExamSchool[];
  subjects: Record<string, string>;
  papers: FinalExamPaperMeta[];
}

export interface SubjectOption {
  id: string;
  label: string;
  count: number;
}

export interface FinalExamSourceArchive {
  sourceId: string;
  label: string;
  path: string;
  kinds: string[];
}

export const FINAL_EXAM_SCHOOL_STORAGE_KEY = 'zhixing.final-exams.school.v1';
export const FINAL_EXAM_PROGRESS_STORAGE_KEY = 'zhixing.final-exams.progress.v1';
export const MAX_SAVED_FINAL_EXAM_PROGRESS = 50;
export const DEFAULT_FINAL_EXAM_SCHOOL = 'neu';

export const RESERVED_FINAL_EXAM_SCHOOLS: FinalExamSchool[] = [
  { id: 'neu', name: '东北大学', shortName: '东大' },
  { id: 'jnu', name: '暨南大学', shortName: '暨大' },
];

export const DEFAULT_SUBJECT_LABELS: Record<string, string> = {
  calculus: '高等数学（上）',
  linear: '线性代数',
};

export const TERM_LABELS: Record<string, string> = {
  fall: '秋季',
  spring: '春季',
};

export const PART_LABELS: Record<string, string> = {
  paper: '试卷',
  answers: '参考答案',
  solutions: '自编参考答案',
  combined: '题答合订',
};

export function normalizeFinalExamCatalog(raw: RawFinalExamCatalog | null | undefined): NormalizedFinalExamCatalog {
  const defaultSchool =
    typeof raw?.defaultSchool === 'string' && raw.defaultSchool.trim()
      ? raw.defaultSchool.trim()
      : DEFAULT_FINAL_EXAM_SCHOOL;

  const schools: FinalExamSchool[] = [];
  const seenSchools = new Set<string>();
  const sourceSchools =
    Array.isArray(raw?.schools) && raw.schools.length
      ? raw.schools
      : RESERVED_FINAL_EXAM_SCHOOLS;

  for (const item of sourceSchools) {
    if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
    const id = item.id.trim();
    const name = item.name.trim();
    if (!id || !name || seenSchools.has(id)) continue;
    seenSchools.add(id);
    schools.push(
      typeof item.shortName === 'string' && item.shortName.trim()
        ? { id, name, shortName: item.shortName.trim() }
        : { id, name },
    );
  }

  if (!schools.length) {
    for (const item of RESERVED_FINAL_EXAM_SCHOOLS) {
      seenSchools.add(item.id);
      schools.push({ ...item });
    }
  }

  const rawPapers = Array.isArray(raw?.papers) ? raw.papers : [];
  const papers: FinalExamPaperMeta[] = rawPapers.map(paper => {
    const school =
      typeof paper.school === 'string' && paper.school.trim()
        ? paper.school.trim()
        : defaultSchool;
    if (!seenSchools.has(school)) {
      seenSchools.add(school);
      schools.push({ id: school, name: school });
    }
    const parts =
      paper.parts && typeof paper.parts === 'object' && !Array.isArray(paper.parts)
        ? paper.parts
        : {};
    const questionCount =
      typeof paper.questionCount === 'number' &&
      Number.isInteger(paper.questionCount) &&
      paper.questionCount > 0
        ? paper.questionCount
        : undefined;
    const title =
      typeof paper.title === 'string' && paper.title.trim()
        ? paper.title.trim()
        : undefined;
    const { questionCount: _rawQC, title: _rawTitle, ...restPaper } = paper;
    return {
      ...restPaper,
      school,
      parts,
      ...(questionCount !== undefined ? { questionCount } : {}),
      ...(title !== undefined ? { title } : {}),
    };
  });

  const subjects: Record<string, string> = { ...DEFAULT_SUBJECT_LABELS };
  if (raw?.subjects && typeof raw.subjects === 'object') {
    for (const [id, label] of Object.entries(raw.subjects)) {
      if (id.trim() && typeof label === 'string' && label.trim()) {
        subjects[id.trim()] = label.trim();
      }
    }
  }

  const resolvedDefault = seenSchools.has(defaultSchool) ? defaultSchool : schools[0]?.id ?? '';
  return {
    defaultSchool: resolvedDefault,
    schools,
    subjects,
    papers,
  };
}

export function loadSavedExamSchool(): string {
  try {
    return localStorage.getItem(FINAL_EXAM_SCHOOL_STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveExamSchool(schoolId: string): boolean {
  try {
    localStorage.setItem(FINAL_EXAM_SCHOOL_STORAGE_KEY, schoolId);
    return true;
  } catch {
    return false;
  }
}

export function clearSavedExamSchool(): boolean {
  try {
    localStorage.removeItem(FINAL_EXAM_SCHOOL_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function resolveInitialSchool(
  schools: FinalExamSchool[],
  defaultSchool: string,
  querySchool?: string | null,
  savedSchool?: string | null,
  preferredSchool?: string | null,
): string {
  const validIds = new Set(schools.map(s => s.id));
  for (const candidate of [querySchool, savedSchool, preferredSchool, defaultSchool]) {
    const trimmed = candidate?.trim();
    if (trimmed && validIds.has(trimmed)) return trimmed;
  }
  return schools[0]?.id ?? '';
}

export function getSchoolById(schools: FinalExamSchool[], schoolId: string): FinalExamSchool | undefined {
  return schools.find(s => s.id === schoolId);
}

export function getAvailableSubjects(
  papers: FinalExamPaperMeta[],
  subjectLabels: Record<string, string>,
): SubjectOption[] {
  const counts = new Map<string, number>();
  for (const paper of papers) {
    counts.set(paper.subject, (counts.get(paper.subject) ?? 0) + 1);
  }
  const orderedIds: string[] = [];
  for (const id of Object.keys(subjectLabels)) {
    if (counts.has(id)) orderedIds.push(id);
  }
  const extraIds = [...counts.keys()]
    .filter(id => !Object.hasOwn(subjectLabels, id))
    .sort((a, b) => a.localeCompare(b));
  return [...orderedIds, ...extraIds].map(id => ({
    id,
    label: subjectLabels[id] || id,
    count: counts.get(id) ?? 0,
  }));
}

export function getAvailableYears(papers: FinalExamPaperMeta[], subject: string): string[] {
  const scope = subject ? papers.filter(p => p.subject === subject) : papers;
  return [...new Set(scope.map(p => p.year).filter(Boolean))].sort().reverse();
}

export function filterPapers(
  papers: FinalExamPaperMeta[],
  { school, subject, year }: { school?: string; subject?: string; year?: string },
): FinalExamPaperMeta[] {
  return papers
    .filter(
      p =>
        (!school || p.school === school) &&
        (!subject || p.subject === subject) &&
        (!year || p.year === year),
    )
    .sort((a, b) => {
      if (Boolean(a.year) !== Boolean(b.year)) return a.year ? -1 : 1;
      return (
        b.year.localeCompare(a.year) ||
        a.subject.localeCompare(b.subject) ||
        a.term.localeCompare(b.term) ||
        a.version.localeCompare(b.version) ||
        a.id.localeCompare(b.id)
      );
    });
}

export function formatPaperTitle(paper: FinalExamPaperMeta, subjectLabels: Record<string, string>): string {
  if (typeof paper.title === 'string' && paper.title.trim()) {
    return paper.title.trim();
  }
  return [
    subjectLabels[paper.subject] || paper.subject,
    paper.year,
    TERM_LABELS[paper.term],
    paper.version && `${paper.version} 卷`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function isPracticeCapablePaper(paper: FinalExamPaperMeta): boolean {
  return typeof paper.questionCount === 'number' && Number.isInteger(paper.questionCount) && paper.questionCount > 0;
}

export function hasReadableParts(paper: FinalExamPaperMeta): boolean {
  return Object.values(paper.parts ?? {}).some(count => typeof count === 'number' && count > 0);
}

const SOURCE_ID_RE = /^[a-f0-9]{16}$/;
const ARCHIVE_PART_ORDER = ['paper', 'combined', 'answers', 'solutions'] as const;

export function getPageSourcePdfPath(sourceId: string, pageNumber?: number): string {
  const id = String(sourceId ?? '').trim();
  if (!SOURCE_ID_RE.test(id)) return '';
  const suffix =
    typeof pageNumber === 'number' && Number.isInteger(pageNumber) && pageNumber > 0
      ? `#page=${pageNumber}`
      : '';
  return `./final-exam-source/${id}.pdf${suffix}`;
}

export function getPageScanImagePath(sourceId: string, pageNumber: number): string {
  const id = String(sourceId ?? '').trim();
  if (!SOURCE_ID_RE.test(id) || !Number.isInteger(pageNumber) || pageNumber < 1) return '';
  return `./final-exam-source/${id}/${pageNumber}.webp`;
}

export function getPaperSourceArchives(rawBody: unknown): FinalExamSourceArchive[] {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) return [];
  const parts = (rawBody as Record<string, any>).parts;
  if (!parts || typeof parts !== 'object' || Array.isArray(parts)) return [];

  const orderedKeys = [
    ...ARCHIVE_PART_ORDER.filter(k => Object.hasOwn(parts, k)),
    ...Object.keys(parts).filter(k => !(ARCHIVE_PART_ORDER as readonly string[]).includes(k)),
  ];

  const bySource = new Map<string, string[]>();
  for (const kind of orderedKeys) {
    const rawPart = parts[kind];
    const pages = Array.isArray(rawPart) ? rawPart : rawPart?.pages;
    if (!Array.isArray(pages)) continue;
    for (const page of pages) {
      const sourceId = typeof page?.source === 'string' ? page.source.trim() : '';
      if (!SOURCE_ID_RE.test(sourceId)) continue;
      const kinds = bySource.get(sourceId);
      if (!kinds) bySource.set(sourceId, [kind]);
      else if (!kinds.includes(kind)) kinds.push(kind);
    }
  }

  const archives: FinalExamSourceArchive[] = [];
  for (const [sourceId, kinds] of bySource.entries()) {
    const hasCombined = kinds.includes('combined') || (kinds.includes('paper') && kinds.includes('answers'));
    const label = hasCombined
      ? '原档 PDF（含答案）'
      : kinds.includes('answers') && !kinds.includes('paper')
        ? '参考答案原档 PDF'
        : '原档 PDF';
    archives.push({
      sourceId,
      label,
      path: `./final-exam-source/${sourceId}.pdf`,
      kinds,
    });
  }
  return archives;
}

const QUESTION_TYPE_ALIASES: Record<string, FinalExamQuestionType> = {
  single: 'single',
  single_choice: 'single',
  单选题: 'single',
  单选: 'single',
  multiple: 'multiple',
  multiple_choice: 'multiple',
  多选题: 'multiple',
  多选: 'multiple',
  boolean: 'boolean',
  true_false: 'boolean',
  judge: 'boolean',
  判断题: 'boolean',
  fill: 'fill',
  fill_blank: 'fill',
  填空题: 'fill',
  solution: 'solution',
  essay: 'solution',
  solve: 'solution',
  proof: 'solution',
  解答题: 'solution',
  计算题: 'solution',
};

const RESERVED_QUESTION_IDS = new Set(['__proto__', 'constructor', 'prototype']);

function trimStr(value: unknown): string {
  return String(value ?? '').trim();
}

export function normalizeFinalExamQuestions(rawBody: unknown): FinalExamQuestionsParseResult {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { questions: [] };
  }
  const body = rawBody as Record<string, any>;
  const rawList =
    body.questions !== undefined
      ? body.questions
      : body.practice && typeof body.practice === 'object' && !Array.isArray(body.practice)
        ? body.practice.questions
        : undefined;

  if (rawList === undefined || rawList === null) {
    return { questions: [] };
  }
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return { questions: [], invalidReason: '试卷练习题目列表为空或格式无效' };
  }

  const ids = new Set<string>();
  const questions: FinalExamQuestion[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const rawItem = rawList[i];
    const at = `第 ${i + 1} 题`;
    if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
      return { questions: [], invalidReason: `${at}格式无效` };
    }
    const q =
      rawItem.question && typeof rawItem.question === 'object' && !Array.isArray(rawItem.question)
        ? rawItem.question
        : rawItem;

    const id = trimStr(q.id ?? q.question_id);
    if (!id) return { questions: [], invalidReason: `${at}缺少 ID` };
    if (RESERVED_QUESTION_IDS.has(id)) {
      return { questions: [], invalidReason: `${at} ID 使用了保留名称` };
    }
    if (ids.has(id)) {
      return { questions: [], invalidReason: `题目 ID 重复：${id}` };
    }
    ids.add(id);

    const rawType = trimStr(q.type ?? q.question_type);
    const type = QUESTION_TYPE_ALIASES[rawType];
    if (!type) {
      return { questions: [], invalidReason: `${at}题型不支持：${rawType || '未填写'}` };
    }

    const stem = trimStr(q.stem ?? q.title ?? q.content);
    if (!stem) {
      return { questions: [], invalidReason: `${at}缺少题干` };
    }

    const analysis = String(q.analysis ?? q.explanation ?? q.solution ?? '');

    let rawOptions = q.options ?? q.choices ?? [];
    if (!Array.isArray(rawOptions) && rawOptions && typeof rawOptions === 'object') {
      rawOptions = Object.entries(rawOptions).map(([oid, text]) => ({ id: oid, text }));
    }
    if (!Array.isArray(rawOptions)) {
      return { questions: [], invalidReason: `${at}选项格式无效` };
    }

    let options: FinalExamQuestionOption[] = [];
    for (let j = 0; j < rawOptions.length; j++) {
      const o = rawOptions[j];
      if (typeof o === 'string') {
        options.push({ id: String.fromCharCode(65 + j), text: o });
      } else if (o && typeof o === 'object' && !Array.isArray(o)) {
        options.push({
          id: trimStr(o.id ?? o.key ?? String.fromCharCode(65 + j)),
          text: String(o.text ?? o.content ?? o.label ?? ''),
        });
      } else {
        return { questions: [], invalidReason: `${at}选项条目无效` };
      }
    }

    if (type === 'boolean' && options.length === 0) {
      options = [
        { id: 'true', text: '正确' },
        { id: 'false', text: '错误' },
      ];
    }

    if (type === 'single' || type === 'multiple' || type === 'boolean') {
      if (options.length < 2) {
        return { questions: [], invalidReason: `${at}至少需要两个选项` };
      }
      const optionIds = new Set<string>();
      for (const opt of options) {
        if (!opt.id || optionIds.has(opt.id) || !opt.text.trim()) {
          return { questions: [], invalidReason: `${at}选项 ID 重复或选项内容为空` };
        }
        optionIds.add(opt.id);
      }
    }

    const answerVerified = typeof q.answerVerified === 'boolean' ? q.answerVerified : undefined;
    let rawAnswer = q.answer ?? q.correct_answer;
    let answer: string | string[];

    if (type === 'boolean' && typeof rawAnswer === 'boolean') {
      rawAnswer = String(rawAnswer);
    }

    if (type === 'multiple') {
      if (rawAnswer === undefined || rawAnswer === null || rawAnswer === '') {
        return { questions: [], invalidReason: `${at}缺少答案` };
      }
      let values: unknown[];
      if (Array.isArray(rawAnswer)) {
        values = rawAnswer;
      } else {
        const text = trimStr(rawAnswer);
        try {
          const parsed = JSON.parse(text);
          values = Array.isArray(parsed) ? parsed : text.split(/[,，;；\s]+/).filter(Boolean);
        } catch {
          values = text.split(/[,，;；\s]+/).filter(Boolean);
        }
      }
      const normalizedValues = values.map(trimStr);
      const optSet = new Set(options.map(o => o.id));
      if (
        normalizedValues.length === 0 ||
        new Set(normalizedValues).size !== normalizedValues.length ||
        normalizedValues.some(v => !optSet.has(v))
      ) {
        return { questions: [], invalidReason: `${at}答案与选项 ID 不匹配` };
      }
      answer = normalizedValues;
    } else if (type === 'single' || type === 'boolean') {
      if (rawAnswer === undefined || rawAnswer === null || rawAnswer === '') {
        return { questions: [], invalidReason: `${at}缺少答案` };
      }
      const values = (Array.isArray(rawAnswer) ? rawAnswer : [rawAnswer]).map(trimStr);
      const optSet = new Set(options.map(o => o.id));
      if (values.length !== 1 || !optSet.has(values[0])) {
        return { questions: [], invalidReason: `${at}答案与选项 ID 不匹配` };
      }
      answer = values[0];
    } else if (type === 'fill') {
      if (rawAnswer === undefined || rawAnswer === null || rawAnswer === '') {
        return { questions: [], invalidReason: `${at}缺少答案` };
      }
      if (Array.isArray(rawAnswer)) {
        const list = rawAnswer.map(String).filter(s => s.trim().length > 0);
        if (list.length === 0) return { questions: [], invalidReason: `${at}缺少有效答案` };
        answer = list;
      } else {
        const text = String(rawAnswer);
        if (!text.trim()) return { questions: [], invalidReason: `${at}缺少有效答案` };
        answer = text;
      }
    } else {
      // solution
      if (Array.isArray(rawAnswer)) {
        answer = rawAnswer.map(String).join('\n');
      } else if (rawAnswer === undefined || rawAnswer === null) {
        answer = '';
      } else {
        answer = String(rawAnswer);
      }
      if (!answer.trim() && !analysis.trim() && answerVerified !== false) {
        return { questions: [], invalidReason: `${at}解答题缺少参考答案或解析` };
      }
    }

    const acceptedAnswers = Array.isArray(q.acceptedAnswers)
      ? q.acceptedAnswers.map(String).filter((s: string) => s.trim().length > 0)
      : [];

    const difficulty: FinalExamQuestion['difficulty'] =
      q.difficulty === 'easy' || q.difficulty === 'medium' || q.difficulty === 'hard'
        ? q.difficulty
        : undefined;
    const section = typeof q.section === 'string' && q.section.trim() ? q.section.trim() : undefined;
    const number =
      typeof q.number === 'string' && q.number.trim()
        ? q.number.trim()
        : typeof q.number === 'number' && Number.isFinite(q.number)
          ? String(q.number)
          : undefined;
    const score =
      typeof q.score === 'number' && Number.isFinite(q.score) && q.score > 0
        ? q.score
        : undefined;
    const answerOrigin =
      typeof q.answerOrigin === 'string' && q.answerOrigin.trim()
        ? q.answerOrigin.trim()
        : undefined;
    const tags = Array.isArray(q.tags)
      ? q.tags.map(String).filter((s: string) => s.trim().length > 0)
      : undefined;
    const concepts: string[] | undefined = Array.isArray(q.concepts)
      ? [...new Set<string>(q.concepts.map(trimStr).filter(Boolean))]
      : undefined;

    questions.push({
      id,
      type,
      stem,
      options,
      answer,
      acceptedAnswers,
      analysis,
      ...(difficulty ? { difficulty } : {}),
      ...(section ? { section } : {}),
      ...(number ? { number } : {}),
      ...(score !== undefined ? { score } : {}),
      ...(answerVerified !== undefined ? { answerVerified } : {}),
      ...(answerOrigin ? { answerOrigin } : {}),
      ...(tags?.length ? { tags } : {}),
      ...(concepts?.length ? { concepts } : {}),
    });
  }

  return { questions };
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function sanitizeInkSegment(raw: string): string {
  const cleaned = String(raw ?? '')
    .replace(/[^A-Za-z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'x';
}

/**
 * Produces a deterministic ink storage key matching backend Worker `INK_ID_RE`
 * (`/^[A-Za-z0-9._:-]{1,128}$/`, no `..`).
 */
export function finalExamInkId(paperId: string, questionId: string): string {
  const safePaper = sanitizeInkSegment(paperId);
  const safeQuestion = sanitizeInkSegment(questionId);
  const candidate = `fe:${safePaper}:${safeQuestion}`;
  if (candidate.length <= 128 && !candidate.includes('..')) {
    return candidate;
  }
  const digest = fnv1aHex(`${paperId}\0${questionId}`);
  const maxPrefix = 128 - 1 - digest.length;
  return `${candidate.slice(0, maxPrefix).replace(/\.{2,}/g, '_')}-${digest}`;
}

export function summarizeFinalExamProgress(
  questions: FinalExamQuestion[],
  responses: Record<string, FinalExamQuestionResponse | undefined>,
): FinalExamSummary {
  let correct = 0;
  let wrong = 0;
  const wrongIndices: number[] = [];
  const unansweredIndices: number[] = [];
  let hasScores = false;
  let totalScore = 0;
  let earnedScore = 0;

  questions.forEach((q, idx) => {
    if (typeof q.score === 'number' && Number.isFinite(q.score) && q.score > 0) {
      hasScores = true;
      totalScore += q.score;
    }
    const r = responses[q.id];
    if (r?.graded && r.correct === true) {
      correct += 1;
      if (typeof q.score === 'number' && Number.isFinite(q.score) && q.score > 0) {
        earnedScore += q.score;
      }
    } else if (r?.graded && r.correct === false) {
      wrong += 1;
      wrongIndices.push(idx);
    } else {
      unansweredIndices.push(idx);
    }
  });

  const total = questions.length;
  const answered = correct + wrong;
  const unanswered = total - answered;
  const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : null;

  return {
    total,
    answered,
    correct,
    wrong,
    unanswered,
    accuracy,
    wrongIndices,
    unansweredIndices,
    hasScores,
    totalScore: Math.round(totalScore * 100) / 100,
    earnedScore: Math.round(earnedScore * 100) / 100,
  };
}

function readAllProgressMap(): Record<string, FinalExamProgress> {
  try {
    const raw = localStorage.getItem(FINAL_EXAM_PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, FinalExamProgress>;
  } catch {
    return {};
  }
}

function writeAllProgressMap(map: Record<string, FinalExamProgress>): boolean {
  try {
    const entries = Object.entries(map).sort(
      (a, b) => (b[1]?.updatedAt ?? 0) - (a[1]?.updatedAt ?? 0),
    );
    const trimmed = Object.fromEntries(entries.slice(0, MAX_SAVED_FINAL_EXAM_PROGRESS));
    localStorage.setItem(FINAL_EXAM_PROGRESS_STORAGE_KEY, JSON.stringify(trimmed));
    return true;
  } catch {
    return false;
  }
}

export function loadFinalExamProgress(
  paperId: string,
  revision: string,
  validQuestionIds?: string[],
): FinalExamProgress | null {
  if (!paperId) return null;
  const map = readAllProgressMap();
  const saved = map[paperId];
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return null;
  if (saved.revision !== revision) return null;
  const rawResponses =
    saved.responses && typeof saved.responses === 'object' && !Array.isArray(saved.responses)
      ? saved.responses
      : {};
  const validSet = validQuestionIds ? new Set(validQuestionIds) : null;
  const responses: Record<string, FinalExamQuestionResponse> = {};
  for (const [qid, value] of Object.entries(rawResponses)) {
    if (validSet && !validSet.has(qid)) continue;
    if (!value || typeof value !== 'object') continue;
    responses[qid] = value;
  }
  const maxIndex = validQuestionIds ? Math.max(0, validQuestionIds.length - 1) : Number.MAX_SAFE_INTEGER;
  const index =
    Number.isInteger(saved.index) && saved.index >= 0
      ? Math.min(saved.index, maxIndex)
      : 0;
  const updatedAt =
    typeof saved.updatedAt === 'number' && Number.isFinite(saved.updatedAt) ? saved.updatedAt : 0;
  const rawTimeLimit =
    typeof saved.timeLimitMinutes === 'number' && Number.isFinite(saved.timeLimitMinutes)
      ? Math.floor(saved.timeLimitMinutes)
      : undefined;
  const timeLimitMinutes =
    rawTimeLimit !== undefined && rawTimeLimit >= 1 && rawTimeLimit <= 240 ? rawTimeLimit : undefined;
  const timeStartedAt =
    timeLimitMinutes !== undefined
      ? typeof saved.timeStartedAt === 'number' && Number.isFinite(saved.timeStartedAt) && saved.timeStartedAt > 0
        ? saved.timeStartedAt
        : updatedAt || Date.now()
      : undefined;
  return {
    revision: saved.revision,
    index,
    responses,
    updatedAt,
    ...(timeLimitMinutes !== undefined
      ? { timeLimitMinutes, timeStartedAt: timeStartedAt as number }
      : {}),
    ...(saved.aiDisabled === true ? { aiDisabled: true } : {}),
  };
}

export function saveFinalExamProgress(paperId: string, progress: FinalExamProgress): boolean {
  if (!paperId) return false;
  const map = readAllProgressMap();
  map[paperId] = {
    ...progress,
    updatedAt: Number.isFinite(progress.updatedAt) ? progress.updatedAt : Date.now(),
  };
  return writeAllProgressMap(map);
}

export function clearFinalExamProgress(paperId: string): boolean {
  if (!paperId) return false;
  const map = readAllProgressMap();
  if (!(paperId in map)) return true;
  delete map[paperId];
  return writeAllProgressMap(map);
}

export function formatSchoolSubtitle(
  school: FinalExamSchool | undefined,
  subjects: SubjectOption[],
  paperCount: number,
): string {
  if (!school) return '各高校历年期末试卷（按需加载）';
  if (paperCount === 0) return `${school.name} · 期末试卷（暂未收录）`;
  const subjectText = subjects.map(s => s.label).join('、');
  return subjectText
    ? `${school.name} · ${subjectText}期末试卷（共 ${paperCount} 套，按需加载）`
    : `${school.name} · 期末试卷（共 ${paperCount} 套，按需加载）`;
}
