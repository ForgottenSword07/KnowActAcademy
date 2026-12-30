import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(rootDir, 'src');
const distDir = path.join(rootDir, 'dist');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const target = path.join(srcDir, specifier.slice(2));
      for (const candidate of [target, `${target}.ts`, `${target}.tsx`, `${target}.mjs`]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
    }
    if (specifier.startsWith('@legacy/')) {
      const target = path.join(distDir, specifier.slice(8));
      if (fs.existsSync(target) && fs.statSync(target).isFile()) {
        return { url: pathToFileURL(target).href, shortCircuit: true };
      }
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const base = path.resolve(parentDir, specifier);
      if (!path.extname(base)) {
        for (const ext of ['.ts', '.tsx', '.mjs', '.js']) {
          if (fs.existsSync(base + ext)) {
            return { url: pathToFileURL(base + ext).href, shortCircuit: true };
          }
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const core = await import('../dist/core.mjs');
const prefs = await import('../dist/preferences.mjs');
const bankDomain = await import('@/domain/bank');
const practiceDomain = await import('@/domain/practice');

function makeMultiTextbookBank() {
  return core.normalizeBank({
    subjects: [
      {
        id: 'calculus',
        name: '高等数学',
        textbooks: [
          { id: 'default', name: '高等数学（默认版）', isDefault: true },
          { id: 'jnu', name: '微积分（暨大版）', school: 'jnu' },
        ],
        chapters: [
          { id: 'ch1', name: '第1章 函数与极限', textbookId: 'default' },
          { id: 'jnu-ch1', name: '第1章 映射与函数', textbookId: 'jnu', children: [{ id: 'jnu-ch1-1', name: '1.1 映射' }] },
        ],
      },
      {
        id: 'lab-safety',
        name: '实验室安全',
        chapters: [{ id: 'ls-1', name: '通识安全' }],
      },
    ],
    questions: [
      { id: 'q-def-1', subjectId: 'calculus', chapterId: 'ch1', textbookId: 'default', type: 'solution', stem: 'D1', answer: 'A' },
      { id: 'q-jnu-1', subjectId: 'calculus', chapterId: 'jnu-ch1-1', textbookId: 'jnu', type: 'solution', stem: 'J1', answer: 'B' },
      { id: 'q-ls-1', subjectId: 'lab-safety', chapterId: 'ls-1', type: 'solution', stem: 'L1', answer: 'C' },
    ],
    revision: 'pdf-1234567890abcdef',
  });
}

test('textbook helpers resolve priority: explicit preference > school > isDefault > first', () => {
  const bank = makeMultiTextbookBank();
  const calc = bank.subjects[0];
  const lab = bank.subjects[1];

  assert.equal(bankDomain.hasMultipleTextbooks(calc), true);
  assert.equal(bankDomain.hasMultipleTextbooks(lab), false);
  assert.equal(bankDomain.resolveActiveTextbookId(calc), 'default');
  assert.equal(bankDomain.resolveActiveTextbookId(calc, {}, 'jnu'), 'jnu');
  assert.equal(bankDomain.resolveActiveTextbookId(calc, { calculus: 'default' }, 'jnu'), 'default');
  assert.equal(bankDomain.resolveActiveTextbookId(calc, { calculus: 'unknown' }, 'jnu'), 'jnu');

  assert.deepEqual(
    bankDomain.topLevelChapters(calc, 'default').map(c => c.id),
    ['ch1'],
  );
  assert.deepEqual(
    bankDomain.topLevelChapters(calc, 'jnu').map(c => c.id),
    ['jnu-ch1'],
  );
  assert.deepEqual(
    bankDomain.topLevelChapters(lab, 'default').map(c => c.id),
    ['ls-1'],
  );
});

test('parsePracticeRoute & buildPracticePath handle all 4 hierarchical levels and legacy query params', () => {
  const bank = makeMultiTextbookBank();

  const lvl1 = practiceDomain.parsePracticeRoute('/practice/calculus', new URLSearchParams(), bank, 'lab-safety', { school: 'jnu' });
  assert.equal(lvl1.routeDepth, 'subject');
  assert.equal(lvl1.subjectId, 'calculus');
  assert.equal(lvl1.textbookId, 'jnu');

  const lvl2 = practiceDomain.parsePracticeRoute('/practice/calculus/default', new URLSearchParams(), bank, 'lab-safety');
  assert.equal(lvl2.routeDepth, 'textbook');
  assert.equal(lvl2.textbookId, 'default');
  assert.deepEqual(lvl2.chapterIds, ['ch1']);

  const lvl3 = practiceDomain.parsePracticeRoute('/practice/calculus/jnu/jnu-ch1', new URLSearchParams(), bank, 'lab-safety');
  assert.equal(lvl3.routeDepth, 'chapter');
  assert.equal(lvl3.focusedChapterId, 'jnu-ch1');
  assert.deepEqual(lvl3.chapterIds, ['jnu-ch1']);

  const lvl4 = practiceDomain.parsePracticeRoute('/practice/calculus/jnu/jnu-ch1-1/q-jnu-1', new URLSearchParams(), bank, 'lab-safety');
  assert.equal(lvl4.routeDepth, 'question');
  assert.equal(lvl4.textbookId, 'jnu');
  assert.equal(lvl4.focusedChapterId, 'jnu-ch1-1');
  assert.equal(lvl4.focusedQuestionId, 'q-jnu-1');

  assert.equal(
    practiceDomain.buildPracticePath({
      subjectId: 'calculus',
      textbookId: 'jnu',
      focusedChapterId: 'jnu-ch1-1',
      focusedQuestionId: 'q-jnu-1',
    }),
    '#/practice/calculus/jnu/jnu-ch1-1/q-jnu-1',
  );

  // Legacy query fallback still works
  const legacy = practiceDomain.parsePracticeRoute('/practice', new URLSearchParams('subject=calculus&chapter=ch1'), bank, 'lab-safety');
  assert.equal(legacy.subjectId, 'calculus');
  assert.deepEqual(legacy.chapterIds, ['ch1']);
});

test('resolveSubjectTextbooks supplies NEUMath, 普通化学原理, and 默认 fallbacks', () => {
  assert.deepEqual(
    bankDomain.resolveSubjectTextbooks({ id: 'calculus', name: '高等数学', chapters: [] }),
    [{ id: 'default', name: 'NEUMath', school: 'neu', isDefault: true }],
  );
  assert.deepEqual(
    bankDomain.resolveSubjectTextbooks({ id: 'linear', name: '线性代数', chapters: [] }),
    [{ id: 'default', name: 'NEUMath', school: 'neu', isDefault: true }],
  );
  assert.deepEqual(
    bankDomain.resolveSubjectTextbooks({ id: 'chemistry', name: '普通化学', chapters: [] }),
    [{ id: 'default', name: '普通化学原理', isDefault: true }],
  );
  assert.deepEqual(
    bankDomain.resolveSubjectTextbooks({ id: 'lab-safety', name: '实验室安全与环保', chapters: [] }),
    [{ id: 'default', name: '默认', isDefault: true }],
  );
});

test('normalizeStudySettings preserves valid textbooks map and omits empty map', () => {
  const empty = prefs.normalizeStudySettings({ textbooks: { 'BAD ID': 'ok' } });
  assert.equal('textbooks' in empty, false);
  const valid = prefs.normalizeStudySettings({ textbooks: { calculus: 'jnu', chemistry: 'alt', bad: 'UPPER' } });
  assert.deepEqual(valid.textbooks, { calculus: 'jnu', chemistry: 'alt' });
});
