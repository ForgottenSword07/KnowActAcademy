import { loadAllInk, saveInk, type InkDocument } from '@/infra/ink-store';
import { getInkSyncSession } from '@/infra/sync';

export const INK_FORMAT = 'zhixing.ink.v1';

export interface CloudInkSummary {
  questionId: string;
  updatedAt: number;
  sizeBytes: number;
  strokeCount: number;
}

export interface InkSyncReport {
  uploaded: number;
  downloaded: number;
  unchanged: number;
  total: number;
}

async function inkFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const session = getInkSyncSession();
  if (!session) {
    throw new Error('请先连接支持手写同步的云端服务器');
  }
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);
  try {
    return await fetch(`${session.base}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${session.secret}`,
        ...init.headers,
      },
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    });
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function fetchCloudInk(questionId: string): Promise<InkDocument | null> {
  if (!getInkSyncSession()) return null;
  const res = await inkFetch(`/v1/ink/${encodeURIComponent(questionId)}`, { method: 'GET' });
  if (res.status === 404) return null;
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `读取云端笔迹失败（${res.status}）`);
  }
  if (data?.format !== INK_FORMAT || data?.questionId !== questionId || !Array.isArray(data?.strokes)) {
    throw new Error('云端笔迹格式不正确');
  }
  return {
    questionId: data.questionId,
    strokes: data.strokes,
    width: Number(data.width) || 720,
    height: Number(data.height) || 300,
    updatedAt: Number(data.updatedAt) || 0,
  };
}

export async function pushCloudInk(doc: InkDocument): Promise<void> {
  if (!getInkSyncSession()) return;
  if (!doc.strokes.length) {
    await deleteCloudInk(doc.questionId);
    return;
  }
  const payload = {
    format: INK_FORMAT,
    questionId: doc.questionId,
    width: doc.width,
    height: doc.height,
    updatedAt: doc.updatedAt,
    strokes: doc.strokes,
  };
  const body = JSON.stringify(payload);
  const res = await inkFetch(`/v1/ink/${encodeURIComponent(doc.questionId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || `上传手写笔迹失败（${res.status}）`);
  }
}

export async function deleteCloudInk(questionId: string): Promise<void> {
  if (!getInkSyncSession()) return;
  const res = await inkFetch(`/v1/ink/${encodeURIComponent(questionId)}`, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || `删除云端笔迹失败（${res.status}）`);
  }
}

export async function listCloudInk(): Promise<CloudInkSummary[]> {
  const res = await inkFetch('/v1/ink', { method: 'GET' });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `读取云端笔迹目录失败（${res.status}）`);
  }
  return Array.isArray(data?.items) ? (data.items as CloudInkSummary[]) : [];
}

export async function clearAllCloudInk(): Promise<number> {
  if (!getInkSyncSession()) return 0;
  const res = await inkFetch('/v1/ink', { method: 'DELETE' });
  if (res.ok) {
    const data = await res.json().catch(() => ({}));
    return Number(data?.deleted ?? 0);
  }
  if (res.status === 405 || res.status === 404) {
    const items = await listCloudInk();
    for (const item of items) {
      await deleteCloudInk(item.questionId);
    }
    return items.length;
  }
  const data = await res.json().catch(() => ({}));
  throw new Error(data?.error || `清除云端手写笔迹失败（${res.status}）`);
}

/**
 * Bidirectional incremental sync between local IndexedDB and cloud R2 `/v1/ink`.
 * Conflict policy: newer `updatedAt` wins per questionId.
 */
export async function syncAllInk(): Promise<InkSyncReport> {
  const [localList, remoteList] = await Promise.all([loadAllInk(), listCloudInk()]);
  const localMap = new Map<string, InkDocument>();
  for (const doc of localList) {
    if (doc.strokes.length > 0) localMap.set(doc.questionId, doc);
  }
  const remoteMap = new Map<string, CloudInkSummary>();
  for (const item of remoteList) {
    remoteMap.set(item.questionId, item);
  }

  const allIds = new Set<string>([...localMap.keys(), ...remoteMap.keys()]);
  let uploaded = 0;
  let downloaded = 0;
  let unchanged = 0;

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);
    if (local && (!remote || local.updatedAt > remote.updatedAt)) {
      await pushCloudInk(local);
      uploaded++;
    } else if (remote && (!local || remote.updatedAt > local.updatedAt)) {
      const full = await fetchCloudInk(id);
      if (full && full.strokes.length > 0) {
        await saveInk(full, { preserveUpdatedAt: true });
        downloaded++;
      }
    } else {
      unchanged++;
    }
  }

  return { uploaded, downloaded, unchanged, total: allIds.size };
}
