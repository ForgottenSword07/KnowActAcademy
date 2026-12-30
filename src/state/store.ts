import { useEffect, useState } from 'preact/hooks';
import { emptyBank, emptyState, stats } from '@/domain/bank';
import { openStorage, saveStorage, onStorageConflict, storageConflicted, StorageConflictError } from '@/infra/storage';
import { applyPreferences } from '@/infra/preferences';
import { createOfflineManager, type OfflineState } from '@/infra/offline-client';
import { loadAppConfig } from '@/infra/app-base';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'conflict';

export interface AppState {
  ready: boolean;
  bank: any;
  state: any;
  readingIndex: any;
  bankError: Error | null;
  notice: string;
  toast: string;
  saveStatus: SaveStatus;
  storageConflict: boolean;
  online: boolean;
  resolvedTheme: 'light' | 'dark';
  offline: OfflineState;
  activeSubjectId: string;
}

type Listener = () => void;

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let pendingSave = false;

const listeners = new Set<Listener>();

const offlineManager = createOfflineManager(() => {
  current = { ...current, offline: { ...offlineManager.state } };
  emit();
});

let current: AppState = {
  ready: false,
  bank: emptyBank(),
  state: emptyState(),
  readingIndex: null,
  bankError: null,
  notice: '',
  toast: '',
  saveStatus: 'idle',
  storageConflict: false,
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  resolvedTheme: 'light',
  offline: { ...offlineManager.state },
  activeSubjectId: 'calculus',
};

function emit() {
  for (const listener of listeners) listener();
}

export function getAppState(): AppState {
  return current;
}

export function subscribeAppState(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppState(): AppState {
  const [snap, setSnap] = useState(current);
  useEffect(() => {
    setSnap(current);
    return subscribeAppState(() => setSnap(current));
  }, []);
  return snap;
}

export function showToast(message: string, ms = 2600) {
  if (toastTimer) clearTimeout(toastTimer);
  current = { ...current, toast: message };
  emit();
  if (message) {
    toastTimer = setTimeout(() => {
      if (current.toast === message) {
        current = { ...current, toast: '' };
        emit();
      }
    }, ms);
  }
}

export function setActiveSubject(subjectId: string) {
  if (!subjectId || current.activeSubjectId === subjectId) return;
  current = { ...current, activeSubjectId: subjectId };
  emit();
}

export async function flushSave(): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = undefined;
  }
  if (!pendingSave) return;
  pendingSave = false;
  if (storageConflicted()) {
    current = { ...current, storageConflict: true, saveStatus: 'conflict' };
    emit();
    return;
  }
  current = { ...current, saveStatus: 'saving' };
  emit();
  try {
    await saveStorage(current.bank, current.state);
    current = { ...current, saveStatus: 'saved' };
    emit();
  } catch (error: any) {
    if (error instanceof StorageConflictError || error?.name === 'StorageConflictError') {
      current = { ...current, storageConflict: true, saveStatus: 'conflict' };
    } else {
      current = { ...current, saveStatus: 'error' };
      showToast(`保存失败：${error?.message || '未知错误'}`);
    }
    emit();
  }
}

export function updateStudyState(updater: (prev: any) => any, { immediate = false } = {}) {
  const nextState = updater(current.state);
  const resolvedTheme = applyPreferences(nextState);
  current = { ...current, state: nextState, resolvedTheme };
  pendingSave = true;
  emit();
  if (immediate) {
    void flushSave();
  } else {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      void flushSave();
    }, 350);
  }
}

export function toggleQuestionFavorite(questionId: string): boolean {
  let added = false;
  updateStudyState(
    prev => {
      const list = prev.favorites ?? [];
      if (list.includes(questionId)) {
        added = false;
        return { ...prev, favorites: list.filter((id: string) => id !== questionId) };
      }
      added = true;
      return { ...prev, favorites: [...list, questionId] };
    },
    { immediate: true },
  );
  showToast(added ? '已加入收藏' : '已取消收藏');
  return added;
}

export function toggleKnowledgeFavorite(articleId: string): boolean {
  let added = false;
  updateStudyState(
    prev => {
      const list = prev.knowledgeFavorites ?? [];
      if (list.includes(articleId)) {
        added = false;
        return { ...prev, knowledgeFavorites: list.filter((id: string) => id !== articleId) };
      }
      added = true;
      return { ...prev, knowledgeFavorites: [...list, articleId] };
    },
    { immediate: true },
  );
  showToast(added ? '已收藏资料' : '已取消收藏资料');
  return added;
}

export function replaceBankAndState(nextBank: any, nextState: any) {
  const resolvedTheme = applyPreferences(nextState);
  const activeSubjectId = nextBank.subjects?.some((s: any) => s.id === current.activeSubjectId)
    ? current.activeSubjectId
    : nextBank.subjects?.[0]?.id || 'calculus';
  current = {
    ...current,
    bank: nextBank,
    state: nextState,
    resolvedTheme,
    activeSubjectId,
    bankError: null,
  };
  pendingSave = true;
  emit();
  void flushSave();
}

export function getOfflineManager() {
  return offlineManager;
}

export function getTodayStats() {
  return stats(current.state, Date.now(), current.bank);
}

let initialized = false;
export async function bootstrapApp(): Promise<void> {
  if (initialized) return;
  initialized = true;

  onStorageConflict(() => {
    current = { ...current, storageConflict: true, saveStatus: 'conflict' };
    emit();
  });

  window.addEventListener('online', () => {
    current = { ...current, online: true };
    emit();
  });
  window.addEventListener('offline', () => {
    current = { ...current, online: false };
    emit();
  });
  window.addEventListener('pagehide', () => {
    void flushSave();
  });

  try {
    const schemeQuery = matchMedia('(prefers-color-scheme: dark)');
    schemeQuery.addEventListener('change', () => {
      const resolvedTheme = applyPreferences(current.state);
      current = { ...current, resolvedTheme };
      emit();
    });
  } catch {
    /* matchMedia change listener optional */
  }

  try {
    await loadAppConfig();
    const loaded = await openStorage();
    const resolvedTheme = applyPreferences(loaded.state);
    const activeSubjectId = loaded.bank?.subjects?.some((s: any) => s.id === current.activeSubjectId)
      ? current.activeSubjectId
      : loaded.bank?.subjects?.[0]?.id || 'calculus';

    current = {
      ...current,
      ready: true,
      bank: loaded.bank,
      state: loaded.state,
      readingIndex: loaded.readingIndex ?? null,
      bankError: loaded.bankError ?? null,
      notice: loaded.notice ?? '',
      resolvedTheme,
      activeSubjectId,
    };
    emit();

    if (loaded.needsSave && !loaded.bankError) {
      pendingSave = true;
      await flushSave();
    }
  } catch (error: any) {
    current = {
      ...current,
      ready: true,
      bankError: error instanceof Error ? error : new Error(String(error)),
    };
    emit();
  }
}
