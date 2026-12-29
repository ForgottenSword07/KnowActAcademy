import { useEffect, useRef } from 'preact/hooks';
import { hydrateQuestionMedia, prepareRichHtml } from '@/infra/question-content';
import { loadMath, renderMathIn } from '@/infra/resources';

export function RichHtml({ html, class: className = '' }: { html: string; class?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = prepareRichHtml(html);
    let cancelled = false;
    void (async () => {
      await hydrateQuestionMedia(el);
      if (cancelled) return;
      try {
        await loadMath();
        if (!cancelled && el.isConnected) renderMathIn(el);
      } catch {
        /* KaTeX optional fallback */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [html]);

  return <div ref={ref} class={`rich-content ${className}`} />;
}
