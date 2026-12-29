import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  PART_LABELS,
  filterPapers,
  formatPaperTitle,
  formatSchoolSubtitle,
  getAvailableSubjects,
  getAvailableYears,
  getSchoolById,
  loadSavedExamSchool,
  normalizeFinalExamCatalog,
  resolveInitialSchool,
  saveExamSchool,
  type FinalExamPaperMeta,
  type NormalizedFinalExamCatalog,
} from '@/domain/final-exams';
import { fetchJSON, loadMath, renderMathIn } from '@/infra/resources';
import { resolveAssetURL } from '@/infra/app-base';
import { Button, Card, Chip, PageHeader, SegmentedButton } from '@/design-system/components';
import type { FeaturePageProps } from '@/registry/types';

function PaperReader({
  paper,
  subjectLabels,
  schoolName,
  onBack,
}: {
  paper: FinalExamPaperMeta;
  subjectLabels: Record<string, string>;
  schoolName?: string;
  onBack: () => void;
}) {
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

      <PageHeader
        title={formatPaperTitle(paper, subjectLabels)}
        subtitle={[schoolName, PART_LABELS[activePart] || activePart].filter(Boolean).join(' · ')}
      />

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

export default function FinalExamsPage({ path, query, navigate }: FeaturePageProps) {
  const [catalog, setCatalog] = useState<NormalizedFinalExamCatalog>(() => normalizeFinalExamCatalog({}));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [school, setSchool] = useState(() => {
    const initial = normalizeFinalExamCatalog({});
    return resolveInitialSchool(initial.schools, initial.defaultSchool, query.get('school'), loadSavedExamSchool());
  });
  const [subject, setSubject] = useState('');
  const [year, setYear] = useState('');

  const querySchool = query.get('school');

  const paperId = useMemo(() => {
    if (path.startsWith('/final-exams/')) return decodeURIComponent(path.slice('/final-exams/'.length));
    return '';
  }, [path]);

  useEffect(() => {
    fetchJSON(resolveAssetURL('./data/final-exams.json'), { timeout: 15000 })
      .then(res => {
        const normalized = normalizeFinalExamCatalog(res);
        setCatalog(normalized);
        setSchool(
          resolveInitialSchool(normalized.schools, normalized.defaultSchool, querySchool, loadSavedExamSchool()),
        );
      })
      .catch((err: any) => setError(err?.message || '无法加载历年真题索引'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!querySchool) return;
    if (catalog.schools.some(s => s.id === querySchool) && querySchool !== school) {
      setSchool(querySchool);
      setSubject('');
      setYear('');
    }
  }, [querySchool, catalog.schools]);

  const handleSchoolChange = (nextId: string) => {
    setSchool(nextId);
    setSubject('');
    setYear('');
    saveExamSchool(nextId);
  };

  const activePaper = useMemo(
    () => (paperId ? catalog.papers.find(p => p.id === paperId) ?? null : null),
    [catalog.papers, paperId],
  );

  const currentSchool = useMemo(
    () => getSchoolById(catalog.schools, school),
    [catalog.schools, school],
  );

  const schoolPapers = useMemo(
    () => catalog.papers.filter(p => p.school === school),
    [catalog.papers, school],
  );

  const availableSubjects = useMemo(
    () => getAvailableSubjects(schoolPapers, catalog.subjects),
    [schoolPapers, catalog.subjects],
  );

  const years = useMemo(
    () => getAvailableYears(schoolPapers, subject),
    [schoolPapers, subject],
  );

  const filtered = useMemo(
    () => filterPapers(catalog.papers, { school, subject, year }),
    [catalog.papers, school, subject, year],
  );

  const schoolOptions = useMemo(
    () => catalog.schools.map(s => ({ value: s.id, label: s.name })),
    [catalog.schools],
  );

  const schoolsWithPapers = useMemo(() => {
    const counts = new Map<string, number>();
    for (const paper of catalog.papers) {
      counts.set(paper.school, (counts.get(paper.school) ?? 0) + 1);
    }
    return catalog.schools
      .filter(s => s.id !== school && (counts.get(s.id) ?? 0) > 0)
      .map(s => ({ ...s, count: counts.get(s.id) ?? 0 }));
  }, [catalog.schools, catalog.papers, school]);

  if (activePaper) {
    return (
      <PaperReader
        paper={activePaper}
        subjectLabels={catalog.subjects}
        schoolName={getSchoolById(catalog.schools, activePaper.school)?.name}
        onBack={() => navigate('#/final-exams')}
      />
    );
  }

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="历年真题"
        subtitle={
          loading
            ? '各高校历年期末试卷（按需加载）'
            : formatSchoolSubtitle(currentSchool, availableSubjects, schoolPapers.length)
        }
        actions={
          catalog.schools.length > 1 ? (
            catalog.schools.length <= 4 ? (
              <SegmentedButton
                options={schoolOptions}
                value={school}
                onChange={handleSchoolChange}
                ariaLabel="切换学校历年真题"
              />
            ) : (
              <select
                aria-label="切换学校历年真题"
                value={school}
                onChange={e => handleSchoolChange((e.target as HTMLSelectElement).value)}
                class="h-10 rounded-full border border-outline-variant bg-surface-lowest px-4 text-[13px] font-medium text-on-surface outline-none focus:border-primary"
              >
                {catalog.schools.map(item => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            )
          ) : undefined
        }
      />

      {loading ? (
        <Card>
          <p class="py-8 text-center text-[14px] text-on-surface-variant">正在加载真题索引…</p>
        </Card>
      ) : error ? (
        <Card>
          <p class="text-[14px] text-error">{error}</p>
        </Card>
      ) : schoolPapers.length === 0 ? (
        <Card tone="low" class="space-y-4 py-10 text-center">
          <div class="space-y-1.5">
            <h2 class="text-[16px] font-semibold text-on-surface">
              {currentSchool?.name || '该校'}历年真题暂未收录
            </h2>
            <p class="text-[14px] text-on-surface-variant">
              已预留该校真题专区，后续收录试卷与解析后将在此展示。
            </p>
          </div>
          {schoolsWithPapers.length > 0 && (
            <div class="flex flex-wrap items-center justify-center gap-2 pt-1">
              {schoolsWithPapers.map(item => (
                <Button
                  key={item.id}
                  variant="tonal"
                  size="sm"
                  onClick={() => handleSchoolChange(item.id)}
                >
                  查看{item.name}真题（{item.count} 套）
                </Button>
              ))}
            </div>
          )}
        </Card>
      ) : (
        <>
          <Card tone="low" class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap gap-2">
              {[{ id: '', label: '全部科目' }, ...availableSubjects].map(item => (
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

          {filtered.length === 0 ? (
            <Card tone="low">
              <p class="py-6 text-center text-[14px] text-on-surface-variant">当前筛选条件下暂无试卷。</p>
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
                      <div class="truncate text-[14px] font-semibold text-on-surface">
                        {formatPaperTitle(paper, catalog.subjects)}
                      </div>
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
        </>
      )}
    </div>
  );
}
