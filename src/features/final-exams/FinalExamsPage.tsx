import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  PART_LABELS,
  filterPapers,
  formatPaperTitle,
  formatSchoolSubtitle,
  getAvailableSubjects,
  getAvailableYears,
  getPageScanImagePath,
  getPageSourcePdfPath,
  getPaperSourceArchives,
  getSchoolById,
  hasReadableParts,
  isPracticeCapablePaper,
  loadSavedExamSchool,
  normalizeFinalExamCatalog,
  normalizeFinalExamQuestions,
  resolveInitialSchool,
  saveExamSchool,
  type FinalExamPaperMeta,
  type NormalizedFinalExamCatalog,
} from '@/domain/final-exams';
import { fetchJSON, loadMath, renderMathIn } from '@/infra/resources';
import { resolveAssetURL } from '@/infra/app-base';
import { normalizeStudySettings } from '@/infra/preferences';
import { useAppState } from '@/state/store';
import { Button, Card, Chip, PageHeader, SegmentedButton } from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import type { FeaturePageProps } from '@/registry/types';
import FinalExamPracticeView from './FinalExamPracticeView';

function PaperReader({
  paper,
  subjectLabels,
  schoolName,
  initialMode,
  onBack,
  onNavigate,
}: {
  paper: FinalExamPaperMeta;
  subjectLabels: Record<string, string>;
  schoolName?: string;
  initialMode?: string | null;
  onBack: () => void;
  onNavigate: (href: string) => void;
}) {
  const metaPartKeys = Object.keys(paper.parts ?? {}).filter(k => (paper.parts[k] ?? 0) > 0);
  const [activePart, setActivePart] = useState(
    paper.parts?.paper ? 'paper' : metaPartKeys[0] || 'paper',
  );
  const [viewMode, setViewMode] = useState<'practice' | 'reader'>(() => {
    if (isPracticeCapablePaper(paper) && initialMode !== 'reader') return 'practice';
    if (metaPartKeys.length > 0) return 'reader';
    return 'practice';
  });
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

  const parsedQuestions = useMemo(() => normalizeFinalExamQuestions(data), [data]);
  const sourceArchives = useMemo(() => getPaperSourceArchives(data), [data]);
  const readerPartKeys = useMemo(() => {
    if (!data?.parts || typeof data.parts !== 'object') return metaPartKeys;
    return Object.keys(data.parts).filter(key => {
      const raw = data.parts[key];
      const list = Array.isArray(raw) ? raw : raw?.pages;
      return Array.isArray(list) && list.length > 0;
    });
  }, [data, paper.parts]);

  const hasPractice = parsedQuestions.questions.length > 0;
  const hasReader = readerPartKeys.length > 0;

  useEffect(() => {
    if (!data) return;
    if (hasPractice && !(initialMode === 'reader' && hasReader)) {
      setViewMode('practice');
    } else if (hasReader) {
      setViewMode('reader');
      if (!readerPartKeys.includes(activePart)) {
        setActivePart(readerPartKeys.includes('paper') ? 'paper' : readerPartKeys[0]);
      }
    }
  }, [data, hasPractice, hasReader, initialMode, paper.id, paper.revision]);

  const rawPart = data?.parts?.[activePart];
  const pages: any[] = Array.isArray(rawPart) ? rawPart : rawPart?.pages ?? [];
  const paperTitle = formatPaperTitle(paper, subjectLabels);

  useEffect(() => {
    if (viewMode !== 'reader') return;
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
  }, [data, activePart, viewMode]);

  return (
    <div class="space-y-5 md-enter">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outlined" size="sm" icon="arrowLeft" onClick={onBack}>
          返回真题列表
        </Button>
        <div class="flex flex-wrap items-center gap-2">
          {data && hasPractice && hasReader && (
            <SegmentedButton
              ariaLabel="切换试卷模式"
              value={viewMode}
              onChange={next => setViewMode(next as 'practice' | 'reader')}
              options={[
                { value: 'practice', label: `互动答题（${parsedQuestions.questions.length} 题）` },
                { value: 'reader', label: '原卷阅读' },
              ]}
            />
          )}
          {(!data || viewMode === 'reader') &&
            readerPartKeys.map(key => (
              <Button
                key={key}
                variant={activePart === key ? 'filled' : 'outlined'}
                size="sm"
                onClick={() => setActivePart(key)}
              >
                {PART_LABELS[key] || key}（{paper.parts[key] ?? 0} 页）
              </Button>
            ))}
        </div>
      </div>

      <PageHeader
        title={paperTitle}
        subtitle={[
          schoolName,
          data && viewMode === 'practice' && hasPractice
            ? `互动答题 · 共 ${parsedQuestions.questions.length} 题`
            : hasReader
              ? PART_LABELS[activePart] || activePart
              : undefined,
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          sourceArchives.length > 0 ? (
            <div class="flex flex-wrap items-center gap-2">
              {sourceArchives.map(archive => (
                <a
                  key={archive.sourceId}
                  href={resolveAssetURL(archive.path)}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="md-press inline-flex h-9 items-center gap-1.5 rounded-full border border-outline-variant bg-surface-lowest px-3.5 text-[13px] font-medium text-primary hover:bg-surface-container transition-colors"
                >
                  <Icon name="fileText" size={15} />
                  <span>{archive.label}</span>
                </a>
              ))}
            </div>
          ) : undefined
        }
      />

      {error ? (
        <Card>
          <p class="text-[14px] text-error">{error}</p>
        </Card>
      ) : !data ? (
        <Card>
          <p class="py-10 text-center text-[14px] text-on-surface-variant">正在加载试卷与公式…</p>
        </Card>
      ) : viewMode === 'practice' && hasPractice ? (
        <FinalExamPracticeView
          paper={paper}
          paperTitle={paperTitle}
          schoolName={schoolName}
          subjectLabel={subjectLabels[paper.subject] || paper.subject}
          questions={parsedQuestions.questions}
          hasReaderFallback={hasReader}
          onSwitchToReader={() => setViewMode('reader')}
          onBack={onBack}
          onNavigate={onNavigate}
        />
      ) : !hasReader ? (
        <Card>
          <p class="py-8 text-center text-[14px] text-error">
            {parsedQuestions.invalidReason || '该试卷暂无可展示的内容'}
          </p>
        </Card>
      ) : (
        <div ref={bodyRef} class="space-y-4 rich-content">
          {parsedQuestions.invalidReason && (
            <Card tone="low">
              <p class="text-[13px] text-on-warning-container">
                提示：该试卷的互动题目格式暂不可用（{parsedQuestions.invalidReason}），已自动回退到原卷阅读。
              </p>
            </Card>
          )}
          {pages.map((page: any, pIdx: number) => {
            const pagePdfPath = getPageSourcePdfPath(page.source, page.number);
            const pageScanPath =
              activePart !== 'solutions' ? getPageScanImagePath(page.source, page.number) : '';
            return (
            <Card key={pIdx} padding="lg" class="space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-outline-variant/50 text-[12px] font-medium text-on-surface-variant">
                <span>第 {pIdx + 1} / {pages.length} 页</span>
                {(pagePdfPath || pageScanPath) && (
                  <div class="flex flex-wrap items-center gap-3">
                    {pageScanPath && (
                      <a
                        href={resolveAssetURL(pageScanPath)}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="text-primary hover:underline"
                      >
                        本页扫描图
                      </a>
                    )}
                    {pagePdfPath && (
                      <a
                        href={resolveAssetURL(pagePdfPath)}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="text-primary hover:underline"
                      >
                        原档 PDF（第 {page.number} 页）
                      </a>
                    )}
                  </div>
                )}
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
                    if (line.length === 1 && line[0][0] === 'd') {
                      return (
                        <div key={lIdx} class="math-block my-2 overflow-x-auto">
                          {`\\[${line[0][1]}\\]`}
                        </div>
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
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function FinalExamsPage({ path, query, navigate }: FeaturePageProps) {
  const { state } = useAppState();
  const preferredSchool = normalizeStudySettings(state.studySettings).school;
  const [catalog, setCatalog] = useState<NormalizedFinalExamCatalog>(() => normalizeFinalExamCatalog({}));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [school, setSchool] = useState(() => {
    const initial = normalizeFinalExamCatalog({});
    return resolveInitialSchool(
      initial.schools,
      initial.defaultSchool,
      query.get('school'),
      loadSavedExamSchool(),
      preferredSchool,
    );
  });
  const [subject, setSubject] = useState('');
  const [year, setYear] = useState('');
  const [practiceOnly, setPracticeOnly] = useState(false);

  const querySchool = query.get('school');
  const queryMode = query.get('mode');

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
          resolveInitialSchool(
            normalized.schools,
            normalized.defaultSchool,
            querySchool,
            loadSavedExamSchool(),
            preferredSchool,
          ),
        );
      })
      .catch((err: any) => setError(err?.message || '无法加载历年真题索引'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (querySchool || loadSavedExamSchool()) return;
    const next = resolveInitialSchool(
      catalog.schools,
      catalog.defaultSchool,
      null,
      null,
      preferredSchool,
    );
    if (next && next !== school) {
      setSchool(next);
      setSubject('');
      setYear('');
      setPracticeOnly(false);
    }
  }, [preferredSchool, catalog.schools, catalog.defaultSchool, querySchool]);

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
    setPracticeOnly(false);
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

  const hasMixedPracticePapers = useMemo(() => {
    let practice = 0;
    let readerOnly = 0;
    for (const p of schoolPapers) {
      if (isPracticeCapablePaper(p)) practice += 1;
      else readerOnly += 1;
    }
    return practice > 0 && readerOnly > 0;
  }, [schoolPapers]);

  const filtered = useMemo(() => {
    const list = filterPapers(catalog.papers, { school, subject, year });
    return practiceOnly && hasMixedPracticePapers
      ? list.filter(p => isPracticeCapablePaper(p))
      : list;
  }, [catalog.papers, school, subject, year, practiceOnly, hasMixedPracticePapers]);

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
        initialMode={queryMode}
        onBack={() => navigate('#/final-exams')}
        onNavigate={navigate}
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

            <div class="flex flex-wrap items-center gap-2">
              {hasMixedPracticePapers && (
                <button
                  type="button"
                  aria-pressed={practiceOnly}
                  onClick={() => setPracticeOnly(v => !v)}
                  class={`md-press h-9 rounded-full border px-3.5 text-[13px] font-medium cursor-pointer ${
                    practiceOnly
                      ? 'border-primary bg-primary-container text-on-primary-container'
                      : 'border-outline-variant bg-surface-lowest text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  仅看可在线作答
                </button>
              )}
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
            </div>
          </Card>

          {filtered.length === 0 ? (
            <Card tone="low">
              <p class="py-6 text-center text-[14px] text-on-surface-variant">当前筛选条件下暂无试卷。</p>
            </Card>
          ) : (
            <div class="grid gap-3 sm:grid-cols-2">
              {filtered.map(paper => {
                const canPractice = isPracticeCapablePaper(paper);
                const canRead = hasReadableParts(paper);
                const badge = paper.parts.combined
                  ? '题答合订'
                  : paper.parts.solutions
                    ? '含自编参考答案'
                    : paper.parts.answers
                      ? '含参考答案'
                      : '仅试卷';
                const actionLabel =
                  canPractice && canRead ? '作答 / 查看' : canPractice ? '在线作答' : '查看';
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
                      <div class="flex flex-wrap items-center gap-2">
                        {canPractice && (
                          <Chip tone="primary">可在线作答 · {paper.questionCount} 题</Chip>
                        )}
                        {canRead && (
                          <Chip tone={paper.parts.answers || paper.parts.solutions || paper.parts.combined ? 'success' : 'neutral'}>
                            {badge}
                          </Chip>
                        )}
                      </div>
                    </div>
                    <span class="shrink-0 text-[13px] font-medium text-primary">{actionLabel}</span>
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
