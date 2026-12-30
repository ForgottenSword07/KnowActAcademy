import { useEffect, useRef } from 'preact/hooks';
import { promoteDisplayMathHtml, type RichMathMode } from '@/infra/math-display';
import { hydrateQuestionMedia, prepareRichHtml } from '@/infra/question-content';
import { loadMath, renderMathIn } from '@/infra/resources';

export function RichHtml({
  html,
  class: className = '',
  mathMode = 'full',
}: {
  html: string;
  class?: string;
  mathMode?: RichMathMode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = promoteDisplayMathHtml(prepareRichHtml(html), mathMode);
    let cancelled = false;
    void (async () => {
      await hydrateQuestionMedia(el);
      if (cancelled) return;
      try {
        await loadMath();
        if (!cancelled && el.isConnected) renderMathIn(el, { compact: mathMode === 'compact' });
      } catch {
        /* KaTeX optional fallback */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [html, mathMode]);

  return <div ref={ref} class={`rich-content ${className}`} />;
}
