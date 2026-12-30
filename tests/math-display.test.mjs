import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { promoteDisplayMathHtml, unwrapDisplayStyle } from '../src/infra/math-display.ts';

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
