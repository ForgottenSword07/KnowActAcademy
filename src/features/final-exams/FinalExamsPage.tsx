import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { fetchJSON, loadMath, renderMathIn } from '@/infra/resources';
import { resolveAssetURL } from '@/infra/app-base';
import { Button, Card, Chip, PageHeader } from '@/design-system/components';
import type { FeaturePageProps } from '@/registry/types';

const SUBJECT_LABELS: Record<string, string> = {
  calculus: '高等数学（上）',
  linear: '线性代数',
};
const TERM_LABELS: Record<string, string> = { fall: '秋季', spring: '春季' };
const PART_LABELS: Record<string, string> = {
  paper: '试卷',
  answers: '参考答案',
  solutions: '自编参考答案',
  combined: '题答合订',
};

interface PaperMeta {
  id: string;
  subject: string;
  year: string;
  term: string;
  version: string;
  parts: Record<string, number>;
  revision: string;
}

function paperTitle(paper: PaperMeta) {
  return [SUBJECT_LABELS[paper.subject] || paper.subject, paper.year, TERM_LABELS[paper.term], paper.version && `${paper.version} 卷`]
    .filter(Boolean)
    .join(' · ');
}

function PaperReader({ paper, onBack }: { paper: PaperMeta; onBack: () => void }) {
  const partKeys = Object.keys(paper.parts);
  const [activePart, setActivePart] = useState(paper.parts.paper ? 'paper' : partKeys[0] || 'paper');
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError('');
    fetchJSON(resolveAssetURL(`./final-exams/${paper.id}.${paper.revision}.json`), { timeout: 25000 })
      .then(res => {
        if (!cancelled) setData(res);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message || '无法加载试卷内容');
      });
    return () => {
      cancelled = true;
    };
  }, [paper.id, paper.revision]);

  const rawPart = data?.parts?.[activePart];
  const pages: any[] = Array.isArray(rawPart) ? rawPart : rawPart?.pages ?? [];

  useEffect(() => {
    const el = bodyRef.current;
    if (!el || !pages.length) return;
    let cancelled = false;
    loadMath()
      .then(() => {
        if (!cancelled && el.isConnected) renderMathIn(el);
      })
      .catch(() => {
        /* KaTeX optional */
      });
    return () => {
      cancelled = true;
    };
  }, [data, activePart]);

  return (
    <div class="space-y-5 md-enter">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outlined" size="sm" icon="arrowLeft" onClick={onBack}>
          返回真题列表
        </Button>
        <div class="flex flex-wrap gap-2">
          {partKeys.map(key => (
            <Button
              key={key}
              variant={activePart === key ? 'filled' : 'outlined'}
              size="sm"
              onClick={() => setActivePart(key)}
            >
              {PART_LABELS[key] || key}（{paper.parts[key]} 页）
            </Button>
          ))}
        </div>
      </div>

      <PageHeader title={paperTitle(paper)} subtitle={`${PART_LABELS[activePart] || activePart}`} />

      {error ? (
        <Card>
          <p class="text-[14px] text-error">{error}</p>
        </Card>
      ) : !data ? (
        <Card>
          <p class="py-10 text-center text-[14px] text-on-surface-variant">正在加载试卷与公式…</p>
        </Card>
      ) : (
        <div ref={bodyRef} class="space-y-4 rich-content">
          {pages.map((page: any, pIdx: number) => (
            <Card key={pIdx} padding="lg" class="space-y-2">
              <div class="text-[12px] font-medium text-on-surface-variant pb-2 border-b border-outline-variant/50">
                第 {pIdx + 1} / {pages.length} 页
              </div>
              {(page.columns ?? []).map((col: any[], cIdx: number) => (
                <div key={cIdx} class="space-y-1.5 text-[15px] leading-relaxed">
                  {col.map((line: any[], lIdx: number) => {
                    if (!line?.length) return null;
                    if (line[0][0] === 'fig') {
                      const [, caption, scan] = line[0];
                      return (
                        <figure key={lIdx} class="my-3">
                          <img
                            src={`data:image/webp;base64,${scan}`}
                            alt={caption || '原卷插图'}
                            class="max-w-full rounded-lg border border-outline-variant/50"
                          />
                        </figure>
                      );
                    }
                    const standalone = line.length === 1 && line[0][0] !== 't';
                    return (
                      <p key={lIdx} class={standalone ? 'my-2 overflow-x-auto' : 'my-1'}>
                        {line.map(([kind, text, scan]: [string, string, string?], tIdx: number) => {
                          if (kind === 't') return <span key={tIdx}>{text}</span>;
                          if (kind === 'u' && scan) {
                            return (
                              <img
                                key={tIdx}
                                src={`data:image/webp;base64,${scan}`}
                                alt="公式原图"
                                class="inline-block max-h-12 align-middle mx-0.5"
                              />
                            );
                          }
                          return <span key={tIdx}>{standalone ? `\\[${text}\\]` : `\\(${text}\\)`}</span>;
                        })}
                      </p>
                    );
                  })}
                </div>
              ))}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export default function FinalExamsPage({ path, navigate }: FeaturePageProps) {
  const [papers, setPapers] = useState<PaperMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [subject, setSubject] = useState('');
  const [year, setYear] = useState('');

  const paperId = useMemo(() => {
    if (path.startsWith('/final-exams/')) return decodeURIComponent(path.slice('/final-exams/'.length));
    return '';
  }, [path]);

  useEffect(() => {
    fetchJSON(resolveAssetURL('./data/final-exams.json'), { timeout: 15000 })
      .then(res => setPapers(res.papers ?? []))
      .catch((err: any) => setError(err?.message || '无法加载历年真题索引'))
      .finally(() => setLoading(false));
  }, []);

  const activePaper = useMemo(
    () => (paperId ? papers.find(p => p.id === paperId) ?? null : null),
    [papers, paperId],
  );

  const years = useMemo(() => {
    const scope = subject ? papers.filter(p => p.subject === subject) : papers;
    return [...new Set(scope.map(p => p.year))].sort().reverse();
  }, [papers, subject]);

  const filtered = useMemo(
    () =>
      papers
        .filter(p => (!subject || p.subject === subject) && (!year || p.year === year))
        .sort((a, b) => b.year.localeCompare(a.year) || a.subject.localeCompare(b.subject)),
    [papers, subject, year],
  );

  if (activePaper) {
    return <PaperReader paper={activePaper} onBack={() => navigate('#/final-exams')} />;
  }

  return (
    <div class="space-y-6 md-enter">
      <PageHeader title="历年真题" subtitle="东北大学高等数学（上）与线性代数期末试卷（按需加载）" />

      <Card tone="low" class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap gap-2">
          {[
            { id: '', label: '全部科目' },
            { id: 'calculus', label: '高等数学（上）' },
            { id: 'linear', label: '线性代数' },
          ].map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSubject(item.id);
                setYear('');
              }}
              class={`md-press rounded-full px-3.5 py-1.5 text-[13px] font-medium cursor-pointer ${
                subject === item.id
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'bg-surface-lowest border border-outline-variant/60 text-on-surface-variant hover:bg-surface-container'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <select
          aria-label="筛选学年"
          value={year}
          onChange={e => setYear((e.target as HTMLSelectElement).value)}
          class="h-9 rounded-full border border-outline-variant bg-surface-lowest px-3.5 text-[13px] text-on-surface outline-none focus:border-primary"
        >
          <option value="">全部学年</option>
          {years.map(y => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </Card>

      {loading ? (
        <Card>
          <p class="py-8 text-center text-[14px] text-on-surface-variant">正在加载真题索引…</p>
        </Card>
      ) : error ? (
        <Card>
          <p class="text-[14px] text-error">{error}</p>
        </Card>
      ) : (
        <div class="grid gap-3 sm:grid-cols-2">
          {filtered.map(paper => {
            const badge = paper.parts.combined
              ? '题答合订'
              : paper.parts.solutions
                ? '含自编参考答案'
                : paper.parts.answers
                  ? '含参考答案'
                  : '仅试卷';
            return (
              <a
                key={paper.id}
                href={`#/final-exams/${encodeURIComponent(paper.id)}`}
                class="md-press flex items-center justify-between gap-3 rounded-2xl border border-outline-variant/60 bg-surface-lowest px-4 py-3.5 hover:bg-surface-container transition-colors"
              >
                <div class="min-w-0 space-y-1">
                  <div class="truncate text-[14px] font-semibold text-on-surface">{paperTitle(paper)}</div>
                  <div class="flex items-center gap-2">
                    <Chip tone={paper.parts.answers || paper.parts.solutions || paper.parts.combined ? 'success' : 'neutral'}>
                      {badge}
                    </Chip>
                  </div>
                </div>
                <span class="shrink-0 text-[13px] font-medium text-primary">查看</span>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
