import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { enhanceMathExpression } from '@/infra/math-display';
import { loadMath } from '@/infra/resources';

type MathToken =
  | { kind: 'text'; value: string }
  | { kind: 'inline-math'; expr: string }
  | { kind: 'block-math'; expr: string };

function tokenizeMath(input: string): MathToken[] {
  const tokens: MathToken[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<!\\)\$([^$\n]+?)(?<!\\)\$/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(input)) !== null) {
    if (match.index > last) {
      tokens.push({ kind: 'text', value: input.slice(last, match.index) });
    }
    if (match[1] !== undefined) {
      tokens.push({ kind: 'block-math', expr: match[1].trim() });
    } else if (match[2] !== undefined) {
      tokens.push({ kind: 'block-math', expr: match[2].trim() });
    } else if (match[3] !== undefined) {
      tokens.push({ kind: 'inline-math', expr: match[3].trim() });
    } else if (match[4] !== undefined) {
      tokens.push({ kind: 'inline-math', expr: match[4].trim() });
    }
    last = re.lastIndex;
  }
  if (last < input.length) {
    tokens.push({ kind: 'text', value: input.slice(last) });
  }
  return tokens;
}

function renderInlineFormatting(text: string, keyPrefix: string): ComponentChildren[] {
  // Handle **bold** and `code` purely as Preact nodes
  const out: ComponentChildren[] = [];
  const re = /\*\*([^*]+?)\*\*|`([^`]+?)`/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) {
      out.push(text.slice(last, match.index));
    }
    if (match[1] !== undefined) {
      out.push(
        <strong key={`${keyPrefix}-b-${idx++}`} class="font-semibold text-on-surface">
          {match[1]}
        </strong>,
      );
    } else if (match[2] !== undefined) {
      out.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          class="rounded bg-surface-container px-1.5 py-0.5 font-mono text-[12.5px] text-on-surface"
        >
          {match[2]}
        </code>,
      );
    }
    last = re.lastIndex;
  }
  if (last < text.length) {
    out.push(text.slice(last));
  }
  return out;
}

function KatexSpan({ expr, displayMode }: { expr: string; displayMode: boolean }) {
  const katex = (globalThis as any).katex;
  const html = useMemo(() => {
    if (!katex || typeof katex.renderToString !== 'function') return null;
    try {
      return katex.renderToString(enhanceMathExpression(expr, { displayMode }), {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
        trust: false,
      });
    } catch {
      return null;
    }
  }, [katex, expr, displayMode]);

  if (!html) {
    return displayMode ? (
      <div class="my-1.5 overflow-x-auto rounded-lg bg-surface-container/60 px-3 py-2 font-mono text-[13px]">
        {expr}
      </div>
    ) : (
      <code class="font-mono text-[13px]">{expr}</code>
    );
  }

  return displayMode ? (
    <div
      class="my-2 overflow-x-auto py-0.5"
      // Strictly KaTeX output generated with `trust: false`
      dangerouslySetInnerHTML={{ __html: html }}
    />
  ) : (
    <span
      class="inline-block align-baseline"
      // Strictly KaTeX output generated with `trust: false`
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/** Lazily load KaTeX once for safe math rendering in AI/imported text views. */
export function useKatexReady(): boolean {
  const [ready, setReady] = useState(() => typeof (globalThis as any).katex?.renderToString === 'function');

  useEffect(() => {
    if (ready) return;
    let alive = true;
    void loadMath()
      .then(() => {
        if (alive && typeof (globalThis as any).katex?.renderToString === 'function') {
          setReady(true);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [ready]);

  return ready;
}

/**
 * XSS-safe AI Markdown & KaTeX Renderer (ZERO innerHTML on raw AI/imported text).
 * Only KaTeX output generated with `trust: false` enters the DOM.
 */
export function SafeAiText({
  text,
  katexReady,
  class: className = '',
}: {
  text: string;
  katexReady: boolean;
  class?: string;
}) {
  const tokens = useMemo(() => tokenizeMath(text), [text, katexReady]);

  return (
    <div class={`space-y-1 text-[14px] leading-relaxed text-on-surface break-words whitespace-pre-wrap ${className}`}>
      {tokens.map((tok, i) => {
        if (tok.kind === 'block-math') {
          return <KatexSpan key={i} expr={tok.expr} displayMode={true} />;
        }
        if (tok.kind === 'inline-math') {
          return <KatexSpan key={i} expr={tok.expr} displayMode={false} />;
        }
        let value = tok.value;
        if (i > 0 && tokens[i - 1].kind === 'block-math' && value.startsWith('\n')) {
          value = value.slice(1);
        }
        if (i < tokens.length - 1 && tokens[i + 1].kind === 'block-math' && value.endsWith('\n')) {
          value = value.slice(0, -1);
        }
        if (!value) return null;
        return <span key={i}>{renderInlineFormatting(value, `t-${i}`)}</span>;
      })}
    </div>
  );
}
