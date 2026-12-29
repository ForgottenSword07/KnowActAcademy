import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_FINAL_EXAM_SCHOOL,
  RESERVED_FINAL_EXAM_SCHOOLS,
  filterPapers,
  formatPaperTitle,
  formatSchoolSubtitle,
  getAvailableSubjects,
  getAvailableYears,
  normalizeFinalExamCatalog,
  resolveInitialSchool,
} from '../src/domain/final-exams.ts';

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
