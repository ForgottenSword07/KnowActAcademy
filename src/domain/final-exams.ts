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
}

export type RawFinalExamPaper = Omit<FinalExamPaperMeta, 'school'> & {
  school?: string;
};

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

export const FINAL_EXAM_SCHOOL_STORAGE_KEY = 'zhixing.final-exams.school.v1';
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
    return {
      ...paper,
      school,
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

export function resolveInitialSchool(
  schools: FinalExamSchool[],
  defaultSchool: string,
  querySchool?: string | null,
  savedSchool?: string | null,
): string {
  const validIds = new Set(schools.map(s => s.id));
  for (const candidate of [querySchool, savedSchool, defaultSchool]) {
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
  return [...new Set(scope.map(p => p.year))].sort().reverse();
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
    .sort(
      (a, b) =>
        b.year.localeCompare(a.year) ||
        a.subject.localeCompare(b.subject) ||
        a.term.localeCompare(b.term) ||
        a.version.localeCompare(b.version),
    );
}

export function formatPaperTitle(paper: FinalExamPaperMeta, subjectLabels: Record<string, string>): string {
  return [
    subjectLabels[paper.subject] || paper.subject,
    paper.year,
    TERM_LABELS[paper.term],
    paper.version && `${paper.version} 卷`,
  ]
    .filter(Boolean)
    .join(' · ');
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
