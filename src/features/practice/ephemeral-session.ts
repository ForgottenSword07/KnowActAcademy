import type { PracticeSession } from '@/domain/practice';

// Random practice sessions are intentionally ephemeral: they never enter
// state.practice (no resumable checkpoint / backup / sync record). This
// in-memory slot only bridges the launch from ComposePage to PracticePage.
let pendingRandomSession: PracticeSession | null = null;

export function stashRandomPracticeSession(session: PracticeSession | null) {
  pendingRandomSession = session;
}

export function consumeRandomPracticeSession(): PracticeSession | null {
  const session = pendingRandomSession;
  pendingRandomSession = null;
  return session;
}
