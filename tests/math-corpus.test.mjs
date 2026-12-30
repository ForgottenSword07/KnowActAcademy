import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);

function loadKatex() {
  const ctx = { module: { exports: {} } };
  ctx.exports = ctx.module.exports;
  vm.runInNewContext(readFileSync(path.join(ROOT, 'dist/vendor/katex/katex.min.js'), 'utf8'), ctx);
  return ctx.module.exports;
}

const decode = s =>
  s.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, e =>
    ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'", '&#39;': "'" })[e],
  );

const MATH_RE =
  /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<!\\)\$(?!\s)((?:\\.|[^$\n])+?)(?<!\s)\$(?![0-9])/g;

function validateHtmlMath(katex, html, label, { checkBr = true } = {}) {
  const stripped = String(html || '').replace(/<pre\b[\s\S]*?<\/pre>|<code\b[\s\S]*?<\/code>/gi, ' ');
  let count = 0;
  for (const m of stripped.matchAll(MATH_RE)) {
    const displayMode = m[1] !== undefined || m[2] !== undefined;
    const raw = m[1] ?? m[2] ?? m[3] ?? m[4];
    if (checkBr) {
      assert.doesNotMatch(raw, /<br\b/i, `${label}: raw <br> inside math delimiter`);
    }
    const expr = decode(raw);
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
    count += 1;
  }
  return count;
}

test('every course pack formula renders strictly with deployed KaTeX', () => {
  const katex = loadKatex();
  const packsDir = path.join(ROOT, 'data/packs');
  let total = 0;
  for (const entry of readdirSync(packsDir).sort()) {
    const packFile = path.join(packsDir, entry, 'pack.json');
    if (!existsSync(packFile)) continue;
    const pack = JSON.parse(readFileSync(packFile, 'utf8'));
    for (const q of pack.questions || []) {
      total += validateHtmlMath(katex, q.stem, `pack:${entry}:${q.id}:stem`);
      total += validateHtmlMath(katex, q.analysis, `pack:${entry}:${q.id}:analysis`);
      if (q.type === 'solution' && typeof q.answer === 'string') {
        total += validateHtmlMath(katex, q.answer, `pack:${entry}:${q.id}:answer`);
      }
      for (const opt of q.options || []) {
        total += validateHtmlMath(katex, opt.text, `pack:${entry}:${q.id}:opt:${opt.id}`);
      }
    }
  }
  assert.ok(total > 1000, `expected >1000 formulas across course packs, got ${total}`);
});

test('every knowledge library formula renders strictly with deployed KaTeX', () => {
  const katex = loadKatex();
  const knowledge = JSON.parse(readFileSync(path.join(ROOT, 'dist/data/knowledge.json'), 'utf8'));
  let total = 0;
  for (const article of knowledge.articles || []) {
    if (!article.html) continue;
    total += validateHtmlMath(katex, article.html, `knowledge:${article.id}`, { checkBr: true });
  }
  assert.ok(total > 500, `expected >500 formulas across knowledge articles, got ${total}`);
});

test('every published final-exam page and practice question renders strictly with deployed KaTeX', () => {
  const katex = loadKatex();
  const examsDir = path.join(ROOT, 'dist/final-exams');
  let pageFormulas = 0;
  let questionFormulas = 0;

  for (const file of readdirSync(examsDir).filter(f => f.endsWith('.json')).sort()) {
    const body = JSON.parse(readFileSync(path.join(examsDir, file), 'utf8'));
    for (const [part, pages] of Object.entries(body.parts || {})) {
      for (const page of pages || []) {
        for (const col of page.columns || []) {
          for (const line of col || []) {
            const standalone = line.length === 1;
            for (const token of line || []) {
              const [mode, val] = token;
              if (mode === 'd' || (mode === 'm' && standalone) || mode === 'm' || mode === 'r') {
                const displayMode = mode === 'd' || (mode === 'm' && standalone);
                assert.doesNotThrow(
                  () =>
                    katex.renderToString(val, {
                      displayMode,
                      throwOnError: true,
                      trust: false,
                      strict: 'ignore',
                      maxExpand: 500,
                      maxSize: 10,
                      output: 'mathml',
                    }),
                  `final-exam:${file}:${part}:p${page.number} (${mode}): ${val.slice(0, 120)}`,
                );
                pageFormulas += 1;
              }
            }
          }
        }
      }
    }

    for (const q of body.questions || []) {
      questionFormulas += validateHtmlMath(katex, q.stem, `final-exam:${file}:${q.id}:stem`);
      questionFormulas += validateHtmlMath(katex, q.analysis, `final-exam:${file}:${q.id}:analysis`);
      if (q.type === 'solution' && typeof q.answer === 'string') {
        questionFormulas += validateHtmlMath(katex, q.answer, `final-exam:${file}:${q.id}:answer`);
      }
      for (const opt of q.options || []) {
        questionFormulas += validateHtmlMath(
          katex,
          typeof opt === 'string' ? opt : opt.text,
          `final-exam:${file}:${q.id}:opt`,
        );
      }
    }
  }

  assert.ok(pageFormulas > 5000, `expected >5000 page formulas, got ${pageFormulas}`);
  assert.ok(questionFormulas > 1000, `expected >1000 practice question formulas, got ${questionFormulas}`);
});
