export type RichMathMode = 'full' | 'compact' | 'option';

const TRAILING_PUNCT_RE = /^[。，.,；;]$/;
const STANDALONE_COMPLEX_RE =
  /\\begin\{|\\displaystyle|\\(?:int|iint|iiint|oint|sum|lim|prod|frac|dfrac)\b/;
const MULTILINE_ENV_RE = /\\begin\{(?:aligned|align\*?|gathered|gather\*?)\}/;
const CASES_ENV_RE = /\\begin\{cases\}/;
const RELATION_OP_RE = /=|\\(?:le|ge|leq|geq|implies|Rightarrow|iff)\b|&lt;|&gt;/;
const TALL_OP_RE = /\\(?:frac|dfrac|int|iint|iiint|oint|sum|lim|prod|sqrt|left)\b/;
const BLANK_PLACEHOLDER_RE = /\\quad\\\)|\\quad\]|\(\\quad\)|\[\\quad\]|\\underline/;

const BEFORE_CLAUSE_END_RE =
  /(?:[:：，,。；;）)得故则有知即为令取记由解证答]|所以|于是|因为|化为|写成|可知|显然|如下)$/;
const AFTER_CLAUSE_START_RE = /^[。，,；;.！!？?]/;

const BIG_OP_RE = /\\(?:lim|limsup|liminf|sum|prod|coprod|int|iint|iiint|oint)(?![a-zA-Z])/;
const EXPLICIT_STYLE_RE = /\\(?:displaystyle|textstyle|nolimits)(?![a-zA-Z])/;

function replaceWithLetterSpace(cmd: string) {
  return (match: string, offset: number, source: string) => {
    const next = source[offset + match.length] || '';
    return /[a-zA-Z]/.test(next) ? `${cmd} ` : cmd;
  };
}

/**
 * Normalize OCR/source-encoded big operators so KaTeX renders them as true
 * math operators whose limits stack underneath/above in display style:
 * - `\mathrm{l}\mathrm{i}\mathrm{m}` → `\lim`
 * - `\operatorname*{lim}` / `\operatorname{lim}` → `\lim`
 * - Unicode `∑` → `\sum`
 */
export function normalizeMathOperators(expr: string): string {
  if (!expr) return expr;
  return expr
    .replace(
      /\\mathrm\s*\{\s*l\s*\}\s*\\mathrm\s*\{\s*i\s*\}\s*\\mathrm\s*\{\s*m\s*\}/g,
      replaceWithLetterSpace('\\lim'),
    )
    .replace(/\\operatorname\*?\s*\{\s*lim\s*\}/g, replaceWithLetterSpace('\\lim'))
    .replace(/∑/g, replaceWithLetterSpace('\\sum'));
}

/**
 * Enhance a math expression before passing it to KaTeX:
 * 1. Normalize OCR operator encodings (`\mathrm{l}\mathrm{i}\mathrm{m}`, `∑`, etc.).
 * 2. For non-compact inline math containing big operators (`\lim`, `\sum`, `\prod`, `\int`),
 *    prepend `\displaystyle ` so subscripts/superscripts stack vertically instead of
 *    rendering cramped on one line.
 */
export function enhanceMathExpression(
  expr: string,
  options: { displayMode?: boolean; compact?: boolean } = {},
): string {
  const norm = normalizeMathOperators(expr);
  if (
    !options.displayMode &&
    !options.compact &&
    BIG_OP_RE.test(norm) &&
    !/^\s*\\begin\{/.test(norm) &&
    !EXPLICIT_STYLE_RE.test(norm)
  ) {
    return `\\displaystyle ${norm}`;
  }
  return norm;
}

/**
 * Strip a redundant outer `{\displaystyle ...}` or `\displaystyle ` wrapper
 * when promoting an inline formula into display mode (`\[...\]`).
 */
export function unwrapDisplayStyle(expr: string): string {
  const trimmed = expr.trim();
  if (trimmed.startsWith('{\\displaystyle') && trimmed.endsWith('}')) {
    // Only unwrap when the leading `{` matches the trailing `}`.
    let depth = 0;
    let matchesEnd = true;
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0 && i < trimmed.length - 1) {
          matchesEnd = false;
          break;
        }
      }
    }
    if (matchesEnd && depth === 0) {
      return trimmed.slice('{\\displaystyle'.length, -1).trim();
    }
  }
  if (/^\\displaystyle(?![a-zA-Z])/.test(trimmed)) {
    return trimmed.slice('\\displaystyle'.length).trim();
  }
  return trimmed;
}

function stripTags(html: string): string {
  return html.replace(/<[^>]*>/g, '');
}

function isStandaloneComplex(expr: string): boolean {
  const t = expr.trim();
  return t.length > 60 || STANDALONE_COMPLEX_RE.test(t);
}

function shouldPromoteEmbedded(expr: string): boolean {
  const t = expr.trim();
  if (BLANK_PLACEHOLDER_RE.test(t)) return false;
  if (MULTILINE_ENV_RE.test(t)) return true;
  if (CASES_ENV_RE.test(t) && t.includes('\\\\') && t.length >= 65) return true;
  return t.length >= 110 && RELATION_OP_RE.test(t) && TALL_OP_RE.test(t);
}

function hasVisibleProse(html: string): boolean {
  return /<img\b/i.test(html) || stripTags(html).replace(/&nbsp;/g, ' ').trim().length > 0;
}

function isPunctuationOnly(html: string): boolean {
  if (/<img\b/i.test(html)) return false;
  const text = stripTags(html).replace(/&nbsp;/g, ' ').trim();
  return text.length === 1 && TRAILING_PUNCT_RE.test(text);
}

interface InlineMathMatch {
  start: number;
  end: number;
  expr: string;
}

function findInlineMathOutsideTags(inner: string): InlineMathMatch[] {
  const matches: InlineMathMatch[] = [];
  let i = 0;
  const n = inner.length;
  while (i < n) {
    if (inner[i] === '<') {
      const close = inner.indexOf('>', i + 1);
      if (close === -1) break;
      i = close + 1;
      continue;
    }
    if (inner[i] === '\\' && inner[i + 1] === '(') {
      let j = i + 2;
      let found = -1;
      while (j < n - 1) {
        if (inner[j] === '\\' && inner[j + 1] === ')') {
          found = j;
          break;
        }
        j += 1;
      }
      if (found !== -1) {
        matches.push({ start: i, end: found + 2, expr: inner.slice(i + 2, found) });
        i = found + 2;
        continue;
      }
    }
    i += 1;
  }
  return matches;
}

function promoteParagraph(inner: string): string | null {
  if (/<(?:td|th|pre|code|table|div)\b/i.test(inner)) return null;

  // Tier 1: paragraph containing only a single `\(...\)` (+ optional trailing punctuation).
  const tier1Match = /^\s*\\\(([\s\S]*?)\\\)\s*([。，.,；;]?)\s*$/.exec(inner);
  if (tier1Match && !tier1Match[1].includes('\\(') && !tier1Match[1].includes('\\)')) {
    const [, rawExpr, punct] = tier1Match;
    const normalizedExpr = normalizeMathOperators(rawExpr);
    if (isStandaloneComplex(normalizedExpr)) {
      const expr = unwrapDisplayStyle(normalizedExpr);
      return `<div class="math-block">\\[${expr}${punct}\\]</div>`;
    }
    return null;
  }

  // Tier 2: embedded multi-line or long derivation formulas at clear clause boundaries.
  const mathMatches = findInlineMathOutsideTags(inner);
  if (!mathMatches.length) return null;

  const promoteTargets: InlineMathMatch[] = [];
  for (const m of mathMatches) {
    const normalizedExpr = normalizeMathOperators(m.expr);
    if (!shouldPromoteEmbedded(normalizedExpr)) continue;
    const beforeText = stripTags(inner.slice(0, m.start)).replace(/\s+$/g, '');
    const afterText = stripTags(inner.slice(m.end)).replace(/^\s+/g, '');
    const beforeOk = beforeText.length === 0 || BEFORE_CLAUSE_END_RE.test(beforeText);
    const afterOk = afterText.length === 0 || AFTER_CLAUSE_START_RE.test(afterText);
    if (beforeOk && afterOk) {
      promoteTargets.push({ ...m, expr: normalizedExpr });
    }
  }
  if (!promoteTargets.length) return null;

  const parts: string[] = [];
  let cursor = 0;
  for (const m of promoteTargets) {
    const beforeHtml = inner.slice(cursor, m.start).trim();
    if (hasVisibleProse(beforeHtml)) {
      parts.push(`<p>${beforeHtml}</p>`);
    }

    let trailingPunct = '';
    let nextCursor = m.end;
    const afterSlice = inner.slice(m.end);
    const punctMatch = /^\s*([。，.,；;])/.exec(afterSlice);
    if (punctMatch) {
      trailingPunct = punctMatch[1];
      nextCursor = m.end + punctMatch[0].length;
    }

    const expr = unwrapDisplayStyle(m.expr);
    parts.push(`<div class="math-block">\\[${expr}${trailingPunct}\\]</div>`);
    cursor = nextCursor;
  }

  const tailHtml = inner.slice(cursor).trim();
  if (hasVisibleProse(tailHtml) && !isPunctuationOnly(tailHtml)) {
    parts.push(`<p>${tailHtml}</p>`);
  } else if (isPunctuationOnly(tailHtml) && parts.length > 0) {
    const last = parts[parts.length - 1];
    if (last.endsWith('\\]</div>')) {
      parts[parts.length - 1] = last.slice(0, -'\\]</div>'.length) + stripTags(tailHtml).trim() + '\\]</div>';
    }
  }

  return parts.length ? parts.join('') : null;
}

/**
 * Promote standalone complex inline formulas (Tier 1) and clause-bounded
 * multi-line / long derivation formulas (Tier 2) in `<p>...</p>` blocks to
 * display-mode `<div class="math-block">\[...\]</div>` without mutating the
 * immutable math bank (`dist/data/bank.json`).
 */
export function promoteDisplayMathHtml(html: string, mode: RichMathMode = 'full'): string {
  if (!html || mode !== 'full' || !html.includes('\\(')) {
    return html;
  }
  return html.replace(/<p(\s[^>]*)?>([\s\S]*?)<\/p>/gi, (full, attrs = '', inner: string) => {
    if (attrs && attrs.trim()) return full;
    const promoted = promoteParagraph(inner);
    return promoted ?? full;
  });
}
