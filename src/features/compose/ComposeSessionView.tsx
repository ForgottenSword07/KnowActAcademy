import {
  resolvePracticePool,
  swapPracticeBatch,
  type PracticeSession,
} from '@/domain/practice';
import { showToast } from '@/state/store';
import QuestionSessionView from '@/shared/QuestionSessionView';

interface ComposeSessionViewProps {
  bank: any;
  state: any;
  session: PracticeSession;
  onUpdateSession: (updater: (prev: PracticeSession) => PracticeSession, immediate?: boolean) => void;
  onReplaceSession: (session: PracticeSession) => void;
  onExit: () => void;
  navigate: (href: string) => void;
}

export default function ComposeSessionView({
  bank,
  state,
  session,
  onUpdateSession,
  onReplaceSession,
  onExit,
  navigate,
}: ComposeSessionViewProps) {
  const handleSwapBatch = () => {
    const scope = session.scope;
    const livePoolIds =
      scope && scope.chapterIds.length > 0
        ? resolvePracticePool(bank, state, scope).map((q: any) => q.id)
        : [...session.questionIds, ...(session.batch?.rest ?? [])];
    const result = swapPracticeBatch(session, livePoolIds);
    if (result.changed) onReplaceSession(result.session);
    showToast(result.message);
  };

  return (
    <QuestionSessionView
      bank={bank}
      state={state}
      session={session}
      canSwapBatch
      title="自定义组题"
      backLabel="返回组题"
      doneExitLabel="返回组题"
      onUpdateSession={onUpdateSession}
      onSwapBatch={handleSwapBatch}
      onExitToHub={onExit}
      onNavigate={navigate}
    />
  );
}
