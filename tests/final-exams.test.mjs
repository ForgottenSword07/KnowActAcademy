import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_FINAL_EXAM_SCHOOL,
  FINAL_EXAM_PROGRESS_STORAGE_KEY,
  FINAL_EXAM_SCHOOL_STORAGE_KEY,
  RESERVED_FINAL_EXAM_SCHOOLS,
  clearFinalExamProgress,
  clearSavedExamSchool,
  filterPapers,
  finalExamInkId,
  formatPaperTitle,
  formatSchoolSubtitle,
  getAvailableSubjects,
  getAvailableYears,
  getPageScanImagePath,
  getPageSourcePdfPath,
  getPaperSourceArchives,
  hasReadableParts,
  isPracticeCapablePaper,
  loadFinalExamProgress,
  loadSavedExamSchool,
  normalizeFinalExamCatalog,
  normalizeFinalExamQuestions,
  resolveInitialSchool,
  saveExamSchool,
  saveFinalExamProgress,
  summarizeFinalExamProgress,
} from '../src/domain/final-exams.ts';
import {
  BUILTIN_SCHOOLS,
  getSchoolLabel,
  mergeSchoolOptions,
  normalizeSchoolPreference,
} from '../src/domain/schools.ts';
import {
  GPA_POLICY_STORAGE_KEY,
  clearSavedGpaPolicy,
  isSupportedGpaPolicy,
  loadGpaPolicy,
  loadSavedGpaPolicy,
  resolveInitialGpaPolicy,
  saveGpaPolicy,
} from '../src/domain/gpa.ts';
import { isScorable, judge } from '../dist/core.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('reserved school fallback stays in sync with data/final-exam-schools.json', () => {
  const registry = JSON.parse(fs.readFileSync(path.join(rootDir, 'data/final-exam-schools.json'), 'utf8'));
  assert.equal(registry.format, 'zhixing.final-exam-schools.v1');
  assert.equal(DEFAULT_FINAL_EXAM_SCHOOL, registry.defaultSchool);
  assert.deepEqual(
    RESERVED_FINAL_EXAM_SCHOOLS,
    registry.schools.map(({ id, name, shortName }) => (shortName ? { id, name, shortName } : { id, name })),
  );
});

test('normalizeFinalExamCatalog handles legacy catalogs without school metadata', () => {
  const legacy = {
    format: 'zhixing.final-exams.v1',
    papers: [
      { id: 'calculus-2024-2025-a', subject: 'calculus', year: '2024-2025', term: 'fall', version: 'A', parts: { paper: 3 }, revision: '0123456789abcdef' },
      { id: 'linear-2024-2025-fall', subject: 'linear', year: '2024-2025', term: 'fall', version: 'B', parts: { paper: 2, answers: 4 }, revision: 'fedcba9876543210' },
    ],
  };

  const normalized = normalizeFinalExamCatalog(legacy);
  assert.equal(normalized.defaultSchool, 'neu');
  assert.deepEqual(normalized.schools.map(s => s.id), ['neu', 'jnu']);
  assert.ok(normalized.papers.every(p => p.school === 'neu'));
  assert.equal(normalized.subjects.calculus, '高等数学（上）');
  assert.equal(normalized.subjects.linear, '线性代数');
});

test('normalizeFinalExamCatalog supports dynamic schools, custom subjects, and auto-discovery', () => {
  const catalog = normalizeFinalExamCatalog({
    format: 'zhixing.final-exams.v1',
    defaultSchool: 'jnu',
    schools: [
      { id: 'neu', name: '东北大学', shortName: '东大' },
      { id: 'jnu', name: '暨南大学', shortName: '暨大' },
      { id: 'thu', name: '清华大学' },
    ],
    subjects: {
      physics: '大学物理',
    },
    papers: [
      { id: 'jnu-physics-2024-2025-fall', school: 'jnu', subject: 'physics', year: '2024-2025', term: 'fall', version: 'A', parts: { paper: 4 }, revision: 'aaaaaaaaaaaaaaaa' },
      { id: 'extra-calculus-2023-2024', school: 'extra', subject: 'calculus', year: '2023-2024', term: '', version: '', parts: { combined: 5 }, revision: 'bbbbbbbbbbbbbbbb' },
    ],
  });

  assert.equal(catalog.defaultSchool, 'jnu');
  assert.deepEqual(catalog.schools.map(s => s.id), ['neu', 'jnu', 'thu', 'extra']);
  assert.equal(catalog.schools.find(s => s.id === 'extra')?.name, 'extra');
  assert.equal(catalog.subjects.physics, '大学物理');
  assert.equal(catalog.subjects.calculus, '高等数学（上）');
});

test('resolveInitialSchool respects priority order and falls back on invalid ids', () => {
  const schools = [
    { id: 'neu', name: '东北大学' },
    { id: 'jnu', name: '暨南大学' },
  ];
  assert.equal(resolveInitialSchool(schools, 'neu', 'jnu', 'neu'), 'jnu');
  assert.equal(resolveInitialSchool(schools, 'neu', 'invalid', 'jnu'), 'jnu');
  assert.equal(resolveInitialSchool(schools, 'neu', '', 'invalid'), 'neu');
  assert.equal(resolveInitialSchool(schools, 'missing', null, null), 'neu');
  assert.equal(resolveInitialSchool([], 'neu', 'jnu', 'neu'), '');
});

test('subject/year extraction, filtering, title and subtitle formatting', () => {
  const catalog = normalizeFinalExamCatalog({
    defaultSchool: 'neu',
    schools: [
      { id: 'neu', name: '东北大学' },
      { id: 'jnu', name: '暨南大学' },
    ],
    subjects: {
      calculus: '高等数学（上）',
      linear: '线性代数',
      physics: '大学物理',
    },
    papers: [
      { id: 'linear-2023-2024-fall', school: 'neu', subject: 'linear', year: '2023-2024', term: 'fall', version: 'B', parts: { paper: 2 }, revision: '1111111111111111' },
      { id: 'calculus-2024-2025-a', school: 'neu', subject: 'calculus', year: '2024-2025', term: 'fall', version: 'A', parts: { paper: 3 }, revision: '2222222222222222' },
      { id: 'physics-2024-2025-spring', school: 'neu', subject: 'physics', year: '2024-2025', term: 'spring', version: '', parts: { paper: 2 }, revision: '3333333333333333' },
      { id: 'unknown-2022-2023', school: 'neu', subject: 'chem', year: '2022-2023', term: '', version: '', parts: { combined: 4 }, revision: '4444444444444444' },
    ],
  });

  const neuSubjects = getAvailableSubjects(catalog.papers, catalog.subjects);
  assert.deepEqual(
    neuSubjects.map(s => s.id),
    ['calculus', 'linear', 'physics', 'chem'],
  );
  assert.deepEqual(getAvailableYears(catalog.papers, ''), ['2024-2025', '2023-2024', '2022-2023']);
  assert.deepEqual(getAvailableYears(catalog.papers, 'linear'), ['2023-2024']);

  const filtered = filterPapers(catalog.papers, { school: 'neu', year: '2024-2025' });
  assert.deepEqual(filtered.map(p => p.id), ['calculus-2024-2025-a', 'physics-2024-2025-spring']);

  assert.equal(formatPaperTitle(filtered[0], catalog.subjects), '高等数学（上） · 2024-2025 · 秋季 · A 卷');
  assert.equal(
    formatSchoolSubtitle(catalog.schools[0], neuSubjects, catalog.papers.length),
    '东北大学 · 高等数学（上）、线性代数、大学物理、chem期末试卷（共 4 套，按需加载）',
  );
  assert.equal(
    formatSchoolSubtitle(catalog.schools[1], [], 0),
    '暨南大学 · 期末试卷（暂未收录）',
  );
});

test('normalizeFinalExamCatalog handles practice-capable and hybrid paper metadata', () => {
  const catalog = normalizeFinalExamCatalog({
    format: 'zhixing.final-exams.v1',
    defaultSchool: 'neu',
    schools: [{ id: 'neu', name: '东北大学' }],
    papers: [
      {
        id: 'calculus-2025-2026-fall-a',
        school: 'neu',
        subject: 'calculus',
        year: '2025-2026',
        term: 'fall',
        version: 'A',
        parts: { paper: 2 },
        questionCount: 12,
        title: '高等数学（上）· 2025-2026 秋 A 卷（精选）',
        revision: '1111111111111111',
      },
      {
        id: 'linear-2025-2026-fall',
        school: 'neu',
        subject: 'linear',
        year: '2025-2026',
        term: 'fall',
        version: '',
        questionCount: 5,
        revision: '2222222222222222',
      },
      {
        id: 'linear-2024-2025-fall',
        school: 'neu',
        subject: 'linear',
        year: '2024-2025',
        term: 'fall',
        version: 'B',
        parts: { paper: 2, answers: 4 },
        questionCount: 0,
        revision: '3333333333333333',
      },
    ],
  });

  const [hybrid, standalone, readerOnly] = catalog.papers;
  assert.equal(isPracticeCapablePaper(hybrid), true);
  assert.equal(hasReadableParts(hybrid), true);
  assert.equal(formatPaperTitle(hybrid, catalog.subjects), '高等数学（上）· 2025-2026 秋 A 卷（精选）');

  assert.equal(isPracticeCapablePaper(standalone), true);
  assert.equal(hasReadableParts(standalone), false);
  assert.deepEqual(standalone.parts, {});

  assert.equal(isPracticeCapablePaper(readerOnly), false);
  assert.equal(hasReadableParts(readerOnly), true);
  assert.equal(readerOnly.questionCount, undefined);
});

test('normalizeFinalExamQuestions supports all 5 types and integrates with core judge/isScorable', () => {
  const parsed = normalizeFinalExamQuestions({
    id: 'neu-calculus-2025-2026-fall',
    questions: [
      {
        id: 'q1',
        type: '单选题',
        section: '一、选择题',
        number: 1,
        score: 4,
        stem: '1 + 1 = ?',
        options: ['1', '2', '3', '4'],
        answer: 'B',
        analysis: '基础加法',
      },
      {
        id: 'q2',
        type: 'multiple',
        section: '一、选择题',
        number: '2',
        score: 4,
        stem: '选出偶数',
        options: [
          { id: 'A', text: '1' },
          { id: 'B', text: '2' },
          { id: 'C', text: '4' },
        ],
        answer: 'B, C',
      },
      {
        id: 'q3',
        type: 'judge',
        stem: '0 是偶数',
        answer: true,
        analysis: '正确',
      },
      {
        id: 'q4',
        type: 'fill',
        score: 5,
        stem: '求 $2^3$',
        answer: '8',
        acceptedAnswers: ['8.0'],
      },
      {
        id: 'q5',
        type: 'solve',
        score: 10,
        stem: '计算极限',
        analysis: '用等价无穷小得到 1',
        answerOrigin: 'ai',
      },
    ],
  });

  assert.equal(parsed.invalidReason, undefined);
  assert.equal(parsed.questions.length, 5);

  const [single, multiple, boolQ, fill, solution] = parsed.questions;
  assert.equal(single.type, 'single');
  assert.equal(single.number, '1');
  assert.equal(single.score, 4);
  assert.deepEqual(single.acceptedAnswers, []);
  assert.equal(judge(single, 'B'), true);
  assert.equal(judge(single, 'A'), false);

  assert.equal(multiple.type, 'multiple');
  assert.equal(judge(multiple, ['C', 'B']), true);
  assert.equal(judge(multiple, ['B']), false);

  assert.equal(boolQ.type, 'boolean');
  assert.deepEqual(boolQ.options, [
    { id: 'true', text: '正确' },
    { id: 'false', text: '错误' },
  ]);
  assert.equal(judge(boolQ, 'true'), true);
  assert.equal(judge(boolQ, 'false'), false);

  assert.equal(fill.type, 'fill');
  assert.equal(judge(fill, '8'), true);
  assert.equal(judge(fill, '8.0'), true);
  assert.equal(judge(fill, '9'), false);

  assert.equal(solution.type, 'solution');
  assert.equal(isScorable(solution), true);
  assert.equal(judge(solution, '1'), null);
  assert.equal(solution.answerOrigin, 'ai');
});

test('normalizeFinalExamQuestions fails closed on invalid payloads', () => {
  assert.deepEqual(normalizeFinalExamQuestions({ id: 'p', parts: { paper: [] } }), { questions: [] });

  const cases = [
    { questions: [] },
    { questions: [{ id: '__proto__', type: 'fill', stem: 'x', answer: '1' }] },
    {
      questions: [
        { id: 'dup', type: 'fill', stem: 'x', answer: '1' },
        { id: 'dup', type: 'fill', stem: 'y', answer: '2' },
      ],
    },
    { questions: [{ id: 'q1', type: 'single', stem: '', options: ['a', 'b'], answer: 'A' }] },
    { questions: [{ id: 'q1', type: 'single', stem: 'x', options: ['a', 'b'], answer: 'Z' }] },
    { questions: [{ id: 'q1', type: 'multiple', stem: 'x', options: ['a', 'b'], answer: ['A', 'A'] }] },
    { questions: [{ id: 'q1', type: 'fill', stem: 'x', answer: '   ' }] },
    { questions: [{ id: 'q1', type: 'solution', stem: 'x', answer: '', analysis: '' }] },
  ];

  for (const payload of cases) {
    const res = normalizeFinalExamQuestions(payload);
    assert.deepEqual(res.questions, []);
    assert.ok(res.invalidReason, `expected invalidReason for ${JSON.stringify(payload)}`);
  }
});

test('finalExamInkId always satisfies backend worker INK_ID_RE', () => {
  const INK_ID_RE = /^[A-Za-z0-9._:-]{1,128}$/;
  const samples = [
    ['calculus-2025-2026-fall', 'q1'],
    ['jnu-高数..2025', '第三题/../1'],
    ['p'.repeat(90), 'q'.repeat(90)],
  ];
  for (const [paperId, qid] of samples) {
    const id = finalExamInkId(paperId, qid);
    assert.match(id, INK_ID_RE);
    assert.equal(id.includes('..'), false);
    assert.equal(id, finalExamInkId(paperId, qid));
  }
  assert.notEqual(
    finalExamInkId('p'.repeat(90), 'a'.repeat(90)),
    finalExamInkId('p'.repeat(90), 'b'.repeat(90)),
  );
});

test('isolated final-exam progress store and summary calculation work with revision invalidation', () => {
  const store = new Map();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: key => store.delete(key),
    clear: () => store.clear(),
    key: i => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };

  try {
    const questions = normalizeFinalExamQuestions({
      questions: [
        { id: 'q1', type: 'fill', stem: '1', answer: '1', score: 4 },
        { id: 'q2', type: 'fill', stem: '2', answer: '2', score: 6 },
        { id: 'q3', type: 'fill', stem: '3', answer: '3', score: 10 },
      ],
    }).questions;

    const responses = {
      q1: { answer: '1', graded: true, correct: true },
      q2: { answer: '0', graded: true, correct: false },
    };

    const summary = summarizeFinalExamProgress(questions, responses);
    assert.equal(summary.total, 3);
    assert.equal(summary.answered, 2);
    assert.equal(summary.correct, 1);
    assert.equal(summary.wrong, 1);
    assert.equal(summary.unanswered, 1);
    assert.equal(summary.accuracy, 50);
    assert.deepEqual(summary.wrongIndices, [1]);
    assert.deepEqual(summary.unansweredIndices, [2]);
    assert.equal(summary.hasScores, true);
    assert.equal(summary.earnedScore, 4);
    assert.equal(summary.totalScore, 20);

    assert.equal(
      saveFinalExamProgress('paper-a', {
        revision: 'rev1',
        index: 5,
        responses: { ...responses, stale: { answer: 'x', graded: true, correct: true } },
        updatedAt: 100,
      }),
      true,
    );
    assert.ok(store.has(FINAL_EXAM_PROGRESS_STORAGE_KEY));

    const loaded = loadFinalExamProgress('paper-a', 'rev1', ['q1', 'q2', 'q3']);
    assert.equal(loaded?.index, 2);
    assert.deepEqual(Object.keys(loaded?.responses ?? {}), ['q1', 'q2']);

    // Stale revision is ignored
    assert.equal(loadFinalExamProgress('paper-a', 'rev2', ['q1', 'q2', 'q3']), null);

    // Time-limit and AI-disable settings round-trip with isolated progress
    assert.equal(
      saveFinalExamProgress('paper-settings', {
        revision: 'rev1',
        index: 1,
        responses,
        updatedAt: 200,
        timeLimitMinutes: 45,
        timeStartedAt: 150,
        aiDisabled: true,
      }),
      true,
    );
    const settings = loadFinalExamProgress('paper-settings', 'rev1', ['q1', 'q2', 'q3']);
    assert.equal(settings?.timeLimitMinutes, 45);
    assert.equal(settings?.timeStartedAt, 150);
    assert.equal(settings?.aiDisabled, true);

    assert.equal(
      saveFinalExamProgress('paper-invalid-time', {
        revision: 'rev1',
        index: 0,
        responses: {},
        updatedAt: 300,
        timeLimitMinutes: 999,
        timeStartedAt: 250,
      }),
      true,
    );
    const invalidTime = loadFinalExamProgress('paper-invalid-time', 'rev1', ['q1']);
    assert.equal(invalidTime?.timeLimitMinutes, undefined);
    assert.equal(invalidTime?.timeStartedAt, undefined);
    assert.equal(invalidTime?.aiDisabled, undefined);

    // Clear removes paper entry
    assert.equal(clearFinalExamProgress('paper-a'), true);
    assert.equal(loadFinalExamProgress('paper-a', 'rev1', ['q1', 'q2', 'q3']), null);
  } finally {
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  }
});

test('school preference helpers stay in sync and resolve priority across final-exams and GPA', () => {
  const registry = JSON.parse(fs.readFileSync(path.join(rootDir, 'data/final-exam-schools.json'), 'utf8'));
  assert.deepEqual(BUILTIN_SCHOOLS, RESERVED_FINAL_EXAM_SCHOOLS);
  assert.deepEqual(
    BUILTIN_SCHOOLS,
    registry.schools.map(({ id, name, shortName }) => (shortName ? { id, name, shortName } : { id, name })),
  );

  assert.equal(normalizeSchoolPreference('  jnu '), 'jnu');
  assert.equal(normalizeSchoolPreference('NEU'), '');
  assert.equal(normalizeSchoolPreference('../bad'), '');
  assert.equal(getSchoolLabel(''), '通用');
  assert.equal(getSchoolLabel('jnu'), '暨南大学');
  assert.equal(getSchoolLabel('thu'), 'thu');
  assert.deepEqual(
    mergeSchoolOptions(BUILTIN_SCHOOLS, [
      { id: 'jnu', name: 'Duplicate' },
      { id: 'thu', name: '清华大学' },
    ]).map(s => s.id),
    ['neu', 'jnu', 'thu'],
  );

  const schools = [
    { id: 'neu', name: '东北大学' },
    { id: 'jnu', name: '暨南大学' },
  ];
  // Priority: querySchool > savedSchool > preferredSchool > defaultSchool > first school
  assert.equal(resolveInitialSchool(schools, 'neu', 'jnu', 'neu', 'neu'), 'jnu');
  assert.equal(resolveInitialSchool(schools, 'neu', '', 'jnu', 'neu'), 'jnu');
  assert.equal(resolveInitialSchool(schools, 'neu', '', '', 'jnu'), 'jnu');
  assert.equal(resolveInitialSchool(schools, 'neu', '', '', 'unknown'), 'neu');
  assert.equal(resolveInitialSchool(schools, 'missing', '', '', ''), 'neu');

  assert.equal(isSupportedGpaPolicy('neu'), true);
  assert.equal(isSupportedGpaPolicy('jnu'), true);
  assert.equal(isSupportedGpaPolicy('thu'), false);
  assert.equal(resolveInitialGpaPolicy('jnu', 'neu'), 'jnu');
  assert.equal(resolveInitialGpaPolicy('', 'jnu'), 'jnu');
  assert.equal(resolveInitialGpaPolicy('', 'thu'), 'neu');
  assert.equal(resolveInitialGpaPolicy('', ''), 'neu');

  const store = new Map();
  const prevStorage = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, val) => store.set(key, String(val)),
    removeItem: key => store.delete(key),
    clear: () => store.clear(),
    key: i => [...store.keys()][i] ?? null,
    get length() {
      return store.size;
    },
  };

  try {
    assert.equal(saveExamSchool('jnu'), true);
    assert.equal(loadSavedExamSchool(), 'jnu');
    assert.equal(clearSavedExamSchool(), true);
    assert.equal(store.has(FINAL_EXAM_SCHOOL_STORAGE_KEY), false);

    assert.equal(loadGpaPolicy('jnu'), 'jnu');
    assert.equal(saveGpaPolicy('neu'), true);
    assert.equal(loadSavedGpaPolicy(), 'neu');
    assert.equal(loadGpaPolicy('jnu'), 'neu');
    assert.equal(clearSavedGpaPolicy(), true);
    assert.equal(store.has(GPA_POLICY_STORAGE_KEY), false);
    assert.equal(loadGpaPolicy('jnu'), 'jnu');
  } finally {
    if (prevStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prevStorage;
  }
});

test('getPaperSourceArchives extracts deduplicated original PDF links and handles undated papers', () => {
  const combinedArchives = getPaperSourceArchives({
    id: 'jnu-calculus-2010-2011-a',
    parts: {
      combined: [
        { source: '1111222233334444', number: 1 },
        { source: '1111222233334444', number: 2 },
      ],
    },
  });
  assert.deepEqual(combinedArchives, [
    {
      sourceId: '1111222233334444',
      label: '原档 PDF（含答案）',
      path: './final-exam-source/1111222233334444.pdf',
      kinds: ['combined'],
    },
  ]);

  const splitSamePdf = getPaperSourceArchives({
    id: 'calculus-2003-2004',
    parts: {
      paper: [{ source: 'aaaabbbbccccdddd', number: 1 }],
      answers: [{ source: 'aaaabbbbccccdddd', number: 3 }],
    },
  });
  assert.deepEqual(splitSamePdf, [
    {
      sourceId: 'aaaabbbbccccdddd',
      label: '原档 PDF（含答案）',
      path: './final-exam-source/aaaabbbbccccdddd.pdf',
      kinds: ['paper', 'answers'],
    },
  ]);

  const separatePdfs = getPaperSourceArchives({
    id: 'calculus-2024-2025-b',
    parts: {
      paper: [{ source: '1234567890abcdef', number: 1 }],
      answers: [{ source: 'fedcba0987654321', number: 1 }],
    },
  });
  assert.deepEqual(
    separatePdfs.map(a => [a.sourceId, a.label, a.path]),
    [
      ['1234567890abcdef', '原档 PDF', './final-exam-source/1234567890abcdef.pdf'],
      ['fedcba0987654321', '参考答案原档 PDF', './final-exam-source/fedcba0987654321.pdf'],
    ],
  );

  assert.equal(getPageSourcePdfPath('1234567890abcdef', 3), './final-exam-source/1234567890abcdef.pdf#page=3');
  assert.equal(getPageSourcePdfPath('bad-id', 1), '');
  assert.equal(getPageScanImagePath('1234567890abcdef', 2), './final-exam-source/1234567890abcdef/2.webp');
  assert.equal(getPageScanImagePath('1234567890abcdef', 0), '');

  const catalog = normalizeFinalExamCatalog({
    schools: [{ id: 'jnu', name: '暨南大学' }],
    papers: [
      { id: 'jnu-calculus-selftest-2', school: 'jnu', subject: 'calculus', year: '', term: '', version: '', parts: { combined: 6 }, revision: '2222222222222222' },
      { id: 'jnu-calculus-2010-2011-a', school: 'jnu', subject: 'calculus', year: '2010-2011', term: '', version: 'A', parts: { combined: 5 }, revision: '1111111111111111' },
      { id: 'jnu-calculus-selftest-1', school: 'jnu', subject: 'calculus', year: '', term: '', version: '', parts: { paper: 2, answers: 4 }, revision: '3333333333333333' },
    ],
  });
  assert.deepEqual(getAvailableYears(catalog.papers, 'calculus'), ['2010-2011']);
  assert.deepEqual(
    filterPapers(catalog.papers, { school: 'jnu' }).map(p => p.id),
    ['jnu-calculus-2010-2011-a', 'jnu-calculus-selftest-1', 'jnu-calculus-selftest-2'],
  );
});
