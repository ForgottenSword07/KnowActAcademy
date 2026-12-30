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
const practiceOptions = await import('@/domain/practice-options');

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
  assert.equal(lvl4.focusedChapterId, 'jnu-ch1');
  assert.equal(lvl4.sectionId, 'jnu-ch1-1');
  assert.deepEqual(lvl4.chapterIds, ['jnu-ch1-1']);
  assert.equal(lvl4.focusedQuestionId, 'q-jnu-1');

  assert.equal(
    practiceDomain.buildPracticePath({
      subjectId: 'calculus',
      textbookId: 'jnu',
      focusedChapterId: 'jnu-ch1',
      sectionId: 'jnu-ch1-1',
      focusedQuestionId: 'q-jnu-1',
    }),
    '#/practice/calculus/jnu/jnu-ch1-1/q-jnu-1',
  );

  // Section pill activation round-trips through ?section= while keeping the chapter page
  const sectionPath = practiceDomain.buildPracticePath({
    subjectId: 'calculus',
    textbookId: 'jnu',
    focusedChapterId: 'jnu-ch1',
    sectionId: 'jnu-ch1-1',
  });
  assert.equal(sectionPath, '#/practice/calculus/jnu/jnu-ch1?section=jnu-ch1-1');
  const sectionParsed = practiceDomain.parsePracticeRoute(
    '/practice/calculus/jnu/jnu-ch1',
    new URLSearchParams('section=jnu-ch1-1&type=single&page=2'),
    bank,
    'lab-safety',
  );
  assert.equal(sectionParsed.focusedChapterId, 'jnu-ch1');
  assert.equal(sectionParsed.sectionId, 'jnu-ch1-1');
  assert.deepEqual(sectionParsed.chapterIds, ['jnu-ch1-1']);
  assert.equal(sectionParsed.type, 'single');
  assert.equal(sectionParsed.page, 2);

  // A section from another chapter is ignored rather than creating an invalid scope
  const invalidSection = practiceDomain.parsePracticeRoute(
    '/practice/calculus/jnu/jnu-ch1',
    new URLSearchParams('section=ch1'),
    bank,
    'lab-safety',
  );
  assert.equal(invalidSection.focusedChapterId, 'jnu-ch1');
  assert.equal(invalidSection.sectionId, '');
  assert.deepEqual(invalidSection.chapterIds, ['jnu-ch1']);

  // Legacy query fallback still works
  const legacy = practiceDomain.parsePracticeRoute('/practice', new URLSearchParams('subject=calculus&chapter=ch1'), bank, 'lab-safety');
  assert.equal(legacy.subjectId, 'calculus');
  assert.deepEqual(legacy.chapterIds, ['ch1']);
});

test('compose sessions stay on /compose and persist independently from practice', () => {
  const randomHash = practiceDomain.buildPracticePath({
    subjectId: 'calculus',
    textbookId: 'jnu',
    focusedChapterId: 'jnu-ch1',
    sectionId: 'jnu-ch1-1',
  });
  assert.equal(randomHash, '#/practice/calculus/jnu/jnu-ch1?section=jnu-ch1-1');

  const bank = makeMultiTextbookBank();
  const parsedRandom = practiceDomain.parsePracticeRoute(
    '/practice/calculus/jnu/jnu-ch1',
    new URLSearchParams('section=jnu-ch1-1&session=random'),
    bank,
    'lab-safety',
  );
  assert.equal(parsedRandom.randomSessionRequested, true);
  assert.equal(parsedRandom.sessionRequested, false);

  const parsedSaved = practiceDomain.parsePracticeRoute(
    '/practice/calculus/jnu/jnu-ch1',
    new URLSearchParams('session=1'),
    bank,
    'lab-safety',
  );
  assert.equal(parsedSaved.randomSessionRequested, false);
  assert.equal(parsedSaved.sessionRequested, true);

  const session = practiceDomain.buildPracticeSession(['q-jnu-1', 'q-def-1'], {
    order: 'random',
    batchSize: 0,
  });
  assert.equal(practiceDomain.isRandomPracticeSession(session), true);
  assert.equal(
    practiceDomain.isRandomPracticeSession(
      practiceDomain.buildPracticeSession(['q-jnu-1'], { order: 'sequential', batchSize: 0 }),
    ),
    false,
  );

  // Infinite random cycles keep the full pool unique and avoid an immediate repeat.
  assert.deepEqual(practiceDomain.nextInfiniteRandomCycle([], 'a'), []);
  assert.deepEqual(practiceDomain.nextInfiniteRandomCycle(['a'], 'a'), ['a']);
  const pool = ['a', 'b', 'c', 'd'];
  for (const previousId of pool) {
    const cycle = practiceDomain.nextInfiniteRandomCycle(pool, previousId, () => 0);
    assert.equal(cycle.length, pool.length);
    assert.equal(new Set(cycle).size, pool.length);
    assert.notEqual(cycle[0], previousId);
    assert.deepEqual([...cycle].sort(), [...pool].sort());
  }

  // Compose owns its session and stays on the /compose route (no /practice jump or feature import).
  const composeSource = fs.readFileSync(path.join(srcDir, 'features/compose/ComposePage.tsx'), 'utf8');
  const composeSessionSource = fs.readFileSync(
    path.join(srcDir, 'features/compose/ComposeSessionView.tsx'),
    'utf8',
  );
  assert.equal(composeSource.includes('@/features/practice'), false);
  assert.equal(composeSessionSource.includes('@/features/practice'), false);
  assert.equal(composeSource.includes('#/practice?session'), false);
  assert.equal(composeSource.includes('composeSession'), true);
  assert.equal(composeSource.includes('session=1'), false);

  // composeSession is persisted and validated independently from state.practice.
  const savedSession = practiceDomain.buildPracticeSession(['q-jnu-1', 'q-def-1'], {
    order: 'sequential',
    batchSize: 0,
  });
  assert.equal(core.emptyState().composeSession, null);
  const validatedCompose = core.validateBackup({
    format: core.BACKUP_FORMAT,
    bank,
    state: { ...core.emptyState(), composeSession: savedSession },
  });
  assert.equal(validatedCompose.state.composeSession.questionIds.length, 2);
  assert.equal(validatedCompose.state.practice, null);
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

test('toggleTextbookChapters toggles one textbook without affecting another textbook in the same subject', () => {
  const bank = makeMultiTextbookBank();
  const calc = bank.subjects[0];
  const allChapters = calc.chapters;

  // Start with default chapter selected; select jnu textbook chapters
  const both = practiceDomain.toggleTextbookChapters(allChapters, ['ch1'], ['jnu-ch1']);
  assert.deepEqual(both.sort(), ['ch1', 'jnu-ch1']);

  // Pool resolves questions across both textbooks seamlessly
  const mergedPool = practiceDomain.resolvePracticePool(bank, core.emptyState(), {
    subjectId: 'calculus',
    chapterIds: both,
  });
  assert.deepEqual(mergedPool.map(q => q.id).sort(), ['q-def-1', 'q-jnu-1']);

  // Deselect default textbook; jnu remains intact
  const onlyJnu = practiceDomain.toggleTextbookChapters(allChapters, both, ['ch1']);
  assert.deepEqual(onlyJnu, ['jnu-ch1']);

  // Deselecting jnu subsection child inside jnu clears cleanly when toggling whole jnu on then off
  const partialJnu = practiceDomain.toggleTextbookChapters(allChapters, ['ch1', 'jnu-ch1-1'], ['jnu-ch1']);
  assert.deepEqual(partialJnu.sort(), ['ch1', 'jnu-ch1']);
  const clearedJnu = practiceDomain.toggleTextbookChapters(allChapters, partialJnu, ['jnu-ch1']);
  assert.deepEqual(clearedJnu, ['ch1']);
});

test('buildComposeHash round-trips subject, cross-textbook chapters, count, and order', () => {
  const hash = practiceDomain.buildComposeHash({
    subjectId: 'calculus',
    chapterIds: ['ch1', 'jnu-ch1'],
    allTopChapterIds: ['ch1', 'jnu-ch1'],
    count: 20,
    order: 'random',
    type: 'solution',
    status: 'unseen',
    search: '极限',
  });
  assert.equal(hash.startsWith('#/compose?'), true);
  assert.equal(hash.includes('chapters='), false);
  const partial = practiceDomain.buildComposeHash({
    subjectId: 'calculus',
    chapterIds: ['jnu-ch1'],
    allTopChapterIds: ['ch1', 'jnu-ch1'],
  });
  assert.equal(partial, '#/compose?subject=calculus&chapter=jnu-ch1');
  const none = practiceDomain.buildComposeHash({
    subjectId: 'calculus',
    chapterIds: [],
    allTopChapterIds: ['ch1', 'jnu-ch1'],
  });
  assert.equal(none, '#/compose?subject=calculus&chapters=none');
});

test('compose time limit and AI-disable options normalize, serialize and persist in session scope', () => {
  assert.equal(practiceOptions.normalizeTimeLimitMinutes('30'), 30);
  assert.equal(practiceOptions.normalizeTimeLimitMinutes(240), 240);
  assert.equal(practiceOptions.normalizeTimeLimitMinutes(0), undefined);
  assert.equal(practiceOptions.normalizeTimeLimitMinutes(241), undefined);
  assert.equal(practiceOptions.normalizeTimeLimitMinutes('abc'), undefined);
  assert.equal(practiceOptions.formatTimeRemaining(61000), '01:01');
  assert.equal(practiceOptions.formatTimeRemaining(0), '00:00');

  const hash = practiceDomain.buildComposeHash({
    subjectId: 'calculus',
    chapterIds: ['ch1'],
    allTopChapterIds: ['ch1'],
    timeLimitMinutes: 45,
    aiDisabled: true,
  });
  assert.equal(hash, '#/compose?subject=calculus&minutes=45&ai=off');

  const session = practiceDomain.buildPracticeSession(['q-def-1', 'q-jnu-1'], {
    order: 'random',
    batchSize: 0,
    scope: {
      subjectId: 'calculus',
      chapterIds: ['ch1'],
      order: 'random',
      batchSize: 0,
      origin: 'compose',
      timeLimitMinutes: 45,
      aiDisabled: true,
    },
  });
  assert.equal(session.scope.timeLimitMinutes, 45);
  assert.equal(session.scope.aiDisabled, true);
});
