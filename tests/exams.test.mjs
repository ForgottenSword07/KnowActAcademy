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
      const target = path.join(distDir, specifier.slice('@legacy/'.length));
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
const examDomain = await import('../src/domain/exam.ts');
const grader = await import('../src/infra/ai-exam-grader.ts');
const aiConfig = await import('../src/infra/ai-config.ts');

function buildTestBank() {
  return core.normalizeBank({
    subjects: [
      {
        id: 'math',
        name: '高等数学',
        chapters: [
          {
            id: 'c1',
            name: '函数与极限',
            children: [{ id: 'c1-1', name: '极限定义' }],
          },
          { id: 'c2', name: '导数' },
          { id: 'c3', name: '空章节' },
        ],
      },
      {
        id: 'chem',
        name: '普通化学',
        chapters: [
          { id: 'g1', name: '气体与液体' },
          { id: 'g2', name: '化学热力学' },
        ],
      },
    ],
    questions: [
      {
        id: 'm1',
        subjectId: 'math',
        chapterId: 'c1-1',
        type: 'single',
        stem: '1 + 1 = ?',
        options: [
          { id: 'A', text: '1' },
          { id: 'B', text: '2' },
        ],
        answer: 'B',
      },
      {
        id: 'm2',
        subjectId: 'math',
        chapterId: 'c1-1',
        type: 'single',
        stem: '未核验题',
        options: [
          { id: 'A', text: '1' },
          { id: 'B', text: '2' },
        ],
        answer: 'A',
        answerVerified: false,
      },
      {
        id: 'm3',
        subjectId: 'math',
        chapterId: 'c2',
        type: 'single',
        stem: '来源不完整题',
        options: [
          { id: 'A', text: '1' },
          { id: 'B', text: '2' },
        ],
        answer: 'A',
        sourceIncomplete: true,
      },
      {
        id: 'm4',
        subjectId: 'math',
        chapterId: 'c2',
        type: 'fill',
        stem: '2 + 2 = ___',
        answer: '4',
      },
      {
        id: 'ch1',
        subjectId: 'chem',
        chapterId: 'g1',
        type: 'solution',
        stem: '简述理想气体状态方程。',
        answer: 'PV = nRT',
        analysis: 'P 为压强，V 为体积，n 为物质的量，R 为常数，T 为温度。',
      },
      {
        id: 'ch2',
        subjectId: 'chem',
        chapterId: 'g1',
        type: 'solution',
        stem: '解释分压定律。',
        answer: 'P = sum(P_i)',
      },
      {
        id: 'ch3',
        subjectId: 'chem',
        chapterId: 'g2',
        type: 'solution',
        stem: '说明吉布斯自由能判据。',
        answer: 'ΔG < 0 自发',
      },
      {
        id: 'ch4',
        subjectId: 'chem',
        chapterId: 'g2',
        type: 'solution',
        stem: '<p>观察下图：<img src="/api/question-image/demo.png" alt="fig" /></p>',
        answer: '图解答案',
      },
    ],
  });
}

function makeAiSettings({ vision = false } = {}) {
  const base = aiConfig.defaultAiSettings();
  return {
    ...base,
    enabled: true,
    providers: base.providers.map(p =>
      p.id === 'openai'
        ? {
            ...p,
            apiKey: 'sk-test-key-123456',
            models: [
              {
                id: 'gpt-test',
                nickname: 'GPT Test',
                capabilities: vision ? ['vision'] : [],
              },
            ],
          }
        : p,
    ),
    defaultModel: { providerId: 'openai', modelId: 'gpt-test' },
  };
}

test('toChapterRefs / examPoolSummary / chapterPoolCounts handle chapter scoping properly', () => {
  const bank = buildTestBank();

  assert.equal(examDomain.toChapterRefs('math', []), null);
  assert.deepEqual(examDomain.toChapterRefs('math', ['c1', 'c1', 'c2']), [
    { subjectId: 'math', chapterId: 'c1' },
    { subjectId: 'math', chapterId: 'c2' },
  ]);

  // Regression: selecting top-level chapter c1 must include child subsection c1-1 and exclude answerVerified: false
  const mathC1 = examDomain.examPoolSummary(bank, 'math', ['c1']);
  assert.deepEqual(mathC1.autoQuestions.map(q => q.id), ['m1']);
  assert.deepEqual(mathC1.solutionQuestions, []);
  assert.equal(mathC1.totalScorable, 1);

  // c2 excludes sourceIncomplete question m3
  const mathC2 = examDomain.examPoolSummary(bank, 'math', ['c2']);
  assert.deepEqual(mathC2.autoQuestions.map(q => q.id), ['m4']);

  // Empty chapter
  const mathC3 = examDomain.examPoolSummary(bank, 'math', ['c3']);
  assert.equal(mathC3.totalScorable, 0);

  // All-solution subject (chemistry)
  const chemAll = examDomain.examPoolSummary(bank, 'chem', []);
  assert.equal(chemAll.autoQuestions.length, 0);
  assert.equal(chemAll.solutionQuestions.length, 4);

  const mathCounts = examDomain.chapterPoolCounts(bank, 'math', ['c1', 'c2', 'c3']);
  assert.deepEqual(mathCounts.get('c1'), { auto: 1, solution: 0 });
  assert.deepEqual(mathCounts.get('c2'), { auto: 1, solution: 0 });
  assert.deepEqual(mathCounts.get('c3'), { auto: 0, solution: 0 });

  const chemCounts = examDomain.chapterPoolCounts(bank, 'chem', ['g1', 'g2']);
  assert.deepEqual(chemCounts.get('g1'), { auto: 0, solution: 2 });
  assert.deepEqual(chemCounts.get('g2'), { auto: 0, solution: 2 });
});

test('examInkKey always conforms to worker INK_ID_RE and forbids ..', () => {
  const re = /^[A-Za-z0-9._:-]{1,128}$/;
  const cases = [
    ['abc-123', 'q_001'],
    ['exam..evil/id', 'very..long/' + 'x'.repeat(200)],
    ['', ''],
  ];
  for (const [eid, qid] of cases) {
    const key = examDomain.examInkKey(eid, qid);
    assert.match(key, re);
    assert.equal(key.includes('..'), false);
    assert.ok(key.startsWith('exam:'));
  }
});

test('createAiExam, finalizeAiExam, overrideExamQuestionResult remain validateBackup-compatible', () => {
  const bank = buildTestBank();
  const state = core.emptyState();
  const chapters = examDomain.toChapterRefs('chem', ['g1', 'g2']);
  const exam = examDomain.createAiExam(['ch1', 'ch2', 'ch3'], 30, 'chem', chapters, 1000);
  exam.answers = { ch1: 'PV=nRT', ch2: '不完整答案', ch3: '' };
  state.exams.push(exam);

  // Active AI exam validates cleanly
  const activeValidated = core.validateBackup({ format: core.BACKUP_FORMAT, bank, state });
  assert.equal(activeValidated.state.exams[0].gradingMode, 'ai');
  assert.deepEqual(activeValidated.state.exams[0].chapters, chapters);

  examDomain.finalizeAiExam(
    state,
    bank,
    exam,
    {
      ch1: {
        grade: {
          verdict: 'correct',
          score: 90,
          summary: '正确',
          errors: [],
          suggestion: '',
          referenceDisputed: false,
          routeKind: 'text-only',
        },
      },
      ch2: {
        grade: {
          verdict: 'partial',
          score: 60,
          summary: '缺少条件',
          errors: [{ step: '结论', reason: '漏掉等温', fix: '补充温度恒定' }],
          suggestion: '复习分压定律',
          referenceDisputed: false,
          routeKind: 'text-only',
        },
      },
      ch3: {
        grade: {
          verdict: 'wrong',
          score: 0,
          summary: '未作答',
          errors: [],
          suggestion: '',
          referenceDisputed: false,
          routeKind: 'local-blank',
        },
      },
    },
    61000,
  );

  // Average: (90 + 60 + 0) / 3 = 50
  assert.equal(exam.status, 'submitted');
  assert.equal(exam.score, 50);
  assert.equal(exam.correct, 1);
  assert.equal(exam.results.ch1, true);
  assert.equal(exam.results.ch2, false);
  assert.equal(exam.results.ch3, false);
  assert.equal(state.attempts.length, 3);
  assert.ok(state.attempts.every(a => a.manual === true && a.mode === 'exam'));
  assert.equal(state.mistakes.ch2.wrongCount, 1);
  assert.equal(state.mistakes.ch3.wrongCount, 1);

  // Idempotent finalize
  examDomain.finalizeAiExam(state, bank, exam, {}, 99000);
  assert.equal(exam.submittedAt, 61000);
  assert.equal(state.attempts.length, 3);

  // Submitted AI exam validates cleanly
  const submittedValidated = core.validateBackup({ format: core.BACKUP_FORMAT, bank, state });
  assert.equal(submittedValidated.state.exams[0].aiGrades.ch2.score, 60);

  // Manual override ch2 -> true: (90 + 100 + 0) / 3 = 63
  examDomain.overrideExamQuestionResult(state, bank, exam, 'ch2', true, 70000);
  assert.equal(exam.score, 63);
  assert.equal(exam.correct, 2);
  assert.equal(exam.results.ch2, true);
  assert.equal(exam.aiGrades.ch2.manualOverride, true);
  assert.equal(state.attempts.find(a => a.questionId === 'ch2').correct, true);
  assert.equal(state.mistakes.ch2.resolved, true);

  // Override ch1 -> false: (0 + 100 + 0) / 3 = 33
  examDomain.overrideExamQuestionResult(state, bank, exam, 'ch1', false, 71000);
  assert.equal(exam.score, 33);
  assert.equal(exam.correct, 1);
  assert.equal(state.mistakes.ch1.wrongCount, 1);
  assert.equal(state.mistakes.ch1.resolved, false);

  // Still validates cleanly after overrides
  core.validateBackup({ format: core.BACKUP_FORMAT, bank, state });
});

test('gradeExamQuestionsWithAi handles blank short-circuit, concurrency, parseFailed, retry, and blocked visual route', async () => {
  const bank = buildTestBank();
  const bankIndex = core.getBankIndex(bank);
  const questionsById = new Map(bank.questions.map(q => [q.id, q]));
  const settings = makeAiSettings({ vision: false });

  const exam = examDomain.createAiExam(['ch1', 'ch2', 'ch3', 'ch4'], 30, 'chem', null, 1000);
  exam.answers = {
    ch1: 'PV = nRT',
    ch2: 'P = sum(P_i)',
    ch3: '', // blank -> short-circuit locally
    ch4: '看图回答', // has stem <img> with non-vision model & no OCR -> blocked
  };

  let inFlight = 0;
  let maxInFlight = 0;
  const calledIds = [];
  let failCh2 = true;

  const firstRun = await grader.gradeExamQuestionsWithAi({
    exam,
    questionsById,
    bankIndex,
    settings,
    concurrency: 2,
    deps: {
      loadInkFn: async () => null,
      callAiFn: async (_target, request) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        assert.equal(request.jsonMode, true);
        const prompt = String(request.messages[0].content);
        await new Promise(r => setTimeout(r, 15));
        try {
          if (prompt.includes('理想气体状态方程')) {
            calledIds.push('ch1');
            return {
              text: JSON.stringify({
                verdict: 'correct',
                score: 95,
                summary: '公式正确',
                errors: [],
                suggestion: '继续保持',
                referenceDisputed: false,
              }),
            };
          }
          if (prompt.includes('分压定律')) {
            calledIds.push('ch2');
            if (failCh2) throw new Error('模拟网络错误');
            return { text: '这不是合法 JSON 回复' };
          }
          throw new Error('unexpected question');
        } finally {
          inFlight -= 1;
        }
      },
    },
  });

  assert.ok(maxInFlight <= 2);
  // ch3 (blank) short-circuited locally without calling AI
  assert.equal(firstRun.items.ch3.status, 'done');
  assert.equal(firstRun.items.ch3.grade.routeKind, 'local-blank');
  assert.equal(firstRun.items.ch3.grade.score, 0);
  assert.equal(firstRun.items.ch3.correct, false);

  // ch1 succeeded
  assert.equal(firstRun.items.ch1.status, 'done');
  assert.equal(firstRun.items.ch1.grade.score, 95);
  assert.equal(firstRun.items.ch1.correct, true);

  // ch2 failed due to transient error
  assert.equal(firstRun.items.ch2.status, 'failed');
  assert.match(firstRun.items.ch2.error, /模拟网络错误/);

  // ch4 blocked due to missing vision/OCR capability
  assert.equal(firstRun.items.ch4.status, 'failed');
  assert.match(firstRun.items.ch4.error, /视觉|OCR/);

  assert.equal(firstRun.succeeded, 2);
  assert.equal(firstRun.failed, 2);
  assert.deepEqual(calledIds.sort(), ['ch1', 'ch2']);

  // Retry only failed ch2, preserving ch1 and ch3; return non-JSON to verify parseFailed -> correct: null
  failCh2 = false;
  calledIds.length = 0;
  const retryRun = await grader.gradeExamQuestionsWithAi({
    exam,
    questionsById,
    bankIndex,
    settings,
    onlyQuestionIds: ['ch2'],
    initialItems: firstRun.items,
    deps: {
      loadInkFn: async () => null,
      callAiFn: async () => {
        calledIds.push('ch2');
        return { text: '模型未输出 JSON' };
      },
    },
  });

  assert.deepEqual(calledIds, ['ch2']);
  assert.equal(retryRun.items.ch1.status, 'done');
  assert.equal(retryRun.items.ch1.grade.score, 95);
  assert.equal(retryRun.items.ch3.status, 'done');
  assert.equal(retryRun.items.ch2.status, 'done');
  assert.equal(retryRun.items.ch2.grade.parseFailed, true);
  assert.equal(retryRun.items.ch2.correct, null);
  assert.equal(retryRun.items.ch4.status, 'failed');
});
