import { useEffect, useMemo, useState } from 'preact/hooks';
import { getBankIndex, hasMultipleTextbooks, topLevelChapters } from '@/domain/bank';
import {
  buildComposeHash,
  buildPracticeHubHash,
  buildPracticePath,
  buildPracticeSession,
  isRandomPracticeSession,
  isValidPracticeSession,
  parsePracticeRoute,
  resolvePracticePool,
  swapPracticeBatch,
  type PracticeSession,
} from '@/domain/practice';
import { Button, Card, PageHeader } from '@/design-system/components';
import { setActiveSubject, showToast, updateStudyState, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';
import { consumeRandomPracticeSession } from './ephemeral-session';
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

  // Ephemeral random sessions never enter state.practice (no resumable checkpoint).
  const [randomSession, setRandomSession] = useState<PracticeSession | null>(() =>
    parsedQuery.randomSessionRequested ? consumeRandomPracticeSession() : null,
  );
  useEffect(() => {
    if (!parsedQuery.randomSessionRequested || randomSession) return;
    const stashed = consumeRandomPracticeSession();
    if (stashed) setRandomSession(stashed);
  }, [parsedQuery.randomSessionRequested, randomSession]);

  // Local ephemeral chapter-navigation session for Level-4 direct question URLs (`#/practice/:s/:tb/:ch/:q`)
  const directScopeId = parsedQuery.sectionId || parsedQuery.focusedChapterId;
  const directKey = parsedQuery.focusedQuestionId
    ? `${parsedQuery.subjectId}|${parsedQuery.textbookId}|${directScopeId}`
    : '';
  const [directSession, setDirectSession] = useState<PracticeSession | null>(null);

  useEffect(() => {
    if (!parsedQuery.focusedQuestionId || !parsedQuery.subjectId || !directScopeId) {
      setDirectSession(null);
      return;
    }
    const bankIndex = getBankIndex(bank);
    const subjectName = bankIndex.subjects.get(parsedQuery.subjectId)?.name || '';
    const chapterName = bankIndex.chapters.get(parsedQuery.subjectId)?.get(directScopeId)?.name || '';
    const created = buildPracticeSession([parsedQuery.focusedQuestionId], {
      order: 'sequential',
      batchSize: 0,
      mode: 'explicit',
      scope: {
        subjectId: parsedQuery.subjectId,
        textbookId: parsedQuery.textbookId,
        chapterIds: [directScopeId],
        order: 'sequential',
        batchSize: 0,
      },
      title: `${subjectName}${chapterName ? ` · ${chapterName}` : ''}`,
    });
    setDirectSession(created);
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
        singleQuestion
        breadcrumb={
          <PracticeBreadcrumb
            subject={subjectMeta}
            textbookId={parsedQuery.textbookId}
            focusedChapter={chapterMeta}
            focusedSectionId={parsedQuery.sectionId}
            focusedQuestion={activeQMeta}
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
              sectionId: parsedQuery.sectionId || undefined,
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
              sectionId: parsedQuery.sectionId || undefined,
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

  const exitHrefForSession = (session: PracticeSession): string => {
    const scope = session.scope;
    const targetSubjectId = scope?.subjectId || parsedQuery.subjectId;
    const targetSubject = bank.subjects?.find((s: any) => s.id === targetSubjectId);
    if (scope?.origin === 'compose') {
      const allTopChapterIds = topLevelChapters(targetSubject).map(c => c.id);
      return buildComposeHash({
        subjectId: targetSubjectId,
        chapterIds: scope.chapterIds,
        allTopChapterIds,
        count: scope.batchSize,
        order: scope.order,
        type: scope.type,
        status: scope.status,
        search: scope.search,
        timeLimitMinutes: scope.timeLimitMinutes ?? null,
        aiDisabled: Boolean(scope.aiDisabled),
      });
    }
    const targetTextbookId = scope?.textbookId || parsedQuery.textbookId;
    const targetChapterId = scope?.chapterIds?.length === 1 ? scope.chapterIds[0] : '';
    const targetChapter = targetChapterId
      ? getBankIndex(bank).chapters.get(targetSubjectId)?.get(targetChapterId)
      : undefined;
    const targetParentId =
      targetChapter?.parentId && getBankIndex(bank).chapters.get(targetSubjectId)?.has(targetChapter.parentId)
        ? targetChapter.parentId
        : '';
    return buildPracticePath({
      subjectId: targetSubjectId,
      textbookId: hasMultipleTextbooks(targetSubject) || scope?.chapterIds?.length === 1 ? targetTextbookId : undefined,
      focusedChapterId: targetChapter ? targetParentId || targetChapter.id : undefined,
      sectionId: targetChapter && targetParentId ? targetChapter.id : undefined,
      type: scope?.type,
      status: scope?.status,
      search: scope?.search,
    });
  };

  const swapSession = (session: PracticeSession, apply: (next: PracticeSession) => void) => {
    const scope = session.scope;
    const livePoolIds =
      scope && scope.chapterIds.length > 0
        ? resolvePracticePool(bank, state, scope).map((q: any) => q.id)
        : [
            ...session.questionIds,
            ...(session.batch?.rest ?? []),
          ];
    const result = swapPracticeBatch(session, livePoolIds);
    if (result.changed) apply(result.session);
    showToast(result.message);
  };

  // Mode 2a: Ephemeral random session (`#/practice?session=random`), never persisted.
  if (parsedQuery.randomSessionRequested && randomSession) {
    return (
      <PracticeSessionView
        bank={bank}
        state={state}
        session={randomSession}
        canSwapBatch
        onUpdateSession={updater => setRandomSession(prev => (prev ? updater(prev) : prev))}
        onSwapBatch={() => swapSession(randomSession, setRandomSession)}
        onExitToHub={() => {
          const href = exitHrefForSession(randomSession);
          setRandomSession(null);
          navigate(href);
        }}
        onNavigate={navigate}
      />
    );
  }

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

    return (
      <PracticeSessionView
        bank={bank}
        state={state}
        session={resumableSession}
        canSwapBatch
        onUpdateSession={handleUpdateSession}
        onSwapBatch={() =>
          swapSession(resumableSession, next =>
            updateStudyState(
              prev => ({ ...prev, practice: next }),
              { immediate: true },
            ),
          )
        }
        onExitToHub={() => navigate(exitHrefForSession(resumableSession))}
        onNavigate={navigate}
      />
    );
  }

  // Mode 3: Practice Main Hub (`#/practice`, `#/practice/:subjectId`, `#/practice/:subjectId/:textbookId`, `#/practice/:subjectId/:textbookId/:chapterId`)
  const handleStartSession = (session: PracticeSession) => {
    if (isRandomPracticeSession(session)) {
      setRandomSession(session);
      navigate('#/practice?session=random');
      return;
    }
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
      resumableSession={resumableSession}
      navigate={navigate}
      onStartSession={handleStartSession}
    />
  );
}
