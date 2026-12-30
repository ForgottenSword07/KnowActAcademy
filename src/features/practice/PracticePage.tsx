import { useEffect, useMemo, useState } from 'preact/hooks';
import { getBankIndex, hasMultipleTextbooks, topLevelChapters } from '@/domain/bank';
import {
  buildPracticeHubHash,
  buildPracticePath,
  buildPracticeSession,
  isValidPracticeSession,
  parsePracticeRoute,
  resolvePracticePool,
  swapPracticeBatch,
  type PracticeSession,
} from '@/domain/practice';
import { Button, Card, PageHeader } from '@/design-system/components';
import { setActiveSubject, showToast, updateStudyState, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';
import { PracticeBreadcrumb } from './PracticeBreadcrumb';
import PracticeHubView from './PracticeHubView';
import PracticeSessionView from './PracticeSessionView';

const EXPLICIT_BATCH_LIMIT = 20;

export default function PracticePage({ path, query, navigate }: FeaturePageProps) {
  const { bank, state, activeSubjectId } = useAppState();

  const parsedQuery = useMemo(
    () => parsePracticeRoute(path, query, bank, activeSubjectId, state.studySettings),
    [path, query, bank, activeSubjectId, state.studySettings],
  );

  useEffect(() => {
    if (parsedQuery.subjectId && parsedQuery.routeDepth !== 'root' && parsedQuery.subjectId !== activeSubjectId) {
      setActiveSubject(parsedQuery.subjectId);
    }
  }, [parsedQuery.subjectId, parsedQuery.routeDepth, activeSubjectId]);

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

  // Local ephemeral chapter-navigation session for Level-4 direct question URLs (`#/practice/:s/:tb/:ch/:q`)
  const directKey = parsedQuery.focusedQuestionId
    ? `${parsedQuery.subjectId}|${parsedQuery.textbookId}|${parsedQuery.focusedChapterId}`
    : '';
  const [directSession, setDirectSession] = useState<PracticeSession | null>(null);

  useEffect(() => {
    if (!parsedQuery.focusedQuestionId || !parsedQuery.subjectId || !parsedQuery.focusedChapterId) {
      setDirectSession(null);
      return;
    }
    const chapterPool = resolvePracticePool(
      bank,
      state,
      {
        subjectId: parsedQuery.subjectId,
        textbookId: parsedQuery.textbookId,
        chapterIds: [parsedQuery.focusedChapterId],
      },
      { applyExclusions: false },
    );
    const poolIds = chapterPool.map((q: any) => q.id);
    if (!poolIds.includes(parsedQuery.focusedQuestionId)) {
      poolIds.unshift(parsedQuery.focusedQuestionId);
    }
    const targetIdx = Math.max(0, poolIds.indexOf(parsedQuery.focusedQuestionId));
    setDirectSession(prev => {
      if (
        prev &&
        prev.scope?.subjectId === parsedQuery.subjectId &&
        prev.scope?.textbookId === parsedQuery.textbookId &&
        prev.scope?.chapterIds?.[0] === parsedQuery.focusedChapterId &&
        prev.questionIds.includes(parsedQuery.focusedQuestionId)
      ) {
        return prev.index === targetIdx ? prev : { ...prev, index: targetIdx };
      }
      const bankIndex = getBankIndex(bank);
      const subjectName = bankIndex.subjects.get(parsedQuery.subjectId)?.name || '';
      const chapterName = bankIndex.chapters.get(parsedQuery.subjectId)?.get(parsedQuery.focusedChapterId)?.name || '';
      const created = buildPracticeSession(poolIds, {
        order: 'sequential',
        batchSize: 0,
        mode: 'explicit',
        scope: {
          subjectId: parsedQuery.subjectId,
          textbookId: parsedQuery.textbookId,
          chapterIds: [parsedQuery.focusedChapterId],
          order: 'sequential',
          batchSize: 0,
        },
        title: `${subjectName}${chapterName ? ` · ${chapterName}` : ''}`,
      });
      return created ? { ...created, index: targetIdx } : null;
    });
  }, [directKey, parsedQuery.focusedQuestionId, bank]);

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

  // Mode 1.5: Direct Level-4 Question URL (`#/practice/:subjectId/:textbookId/:chapterId/:questionId`)
  if (parsedQuery.focusedQuestionId && directSession) {
    const bankIndex = getBankIndex(bank);
    const subjectMeta = bankIndex.subjects.get(parsedQuery.subjectId);
    const chapterMeta = bankIndex.chapters.get(parsedQuery.subjectId)?.get(parsedQuery.focusedChapterId);
    const activeQId = directSession.questionIds[directSession.index] ?? parsedQuery.focusedQuestionId;
    const activeQMeta = bankIndex.questions.get(activeQId);

    return (
      <PracticeSessionView
        bank={bank}
        state={state}
        session={directSession}
        canSwapBatch={false}
        breadcrumb={
          <PracticeBreadcrumb
            subject={subjectMeta}
            textbookId={parsedQuery.textbookId}
            focusedChapter={chapterMeta}
            focusedQuestion={activeQMeta}
            questionPosition={{ index: directSession.index, total: directSession.questionIds.length }}
            navigate={navigate}
          />
        }
        onQuestionChange={nextQuestionId => {
          if (!nextQuestionId || nextQuestionId === parsedQuery.focusedQuestionId) return;
          navigate(
            buildPracticePath({
              subjectId: parsedQuery.subjectId,
              textbookId: parsedQuery.textbookId,
              focusedChapterId: parsedQuery.focusedChapterId,
              focusedQuestionId: nextQuestionId,
            }),
          );
        }}
        onUpdateSession={updater => {
          setDirectSession(prev => (prev ? updater(prev) : prev));
        }}
        onSwapBatch={() => {}}
        onExitToHub={() =>
          navigate(
            buildPracticePath({
              subjectId: parsedQuery.subjectId,
              textbookId: parsedQuery.textbookId,
              focusedChapterId: parsedQuery.focusedChapterId,
            }),
          )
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
      const targetTextbookId = scope?.textbookId || parsedQuery.textbookId;
      const allTopChapterIds = topLevelChapters(targetSubject, targetTextbookId).map(c => c.id);
      navigate(
        buildPracticeHubHash({
          subjectId: scope?.subjectId || parsedQuery.subjectId,
          ...(hasMultipleTextbooks(targetSubject) ? { textbookId: targetTextbookId } : {}),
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

  // Mode 3: Practice Main Hub (`#/practice`, `#/practice/:subjectId`, `#/practice/:subjectId/:textbookId`, `#/practice/:subjectId/:textbookId/:chapterId`)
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
