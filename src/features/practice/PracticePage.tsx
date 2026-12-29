import { Suspense, lazy } from 'preact/compat';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { topLevelChapters } from '@/domain/bank';
import {
  buildPracticeHubHash,
  buildPracticeSession,
  isValidPracticeSession,
  parsePracticeQuery,
  resolvePracticePool,
  swapPracticeBatch,
  type PracticeSession,
} from '@/domain/practice';
import { Button, Card, PageHeader } from '@/design-system/components';
import { showToast, updateStudyState, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';
import PracticeHubView from './PracticeHubView';
import PracticeSessionView from './PracticeSessionView';

const AiPracticeView = lazy(() => import('./AiPracticeView'));

const EXPLICIT_BATCH_LIMIT = 20;

export default function PracticePage({ query, navigate }: FeaturePageProps) {
  const { bank, state, activeSubjectId } = useAppState();

  const parsedQuery = useMemo(
    () => parsePracticeQuery(query, bank, activeSubjectId),
    [query, bank, activeSubjectId],
  );

  // In-memory manual question exclusions per subject (persisted into session.scope.excludedIds when starting)
  const [excludedBySubject, setExcludedBySubject] = useState<Record<string, string[]>>({});
  const currentExcludedIds = excludedBySubject[parsedQuery.subjectId] ?? [];

  const handleToggleExclude = (questionId: string) => {
    const sid = parsedQuery.subjectId;
    if (!sid) return;
    setExcludedBySubject(prev => {
      const current = prev[sid] ?? [];
      const next = current.includes(questionId)
        ? current.filter(id => id !== questionId)
        : [...current, questionId];
      return { ...prev, [sid]: next };
    });
  };

  const handleClearExcluded = () => {
    const sid = parsedQuery.subjectId;
    if (!sid) return;
    setExcludedBySubject(prev => {
      if (!prev[sid]?.length) return prev;
      return { ...prev, [sid]: [] };
    });
  };

  // Local ephemeral session for explicit `?ids=...` deep links so we don't clobber saved hub sessions
  const idsKey = parsedQuery.explicitIds.join(',');
  const [explicitSession, setExplicitSession] = useState<PracticeSession | null>(null);

  useEffect(() => {
    if (!parsedQuery.explicitIds.length) {
      setExplicitSession(null);
      return;
    }
    const created = buildPracticeSession(parsedQuery.explicitIds, {
      order: parsedQuery.order,
      batchSize: parsedQuery.explicitIds.length > EXPLICIT_BATCH_LIMIT ? EXPLICIT_BATCH_LIMIT : 0,
      mode: 'explicit',
      title: '定向练习',
    });
    setExplicitSession(created);
  }, [idsKey, parsedQuery.order]);

  if (!bank.questions?.length) {
    return (
      <div class="space-y-4">
        <PageHeader title="刷题练习" subtitle="尚未加载题库" />
        <Card>
          <p class="text-[14px] text-on-surface-variant">题库索引暂未加载完成，请先返回概览或检查数据目录。</p>
          <div class="mt-4">
            <Button variant="filled" onClick={() => navigate('#/')}>
              返回概览
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // Mode 0: AI Question Generation & Temporary Single-Question Import/Practice (`#/practice?ai-gen=1`)
  if (query.get('ai-gen') === '1') {
    return (
      <Suspense
        fallback={
          <Card>
            <p class="py-10 text-center text-[14px] text-on-surface-variant">正在加载 AI 临时出题与单题练习…</p>
          </Card>
        }
      >
        <AiPracticeView
          bank={bank}
          state={state}
          query={query}
          onExitToHub={() => navigate(buildPracticeHubHash({ subjectId: parsedQuery.subjectId }))}
          onNavigate={navigate}
        />
      </Suspense>
    );
  }

  // Mode 1: Explicit `?ids=...` deep link from Review / Favorites / Spaced / Exams / Stats
  if (parsedQuery.explicitIds.length > 0 && explicitSession) {
    const canSwapExplicit = parsedQuery.explicitIds.length > EXPLICIT_BATCH_LIMIT;
    return (
      <PracticeSessionView
        bank={bank}
        state={state}
        session={explicitSession}
        canSwapBatch={canSwapExplicit}
        onUpdateSession={updater => {
          setExplicitSession(prev => (prev ? updater(prev) : prev));
        }}
        onSwapBatch={() => {
          if (!explicitSession) return;
          const result = swapPracticeBatch(explicitSession, parsedQuery.explicitIds);
          if (result.changed) setExplicitSession(result.session);
          showToast(result.message);
        }}
        onExitToHub={() =>
          navigate(buildPracticeHubHash({ subjectId: parsedQuery.subjectId }))
        }
        onNavigate={navigate}
      />
    );
  }

  const resumableSession = isValidPracticeSession(state.practice, bank)
    ? (state.practice as PracticeSession)
    : null;

  // Mode 2: Active persisted practice session (`#/practice?session=1`)
  if (parsedQuery.sessionRequested && resumableSession) {
    const handleUpdateSession = (
      updater: (prev: PracticeSession) => PracticeSession,
      immediate = false,
    ) => {
      updateStudyState(
        prev => {
          if (!prev.practice) return prev;
          return { ...prev, practice: updater(prev.practice as PracticeSession) };
        },
        { immediate },
      );
    };

    const handleSwapBatch = () => {
      const scope = resumableSession.scope;
      const livePoolIds =
        scope && scope.chapterIds.length > 0
          ? resolvePracticePool(bank, state, scope).map((q: any) => q.id)
          : [
              ...resumableSession.questionIds,
              ...(resumableSession.batch?.rest ?? []),
            ];
      const result = swapPracticeBatch(resumableSession, livePoolIds);
      if (result.changed) {
        updateStudyState(
          prev => ({ ...prev, practice: result.session }),
          { immediate: true },
        );
      }
      showToast(result.message);
    };

    const handleExitToHub = () => {
      const scope = resumableSession.scope;
      if (scope?.subjectId && scope.excludedIds?.length) {
        setExcludedBySubject(prev => ({
          ...prev,
          [scope.subjectId]: [...(scope.excludedIds ?? [])],
        }));
      }
      const targetSubject = bank.subjects?.find((s: any) => s.id === (scope?.subjectId || parsedQuery.subjectId));
      const allTopChapterIds = topLevelChapters(targetSubject).map(c => c.id);
      navigate(
        buildPracticeHubHash({
          subjectId: scope?.subjectId || parsedQuery.subjectId,
          chapterIds: scope?.chapterIds,
          allTopChapterIds,
          count: scope?.batchSize,
          order: scope?.order,
          type: scope?.type,
          status: scope?.status,
          search: scope?.search,
        }),
      );
    };

    return (
      <PracticeSessionView
        bank={bank}
        state={state}
        session={resumableSession}
        canSwapBatch
        onUpdateSession={handleUpdateSession}
        onSwapBatch={handleSwapBatch}
        onExitToHub={handleExitToHub}
        onNavigate={navigate}
      />
    );
  }

  // Mode 3: Practice Main Hub (`#/practice`)
  const handleStartSession = (session: PracticeSession) => {
    updateStudyState(
      prev => ({ ...prev, practice: session }),
      { immediate: true },
    );
    navigate('#/practice?session=1');
  };

  return (
    <PracticeHubView
      bank={bank}
      state={state}
      parsedQuery={parsedQuery}
      excludedIds={currentExcludedIds}
      resumableSession={resumableSession}
      navigate={navigate}
      onToggleExclude={handleToggleExclude}
      onClearExcluded={handleClearExcluded}
      onStartSession={handleStartSession}
    />
  );
}
