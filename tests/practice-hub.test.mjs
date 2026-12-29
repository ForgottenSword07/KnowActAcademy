import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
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

const {
  BACKUP_FORMAT,
  emptyState,
  normalizeBank,
  recordAttempt,
  validateBackup,
} = await import('../dist/core.mjs');

const {
  buildPracticeHubHash,
  buildPracticeSession,
  chapterSelectionState,
  isValidPracticeSession,
  markQuestionUnanswered,
  parsePracticeQuery,
  resolvePracticePool,
  summarizePracticeSession,
  swapPracticeBatch,
  toggleChapterSelection,
} = await import('../src/domain/practice.ts');

function makeFixtureBank() {
  const raw = {
    subjects: [
      {
        id: 'math',
        name: '高等数学',
        chapters: [
          {
            id: 'c1',
            name: '第1章 函数与极限',
            children: [
              { id: 'c1-1', name: '1.1 函数' },
              { id: 'c1-2', name: '1.2 极限' },
              { id: 'c1-3', name: '1.3 连续' },
            ],
          },
          {
            id: 'c2',
            name: '第2章 导数',
            children: [
              { id: 'c2-1', name: '2.1 导数概念' },
            ],
          },
        ],
      },
      {
        id: 'chem',
        name: '普通化学',
        chapters: [{ id: 'ch1', name: '第1章 气体' }],
      },
    ],
    questions: [
      ...Array.from({ length: 4 }, (_, i) => ({
        id: `m-c1-1-${i + 1}`,
        subjectId: 'math',
        chapterId: 'c1-1',
        type: i % 2 === 0 ? 'single' : 'fill',
        stem: `函数题 ${i + 1}`,
        options: i % 2 === 0 ? [{ id: 'A', text: '1' }, { id: 'B', text: '2' }] : [],
        answer: i % 2 === 0 ? 'A' : '1',
      })),
      ...Array.from({ length: 3 }, (_, i) => ({
        id: `m-c1-2-${i + 1}`,
        subjectId: 'math',
        chapterId: 'c1-2',
        type: 'single',
        stem: `极限题 ${i + 1}`,
        options: [{ id: 'A', text: '0' }, { id: 'B', text: '1' }],
        answer: 'A',
      })),
      {
        id: 'm-c1-3-1',
        subjectId: 'math',
        chapterId: 'c1-3',
        type: 'boolean',
        stem: '连续题 1',
        answer: true,
      },
      {
        id: 'm-c2-1-1',
        subjectId: 'math',
        chapterId: 'c2-1',
        type: 'solution',
        stem: '导数解答题 1',
        answer: 'f\'(x)=2x',
      },
      {
        id: 'ch-1-1',
        subjectId: 'chem',
        chapterId: 'ch1',
        type: 'single',
        stem: '气体题 1',
        options: [{ id: 'A', text: 'PV=nRT' }, { id: 'B', text: 'E=mc2' }],
        answer: 'A',
      },
    ],
  };
  return normalizeBank(raw);
}

function makeSeededRandom(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('toggleChapterSelection & chapterSelectionState handle hierarchy cleanly', () => {
  const bank = makeFixtureBank();
  const chapters = bank.subjects[0].chapters;

  // Selecting parent checks parent and all children
  let selected = toggleChapterSelection(chapters, [], 'c1');
  assert.deepEqual(selected, ['c1']);
  assert.equal(chapterSelectionState(chapters, selected, 'c1'), 'checked');
  assert.equal(chapterSelectionState(chapters, selected, 'c1-1'), 'checked');
  assert.equal(chapterSelectionState(chapters, selected, 'c2'), 'unchecked');

  // Unchecking one child expands parent into remaining siblings
  selected = toggleChapterSelection(chapters, selected, 'c1-2');
  assert.deepEqual(selected.sort(), ['c1-1', 'c1-3']);
  assert.equal(chapterSelectionState(chapters, selected, 'c1'), 'indeterminate');
  assert.equal(chapterSelectionState(chapters, selected, 'c1-1'), 'checked');
  assert.equal(chapterSelectionState(chapters, selected, 'c1-2'), 'unchecked');
  assert.equal(chapterSelectionState(chapters, selected, 'c1-3'), 'checked');

  // Re-checking the missing child collapses siblings back into parent
  selected = toggleChapterSelection(chapters, selected, 'c1-2');
  assert.deepEqual(selected, ['c1']);
  assert.equal(chapterSelectionState(chapters, selected, 'c1'), 'checked');

  // Selecting multi-chapter in same subject
  selected = toggleChapterSelection(chapters, selected, 'c2');
  assert.deepEqual(selected.sort(), ['c1', 'c2']);
});

test('resolvePracticePool filters by subject, multi-chapter, type, search, status, and exclusions', () => {
  const bank = makeFixtureBank();
  const state = emptyState();

  // Explicit empty chapterIds returns empty pool
  assert.equal(resolvePracticePool(bank, state, { subjectId: 'math', chapterIds: [] }).length, 0);
  assert.equal(resolvePracticePool(bank, state, { subjectId: 'math', chapterIds: ['c1', 'c2'] }).length, 9);
  assert.equal(resolvePracticePool(bank, state, { subjectId: 'math', chapterIds: ['c1'] }).length, 8);
  assert.equal(resolvePracticePool(bank, state, { subjectId: 'math', chapterIds: ['c1-2', 'c2-1'] }).length, 4);
  assert.equal(resolvePracticePool(bank, state, { subjectId: 'math', chapterIds: ['c1', 'c2'], type: 'fill' }).length, 2);
  assert.equal(resolvePracticePool(bank, state, { subjectId: 'math', chapterIds: ['c1', 'c2'], search: '极限题 2' }).length, 1);

  // Manual exclusions
  const withExcluded = resolvePracticePool(bank, state, {
    subjectId: 'math',
    chapterIds: ['c1-1'],
    excludedIds: ['m-c1-1-2', 'm-c1-1-4'],
  });
  assert.deepEqual(withExcluded.map(q => q.id), ['m-c1-1-1', 'm-c1-1-3']);
  const withoutExcluded = resolvePracticePool(
    bank,
    state,
    { subjectId: 'math', chapterIds: ['c1-1'], excludedIds: ['m-c1-1-2', 'm-c1-1-4'] },
    { applyExclusions: false },
  );
  assert.equal(withoutExcluded.length, 4);

  // Record one correct and one wrong attempt to test status filter
  const q1 = bank.questions.find(q => q.id === 'm-c1-1-1');
  const q2 = bank.questions.find(q => q.id === 'm-c1-1-2');
  recordAttempt(state, q1, 'A', true, { at: 1000 });
  recordAttempt(state, q2, '2', false, { at: 2000 });

  const unseen = resolvePracticePool(bank, state, { subjectId: 'math', chapterIds: ['c1-1'], status: 'unseen' });
  assert.deepEqual(unseen.map(q => q.id), ['m-c1-1-3', 'm-c1-1-4']);

  const fragile = resolvePracticePool(bank, state, { subjectId: 'math', chapterIds: ['c1-1'], status: 'fragile' });
  assert.deepEqual(fragile.map(q => q.id), ['m-c1-1-2']);
});

test('buildPracticeSession creates valid backup-compatible sessions', () => {
  const bank = makeFixtureBank();
  const mathIds = bank.questions.filter(q => q.subjectId === 'math').map(q => q.id);

  const seq = buildPracticeSession(mathIds, {
    order: 'sequential',
    batchSize: 4,
    scope: { subjectId: 'math', chapterIds: [], order: 'sequential', batchSize: 4 },
  });
  assert.ok(seq);
  assert.equal(seq.questionIds.length, 4);
  assert.equal(seq.batch?.number, 1);
  assert.equal(seq.batch?.size, 4);
  assert.equal(seq.batch?.rest.length, 5);
  assert.equal(isValidPracticeSession(seq, bank), true);

  // Validate compatibility with legacy validateBackup
  const state = emptyState();
  state.practice = seq;
  const validated = validateBackup({ format: BACKUP_FORMAT, bank, state });
  assert.ok(validated.state.practice);
  assert.deepEqual(validated.state.practice.questionIds, seq.questionIds);

  // Full pool (batchSize = 0)
  const all = buildPracticeSession(mathIds, { order: 'random', batchSize: 0, random: makeSeededRandom(7) });
  assert.ok(all);
  assert.equal(all.questionIds.length, 9);
  assert.equal(all.batch, undefined);
  assert.equal(isValidPracticeSession(all, bank), true);
});

test('markQuestionUnanswered & summarizePracticeSession distinguish unanswered from wrong', () => {
  const bank = makeFixtureBank();
  const session = buildPracticeSession(['m-c1-1-1', 'm-c1-1-2', 'm-c1-1-3', 'm-c1-1-4'], {
    order: 'sequential',
    batchSize: 0,
  });
  assert.ok(session);

  // Grade q1 right, q2 wrong
  session.responses['m-c1-1-1'] = { answer: 'A', graded: true, correct: true };
  session.responses['m-c1-1-2'] = { answer: '2', graded: true, correct: false };

  // Skip q3 without answering -> marked unanswered
  let next = markQuestionUnanswered(session, 'm-c1-1-3', '');
  assert.equal(next.responses['m-c1-1-3'].unanswered, true);
  assert.equal(next.responses['m-c1-1-3'].graded, false);
  assert.equal(next.responses['m-c1-1-3'].correct, null);

  // Calling markQuestionUnanswered on an already graded question must NOT overwrite it
  next = markQuestionUnanswered(next, 'm-c1-1-1', 'B');
  assert.equal(next.responses['m-c1-1-1'].correct, true);
  assert.equal(next.responses['m-c1-1-1'].graded, true);

  const summary = summarizePracticeSession(next, bank);
  assert.equal(summary.total, 4);
  assert.equal(summary.answered, 2);
  assert.equal(summary.correct, 1);
  assert.equal(summary.wrong, 1);
  assert.equal(summary.unanswered, 2);
  assert.equal(summary.accuracy, 50);
  assert.deepEqual(summary.wrongIndices, [1]);
  assert.deepEqual(summary.unansweredIndices, [2, 3]);
});

test('swapPracticeBatch cycles sequentially with disjoint rest and wraps cleanly', () => {
  const bank = makeFixtureBank();
  const poolIds = bank.questions.filter(q => q.subjectId === 'math').map(q => q.id); // 9 items

  const s1 = buildPracticeSession(poolIds, {
    order: 'sequential',
    batchSize: 4,
    scope: { subjectId: 'math', chapterIds: [], order: 'sequential', batchSize: 4 },
  });
  assert.ok(s1);
  assert.equal(s1.questionIds.length, 4);

  const r2 = swapPracticeBatch(s1, poolIds);
  assert.equal(r2.changed, true);
  assert.equal(r2.wrapped, false);
  assert.equal(r2.session.batch?.number, 2);
  assert.equal(r2.session.questionIds.length, 4);
  assert.equal(r2.session.questionIds.some(id => s1.questionIds.includes(id)), false);
  assert.equal(isValidPracticeSession(r2.session, bank), true);

  const r3 = swapPracticeBatch(r2.session, poolIds);
  assert.equal(r3.changed, true);
  assert.equal(r3.wrapped, false);
  assert.equal(r3.session.questionIds.length, 1);
  assert.equal(r3.session.batch?.rest.length, 0);
  assert.equal(isValidPracticeSession(r3.session, bank), true);

  // Wrap back to start
  const r4 = swapPracticeBatch(r3.session, poolIds);
  assert.equal(r4.changed, true);
  assert.equal(r4.wrapped, true);
  assert.deepEqual(r4.session.questionIds, poolIds.slice(0, 4));
  assert.equal(isValidPracticeSession(r4.session, bank), true);

  // Small pool that fits entirely in one batch -> unchanged
  const smallPool = poolIds.slice(0, 3);
  const smallSession = buildPracticeSession(smallPool, { order: 'sequential', batchSize: 5 });
  const smallSwap = swapPracticeBatch(smallSession, smallPool);
  assert.equal(smallSwap.changed, false);
});

test('swapPracticeBatch handles random batches and passes validateBackup', () => {
  const bank = makeFixtureBank();
  const poolIds = bank.questions.filter(q => q.subjectId === 'math').map(q => q.id); // 9 items
  const rng = makeSeededRandom(123);

  const s1 = buildPracticeSession(poolIds, {
    order: 'random',
    batchSize: 4,
    scope: { subjectId: 'math', chapterIds: [], order: 'random', batchSize: 4 },
    random: rng,
  });
  const s2 = swapPracticeBatch(s1, poolIds, rng);
  assert.equal(s2.changed, true);
  assert.equal(s2.session.questionIds.length, 4);
  assert.equal(s2.session.questionIds.some(id => s1.questionIds.includes(id)), false);
  assert.doesNotMatch(s2.message, /第\s*\d+\s*组/);

  const s3 = swapPracticeBatch(s2.session, poolIds, rng);
  assert.equal(s3.changed, true);
  assert.equal(s3.wrapped, true);
  assert.equal(s3.session.questionIds.length, 4);
  assert.equal(new Set(s3.session.questionIds).size, 4);
  assert.doesNotMatch(s3.message, /第\s*\d+\s*组/);

  // Manual exclusions must never be re-introduced when swapping batches
  const excluded = [poolIds[0], poolIds[1]];
  const filteredPool = resolvePracticePool(
    bank,
    emptyState(),
    { subjectId: 'math', chapterIds: ['c1', 'c2'], excludedIds: excluded },
  ).map(q => q.id);
  const exclSession = buildPracticeSession(filteredPool, {
    order: 'random',
    batchSize: 3,
    scope: { subjectId: 'math', chapterIds: ['c1', 'c2'], excludedIds: excluded, order: 'random', batchSize: 3 },
    random: rng,
  });
  const exclSwap = swapPracticeBatch(exclSession, filteredPool, rng);
  assert.equal(exclSwap.changed, true);
  assert.equal(exclSwap.session.questionIds.some(id => excluded.includes(id)), false);

  const state = emptyState();
  state.practice = s3.session;
  const validated = validateBackup({ format: BACKUP_FORMAT, bank, state });
  assert.ok(validated.state.practice);

  // Full pool random reshuffle
  const full = buildPracticeSession(poolIds, { order: 'random', batchSize: 0, random: rng });
  const reshuffled = swapPracticeBatch(full, poolIds, rng);
  assert.equal(reshuffled.changed, true);
  assert.equal(reshuffled.session.questionIds.length, poolIds.length);
  assert.equal(new Set(reshuffled.session.questionIds).size, poolIds.length);
});

test('parsePracticeQuery & buildPracticeHubHash roundtrip and support legacy params', () => {
  const bank = makeFixtureBank();

  const legacyQuery = new URLSearchParams('subject=math&chapter=c1&batch=20&order=random&view=chapters&page=2');
  const parsed = parsePracticeQuery(legacyQuery, bank, 'chem');
  assert.equal(parsed.subjectId, 'math');
  assert.deepEqual(parsed.chapterIds, ['c1']);
  assert.equal(parsed.count, 20);
  assert.equal(parsed.order, 'random');
  assert.equal(parsed.view, 'chapters');
  assert.equal(parsed.page, 2);

  const hash = buildPracticeHubHash({
    subjectId: 'math',
    chapterIds: ['c1-1', 'c2-1'],
    count: 15,
    order: 'random',
    view: 'chapters',
    page: 3,
    type: 'single',
    status: 'unseen',
    search: '函数',
  });
  const roundtrip = parsePracticeQuery(new URLSearchParams(hash.split('?')[1]), bank, 'chem');
  assert.equal(roundtrip.subjectId, 'math');
  assert.deepEqual(roundtrip.chapterIds, ['c1-1', 'c2-1']);
  assert.equal(roundtrip.count, 15);
  assert.equal(roundtrip.order, 'random');
  assert.equal(roundtrip.view, 'chapters');
  assert.equal(roundtrip.page, 3);
  assert.equal(roundtrip.type, 'single');
  assert.equal(roundtrip.status, 'unseen');
  assert.equal(roundtrip.search, '函数');

  // No chapter param defaults to all top-level chapters
  const defaultParsed = parsePracticeQuery(new URLSearchParams('subject=math'), bank, 'chem');
  assert.deepEqual(defaultParsed.chapterIds, ['c1', 'c2']);

  // Explicit chapters=none returns empty array
  const noneHash = buildPracticeHubHash({ subjectId: 'math', chapterIds: [], allTopChapterIds: ['c1', 'c2'] });
  assert.ok(noneHash.includes('chapters=none'));
  const noneParsed = parsePracticeQuery(new URLSearchParams(noneHash.split('?')[1]), bank, 'chem');
  assert.deepEqual(noneParsed.chapterIds, []);

  // Selecting all top-level chapters omits chapters param for a clean URL
  const allHash = buildPracticeHubHash({ subjectId: 'math', chapterIds: ['c1', 'c2'], allTopChapterIds: ['c1', 'c2'] });
  assert.equal(allHash, '#/practice?subject=math');

  // Invalid subject falls back safely
  const fallback = parsePracticeQuery(new URLSearchParams('subject=nope'), bank, 'chem');
  assert.equal(fallback.subjectId, 'chem');
});
