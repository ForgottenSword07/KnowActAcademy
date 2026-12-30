import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  enhanceMathExpression,
  normalizeMathOperators,
  promoteDisplayMathHtml,
  unwrapDisplayStyle,
} from '../src/infra/math-display.ts';

const decode = s =>
  s.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, e =>
    ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'", '&#39;': "'" })[e],
  );

function loadKatex() {
  const ctx = { module: { exports: {} } };
  ctx.exports = ctx.module.exports;
  vm.runInNewContext(readFileSync(new URL('../dist/vendor/katex/katex.min.js', import.meta.url), 'utf8'), ctx);
  return ctx.module.exports;
}

test('unwrapDisplayStyle removes redundant outer displaystyle wrappers only', () => {
  assert.equal(unwrapDisplayStyle('{\\displaystyle \\int_0^1 x\\,dx}'), '\\int_0^1 x\\,dx');
  assert.equal(unwrapDisplayStyle('\\displaystyle \\sum_{n=1}^\\infty a_n'), '\\sum_{n=1}^\\infty a_n');
  assert.equal(
    unwrapDisplayStyle('{\\displaystyle a} + {\\displaystyle b}'),
    '{\\displaystyle a} + {\\displaystyle b}',
  );
  assert.equal(unwrapDisplayStyle('\\frac{1}{2}'), '\\frac{1}{2}');
});

test('promoteDisplayMathHtml handles Tier 1, Tier 2, mode guards, and edge cases', () => {
  // Option and compact modes stay untouched
  const standalone = '<p>\\(\\int_0^1 x^2\\,dx\\)</p>';
  assert.equal(promoteDisplayMathHtml(standalone, 'option'), standalone);
  assert.equal(promoteDisplayMathHtml(standalone, 'compact'), standalone);

  // Tier 1: standalone complex paragraph promoted
  assert.equal(
    promoteDisplayMathHtml('<p>\\({\\displaystyle \\int_0^1 x^2\\,dx}\\)。</p>'),
    '<div class="math-block">\\[\\int_0^1 x^2\\,dx。\\]</div>',
  );
  // Tier 1: short simple standalone formula stays inline
  const simple = '<p>\\(x+1\\)</p>';
  assert.equal(promoteDisplayMathHtml(simple), simple);

  // Tier 2: embedded aligned environment at clause boundary promoted cleanly without orphan punctuation
  const embedded = '<p>计算如下：\\(\\begin{aligned}a&=b\\\\c&=d\\end{aligned}\\)。由此可知结论成立。</p>';
  const out = promoteDisplayMathHtml(embedded);
  assert.equal(
    out,
    '<p>计算如下：</p><div class="math-block">\\[\\begin{aligned}a&=b\\\\c&=d\\end{aligned}。\\]</div><p>由此可知结论成立。</p>',
  );

  // Mid-sentence formula with non-boundary prose is NOT split
  const midSentence = '<p>当 \\(\\begin{aligned}a&=b\\\\c&=d\\end{aligned}\\) 满足条件时。</p>';
  assert.equal(promoteDisplayMathHtml(midSentence), midSentence);

  // Fill-in blank placeholder is NOT promoted
  const blank =
    '<p>计算：\\(\\lim_{x\\to 0}\\frac{\\sin x + x^2 + \\cos x - 1 + x^3 + x^4 + x^5 + x^6 + x^7}{x + x^2 + x^3 + x^4} = (\\quad)\\)。</p>';
  assert.equal(promoteDisplayMathHtml(blank), blank);

  // Image tags inside paragraphs are preserved
  const withImg = '<p><img src="/api/question-figure/0123456789abcdef/0123456789abcdef01234567" alt="图"> \\(\\begin{aligned}a&=b\\\\c&=d\\end{aligned}\\)。</p>';
  const withImgOut = promoteDisplayMathHtml(withImg);
  assert.equal((withImgOut.match(/<img\b/gi) || []).length, 1);
  assert.ok(withImgOut.includes('<div class="math-block">'));
});

test('promoteDisplayMathHtml safely promotes across all 8,425 math core questions', () => {
  const bank = JSON.parse(readFileSync(new URL('../dist/data/bank.json', import.meta.url), 'utf8'));
  const katex = loadKatex();
  let promotedBlocks = 0;

  for (const q of bank.questions) {
    for (const field of ['stem', 'analysis']) {
      const before = q[field] || '';
      const after = promoteDisplayMathHtml(before, 'full');
      if (after === before) continue;

      // No empty <p></p> or punctuation-only <p>。</p> introduced
      assert.doesNotMatch(after, /<p>\s*<\/p>/, `${q.id}:${field} empty <p>`);
      assert.doesNotMatch(after, /<p>\s*[。，.,；;]\s*<\/p>/, `${q.id}:${field} orphan punctuation <p>`);

      // Strict <img> count invariance
      const imgBefore = (before.match(/<img\b/gi) || []).length;
      const imgAfter = (after.match(/<img\b/gi) || []).length;
      assert.equal(imgAfter, imgBefore, `${q.id}:${field} img count changed`);

      // Every promoted block must render cleanly in KaTeX displayMode: true
      for (const m of after.matchAll(/<div class="math-block">\\\[([\s\S]*?)\\\]<\/div>/g)) {
        promotedBlocks += 1;
        const expr = decode(m[1]);
        assert.doesNotThrow(
          () =>
            katex.renderToString(expr, {
              displayMode: true,
              throwOnError: true,
              trust: false,
              strict: 'ignore',
              maxExpand: 500,
              maxSize: 10,
              output: 'mathml',
            }),
          `${q.id}:${field} failed KaTeX: ${expr.slice(0, 120)}`,
        );
      }
    }
  }

  assert.ok(promotedBlocks > 1000, `expected > 1000 promoted blocks, got ${promotedBlocks}`);
});

test('normalizeMathOperators and enhanceMathExpression stack big operators cleanly', () => {
  assert.equal(normalizeMathOperators('\\mathrm{l} \\mathrm{i} \\mathrm{m} _{x → 0} f(x)'), '\\lim _{x → 0} f(x)');
  assert.equal(normalizeMathOperators('\\mathrm{l}\\mathrm{i}\\mathrm{m}x'), '\\lim x');
  assert.equal(normalizeMathOperators('\\operatorname*{lim}_{n\\to\\infty} a_n'), '\\lim_{n\\to\\infty} a_n');
  assert.equal(normalizeMathOperators('∑_{n=1}^{∞} a_n'), '\\sum_{n=1}^{∞} a_n');
  assert.equal(normalizeMathOperators('∑n'), '\\sum n');

  assert.equal(
    enhanceMathExpression('\\lim_{x\\to 0}\\frac{\\sin x}{x}', { displayMode: false }),
    '\\displaystyle \\lim_{x\\to 0}\\frac{\\sin x}{x}',
  );
  assert.equal(
    enhanceMathExpression('∑_{n=1}^\\infty \\frac{1}{n^2}', { displayMode: false }),
    '\\displaystyle \\sum_{n=1}^\\infty \\frac{1}{n^2}',
  );
  // Display mode and compact mode normalize without prepending redundant \displaystyle
  assert.equal(
    enhanceMathExpression('\\mathrm{l}\\mathrm{i}\\mathrm{m}_{x\\to 0} x', { displayMode: true }),
    '\\lim_{x\\to 0} x',
  );
  assert.equal(
    enhanceMathExpression('\\operatorname*{lim}_{x\\to 0} x', { displayMode: false, compact: true }),
    '\\lim_{x\\to 0} x',
  );
  assert.equal(
    enhanceMathExpression('\\begin{align*}a&=b\\end{align*}', { displayMode: false }),
    '\\begin{align*}a&=b\\end{align*}',
  );
  // Respect explicit style overrides
  assert.equal(
    enhanceMathExpression('\\textstyle \\lim_{x\\to 0} x', { displayMode: false }),
    '\\textstyle \\lim_{x\\to 0} x',
  );
  assert.equal(
    enhanceMathExpression('\\sum\\nolimits_{i=1}^n i', { displayMode: false }),
    '\\sum\\nolimits_{i=1}^n i',
  );

  // promoteDisplayMathHtml recognizes and normalizes OCR-encoded standalone limits
  assert.equal(
    promoteDisplayMathHtml('<p>\\(\\mathrm{l} \\mathrm{i} \\mathrm{m} _{n → ∞} a_n\\)</p>'),
    '<div class="math-block">\\[\\lim _{n → ∞} a_n\\]</div>',
  );

  // Proof via MathML: enhanced inline limit stacks underneath (<munder>) and sum stacks above/below (<munderover>)
  const katex = loadKatex();
  const limMl = katex.renderToString(
    enhanceMathExpression('\\mathrm{l} \\mathrm{i} \\mathrm{m} _{x \\to 0} \\frac{\\sin x}{x}', { displayMode: false }),
    { displayMode: false, throwOnError: true, trust: false, strict: 'ignore', output: 'mathml' },
  );
  assert.match(limMl, /<munder\b/);

  const sumMl = katex.renderToString(
    enhanceMathExpression('∑ _{n=1}^{∞} \\frac{1}{n^2}', { displayMode: false }),
    { displayMode: false, throwOnError: true, trust: false, strict: 'ignore', output: 'mathml' },
  );
  assert.match(sumMl, /<munderover\b/);
});

test('enhanceMathExpression renders cleanly across all corpora with 0 KaTeX errors', () => {
  const katex = loadKatex();
  const mathRe =
    /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<!\\)\$(?!\s)((?:\\.|[^$\n])+?)(?<!\s)\$(?![0-9])/g;
  const checkHtml = (html, label) => {
    const stripped = String(html || '').replace(/<pre\b[\s\S]*?<\/pre>|<code\b[\s\S]*?<\/code>/gi, ' ');
    let checked = 0;
    for (const m of stripped.matchAll(mathRe)) {
      const displayMode = m[1] !== undefined || m[2] !== undefined;
      const expr = enhanceMathExpression(decode(m[1] ?? m[2] ?? m[3] ?? m[4]), { displayMode });
      assert.doesNotThrow(
        () =>
          katex.renderToString(expr, {
            displayMode,
            throwOnError: true,
            trust: false,
            strict: 'ignore',
            maxExpand: 500,
            maxSize: 10,
            output: 'mathml',
          }),
        `${label} (display=${displayMode}): ${expr.slice(0, 120)}`,
      );
      checked += 1;
    }
    return checked;
  };

  let total = 0;
  const root = path.resolve(new URL('..', import.meta.url).pathname);

  // 1. Math core bank
  const bank = JSON.parse(readFileSync(path.join(root, 'dist/data/bank.json'), 'utf8'));
  for (const q of bank.questions) {
    total += checkHtml(q.stem, `bank:${q.id}:stem`);
    total += checkHtml(q.analysis, `bank:${q.id}:analysis`);
    for (const opt of q.options || []) total += checkHtml(opt.text, `bank:${q.id}:opt`);
  }

  // 2. Course packs
  const packsDir = path.join(root, 'data/packs');
  for (const entry of readdirSync(packsDir).sort()) {
    const pf = path.join(packsDir, entry, 'pack.json');
    if (!existsSync(pf)) continue;
    const pack = JSON.parse(readFileSync(pf, 'utf8'));
    for (const q of pack.questions || []) {
      total += checkHtml(q.stem, `pack:${entry}:${q.id}:stem`);
      total += checkHtml(q.analysis, `pack:${entry}:${q.id}:analysis`);
      if (q.type === 'solution' && typeof q.answer === 'string') total += checkHtml(q.answer, `pack:${entry}:${q.id}:answer`);
      for (const opt of q.options || []) total += checkHtml(opt.text, `pack:${entry}:${q.id}:opt`);
    }
  }

  // 3. Knowledge library
  const knowledge = JSON.parse(readFileSync(path.join(root, 'dist/data/knowledge.json'), 'utf8'));
  for (const a of knowledge.articles || []) {
    if (a.html) total += checkHtml(a.html, `knowledge:${a.id}`);
  }

  // 4. Published final exams
  const examsDir = path.join(root, 'dist/final-exams');
  for (const f of readdirSync(examsDir).filter(x => x.endsWith('.json')).sort()) {
    const body = JSON.parse(readFileSync(path.join(examsDir, f), 'utf8'));
    for (const [part, pages] of Object.entries(body.parts || {})) {
      for (const page of pages || []) {
        for (const col of page.columns || []) {
          for (const line of col || []) {
            const standalone = line.length === 1;
            for (const [mode, val] of line || []) {
              if (mode === 'd' || mode === 'm' || mode === 'r') {
                const displayMode = mode === 'd' || (mode === 'm' && standalone);
                const expr = enhanceMathExpression(val, { displayMode });
                assert.doesNotThrow(
                  () =>
                    katex.renderToString(expr, {
                      displayMode,
                      throwOnError: true,
                      trust: false,
                      strict: 'ignore',
                      maxExpand: 500,
                      maxSize: 10,
                      output: 'mathml',
                    }),
                  `exam:${f}:${part}:p${page.number}: ${expr.slice(0, 120)}`,
                );
                total += 1;
              }
            }
          }
        }
      }
    }
    for (const q of body.questions || []) {
      total += checkHtml(q.stem, `exam:${f}:${q.id}:stem`);
      total += checkHtml(q.analysis, `exam:${f}:${q.id}:analysis`);
      if (q.type === 'solution' && typeof q.answer === 'string') total += checkHtml(q.answer, `exam:${f}:${q.id}:answer`);
      for (const opt of q.options || []) total += checkHtml(typeof opt === 'string' ? opt : opt.text, `exam:${f}:${q.id}:opt`);
    }
  }

  assert.ok(total > 50000, `expected >50000 enhanced formulas, got ${total}`);
});
