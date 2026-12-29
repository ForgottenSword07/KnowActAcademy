import { useEffect, useState } from 'preact/hooks';
import { apiEndpoint, createSyncClient, PROGRESS_FORMAT } from '@legacy/sync.mjs';
import { createRestoreGuard } from '@legacy/restore-guard.mjs';
import { emptyState, PROGRESS_BACKUP_FORMAT, validateBackup } from '@/domain/bank';
import { appBaseURL, getApiBase } from '@/infra/app-base';
import { storageVersion } from '@/infra/storage';
import { flushSave, getAppState, replaceBankAndState } from '@/state/store';

const ENDPOINT_STORAGE_KEY = 'zhixing-sync-endpoint:' + appBaseURL().pathname;

export interface SyncSessionState {
  connected: boolean;
  base: string;
  version: number | null;
  remoteUpdatedAt: number | null;
  remoteBankRevision: string | null;
  remoteAttempts: number | null;
  remoteExams: number | null;
  remoteInkCount: number | null;
  hasRemotePayload: boolean;
  clearSupported: boolean;
  inkSyncSupported: boolean;
  busy: boolean;
  error: string;
}

export interface InkSyncSession {
  base: string;
  secret: string;
}

let activeInkSession: InkSyncSession | null = null;

export function getInkSyncSession(): InkSyncSession | null {
  return state.connected && state.inkSyncSupported ? activeInkSession : null;
}

const client = createSyncClient();
const restoreGuard = createRestoreGuard(() => ({
  version: storageVersion(),
  revision: getAppState().bank?.revision || '',
}));

let state: SyncSessionState = {
  connected: false,
  base: '',
  version: null,
  remoteUpdatedAt: null,
  remoteBankRevision: null,
  remoteAttempts: null,
  remoteExams: null,
  remoteInkCount: null,
  hasRemotePayload: false,
  clearSupported: false,
  inkSyncSupported: false,
  busy: false,
  error: '',
};

const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

function setState(patch: Partial<SyncSessionState>) {
  state = { ...state, ...patch };
  emit();
}

function applyRemoteSnapshot(remote: any, endpoint?: string) {
  const payload = remote?.payload ?? null;
  const remoteState = payload?.state;
  setState({
    connected: client.connected,
    base: endpoint ?? client.base,
    version: remote?.version ?? client.version,
    remoteUpdatedAt: typeof remote?.updatedAt === 'number' ? remote.updatedAt : null,
    remoteBankRevision: typeof payload?.bankRevision === 'string' ? payload.bankRevision : null,
    remoteAttempts: Array.isArray(remoteState?.attempts) ? remoteState.attempts.length : null,
    remoteExams: Array.isArray(remoteState?.exams) ? remoteState.exams.length : null,
    hasRemotePayload: payload !== null,
    clearSupported: remote?.capabilities?.clearProgress === true,
    inkSyncSupported: remote?.capabilities?.inkSync === true,
    error: '',
  });
}

export function getSavedSyncEndpoint(): string {
  try {
    const saved = localStorage.getItem(ENDPOINT_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    /* ignore storage errors */
  }
  return getApiBase();
}

function saveSyncEndpoint(endpoint: string) {
  try {
    if (endpoint) localStorage.setItem(ENDPOINT_STORAGE_KEY, endpoint);
  } catch {
    /* ignore storage errors */
  }
}

export function useSyncState(): SyncSessionState {
  const [snap, setSnap] = useState(state);
  useEffect(() => {
    setSnap(state);
    const listener = () => setSnap(state);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return snap;
}

async function probeRemoteInkCount(session: InkSyncSession | null): Promise<number | null> {
  if (!session) return null;
  try {
    const res = await fetch(`${session.base}/v1/ink`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${session.secret}` },
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.items) ? data.items.length : null;
  } catch {
    return null;
  }
}

async function clearRemoteInkDirect(session: InkSyncSession | null): Promise<void> {
  if (!session) return;
  const headers = { Authorization: `Bearer ${session.secret}` };
  const common: RequestInit = {
    headers,
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  };
  const bulkRes = await fetch(`${session.base}/v1/ink`, { ...common, method: 'DELETE' });
  if (bulkRes.ok) return;
  if (bulkRes.status === 405 || bulkRes.status === 404) {
    const listRes = await fetch(`${session.base}/v1/ink`, { ...common, method: 'GET' });
    if (!listRes.ok) return;
    const data = await listRes.json().catch(() => ({}));
    const items = Array.isArray(data?.items) ? data.items : [];
    for (const item of items) {
      if (typeof item?.questionId === 'string' && item.questionId) {
        await fetch(`${session.base}/v1/ink/${encodeURIComponent(item.questionId)}`, {
          ...common,
          method: 'DELETE',
        });
      }
    }
  }
}

export function setRemoteInkCount(count: number | null): void {
  setState({ remoteInkCount: count });
}

export async function connectSync(endpoint: string, secret: string): Promise<SyncSessionState> {
  setState({ busy: true, error: '' });
  try {
    const trimmedSecret = secret.trim();
    const remote = await client.connect(endpoint.trim(), trimmedSecret);
    saveSyncEndpoint(client.base);
    activeInkSession =
      remote?.capabilities?.inkSync === true ? { base: client.base, secret: trimmedSecret } : null;
    applyRemoteSnapshot(remote, client.base);
    const inkCount = await probeRemoteInkCount(activeInkSession);
    setState({ remoteInkCount: inkCount });
    return state;
  } catch (err: any) {
    const message = err?.message || '连接同步服务器失败';
    setState({ error: message });
    throw err;
  } finally {
    setState({ busy: false });
  }
}

export async function refreshSync(): Promise<SyncSessionState> {
  setState({ busy: true, error: '' });
  try {
    const remote = await client.read();
    applyRemoteSnapshot(remote);
    const inkCount = await probeRemoteInkCount(activeInkSession);
    setState({ remoteInkCount: inkCount });
    return state;
  } catch (err: any) {
    const message = err?.message || '刷新云端状态失败';
    setState({ error: message });
    throw err;
  } finally {
    setState({ busy: false });
  }
}

export async function uploadProgressToSync(): Promise<{ version: number; updatedAt: number }> {
  setState({ busy: true, error: '' });
  try {
    await flushSave();
    const { bank, state: studyState } = getAppState();
    if (!bank?.revision) {
      throw new Error('当前题库尚未就绪，无法上传');
    }
    const payload = {
      format: PROGRESS_FORMAT,
      bankRevision: bank.revision,
      state: studyState,
    };
    const result = await client.upload(payload);
    setState({
      version: result.version,
      remoteUpdatedAt: typeof result.updatedAt === 'number' ? result.updatedAt : Date.now(),
      remoteBankRevision: bank.revision,
      remoteAttempts: Array.isArray(studyState?.attempts) ? studyState.attempts.length : 0,
      remoteExams: Array.isArray(studyState?.exams) ? studyState.exams.length : 0,
      hasRemotePayload: true,
      error: '',
    });
    return result;
  } catch (err: any) {
    const message = err?.message || '上传进度失败';
    setState({ error: message });
    throw err;
  } finally {
    setState({ busy: false });
  }
}

export async function restoreProgressFromSync(): Promise<void> {
  setState({ busy: true, error: '' });
  const token = restoreGuard.start();
  try {
    await flushSave();
    const remote = await client.read({ signal: token.controller.signal });
    restoreGuard.assert(token);
    applyRemoteSnapshot(remote);
    if (!remote.payload) {
      throw new Error('云端尚无已保存的学习进度');
    }
    const { bank } = getAppState();
    const validated = validateBackup(
      {
        format: PROGRESS_BACKUP_FORMAT,
        bankRevision: remote.payload.bankRevision,
        state: remote.payload.state,
      },
      bank,
    );
    restoreGuard.assert(token);
    replaceBankAndState(validated.bank, validated.state);
  } catch (err: any) {
    const message = err?.message || '从云端恢复失败';
    setState({ error: message });
    throw err;
  } finally {
    restoreGuard.finish(token);
    setState({ busy: false });
  }
}

export function getSyncEndpointHost(endpoint: string): string {
  try {
    return new URL(apiEndpoint(endpoint)).host;
  } catch {
    return '';
  }
}

export function matchesSyncEndpointConfirmation(input: string, connectedBase: string): boolean {
  const trimmed = input.trim().replace(/\/+$/, '');
  if (!trimmed || !connectedBase) return false;
  let canonicalBase: string;
  let host: string;
  try {
    canonicalBase = apiEndpoint(connectedBase);
    host = new URL(canonicalBase).host;
  } catch {
    return false;
  }
  if (trimmed.toLowerCase() === host.toLowerCase()) return true;
  try {
    return apiEndpoint(trimmed).toLowerCase() === canonicalBase.toLowerCase();
  } catch {
    return false;
  }
}

export async function clearCloudProgress(expectedBase: string): Promise<{ mode: 'delete' | 'overwrite'; version: number }> {
  setState({ busy: true, error: '' });
  try {
    if (!client.connected || !client.base) {
      throw new Error('请先连接同步服务器');
    }
    const verifiedBase = apiEndpoint(expectedBase);
    if (verifiedBase.toLowerCase() !== client.base.toLowerCase()) {
      throw new Error('核对的后端链接与当前实际连接的服务器不一致，已中止清除');
    }

    if (client.clearSupported) {
      const clearRes = await client.clear();
      if (activeInkSession && typeof clearRes?.clearedInk !== 'number') {
        await clearRemoteInkDirect(activeInkSession);
      }
      setState({
        version: 0,
        remoteUpdatedAt: null,
        remoteBankRevision: null,
        remoteAttempts: null,
        remoteExams: null,
        remoteInkCount: activeInkSession ? 0 : null,
        hasRemotePayload: false,
        error: '',
      });
      return { mode: 'delete', version: 0 };
    }

    const { bank, state: studyState } = getAppState();
    if (!bank?.revision) {
      throw new Error('当前题库尚未就绪，无法覆盖云端进度');
    }
    const blank = emptyState();
    const blankState = {
      ...blank,
      theme: studyState?.theme ?? blank.theme,
    };
    const result = await client.upload({
      format: PROGRESS_FORMAT,
      bankRevision: bank.revision,
      state: blankState,
    });
    if (activeInkSession) {
      await clearRemoteInkDirect(activeInkSession);
    }
    setState({
      version: result.version,
      remoteUpdatedAt: typeof result.updatedAt === 'number' ? result.updatedAt : Date.now(),
      remoteBankRevision: bank.revision,
      remoteAttempts: 0,
      remoteExams: 0,
      remoteInkCount: activeInkSession ? 0 : null,
      hasRemotePayload: true,
      error: '',
    });
    return { mode: 'overwrite', version: result.version };
  } catch (err: any) {
    const message = err?.message || '清除云端记录失败';
    setState({ error: message });
    throw err;
  } finally {
    setState({ busy: false });
  }
}

export function disconnectSync(): void {
  restoreGuard.cancel();
  activeInkSession = null;
  if (client.connected) {
    client.disconnect();
  }
  setState({
    connected: false,
    base: '',
    version: null,
    remoteUpdatedAt: null,
    remoteBankRevision: null,
    remoteAttempts: null,
    remoteExams: null,
    remoteInkCount: null,
    hasRemotePayload: false,
    clearSupported: false,
    inkSyncSupported: false,
    busy: false,
    error: '',
  });
}
