import { storageName, resolveAssetURL } from './app-base';
export { storageName };
import { fetchJSON } from './resources';
import { emptyBank, emptyState, upgradeBundledBank } from '@legacy/core.mjs';

let db: IDBDatabase | undefined;
let queue: Promise<void> = Promise.resolve();
let savedBank: any;
let savedExams: any[] | undefined;
let savedExamSlots: Array<{ ref: any; status: string }> = [];
let examLogReady = false;
const examRange = () => IDBKeyRange.bound('exam:', 'exam;');
const examKey = (index: number) => 'exam:' + String(index).padStart(16, '0');

let savedAttempts: any[] | undefined;
let savedAttemptCount = 0;
let savedLastAttempt: any;
let logReady = false;
const attemptRange = () => IDBKeyRange.bound('attempt:', 'attempt;');
const attemptKey = (index: number) => 'attempt:' + String(index).padStart(16, '0');

let savedVersion = 0;
let conflict = false;
let readReady = false;
const listeners = new Set<() => void>();
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(storageName) : null;

export class StorageConflictError extends Error {
  constructor() {
    super('其他页面已保存新的学习记录，请加载最新记录后继续');
    this.name = 'StorageConflictError';
  }
}

function markConflict() {
  if (conflict) return;
  conflict = true;
  for (const listener of listeners) listener();
}

export function onStorageConflict(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function storageConflicted(): boolean {
  return conflict;
}

export function storageVersion(): number {
  return savedVersion;
}

channel?.addEventListener('message', ({ data }) => {
  if (Number.isSafeInteger(data?.version) && data.version > savedVersion && readReady) markConflict();
});

globalThis.addEventListener?.('storage', event => {
  if (event.key === storageName + ':version' && Number(event.newValue) > savedVersion && readReady) markConflict();
});

export interface StorageSnapshot {
  bank: any;
  state: any;
  version: number;
  storedLog: boolean;
  storedExams: boolean;
  needsSave: boolean;
  readingIndex?: any;
  bankError?: Error;
  notice?: string;
}

async function readSnapshot(connection: IDBDatabase, includeBank = true): Promise<StorageSnapshot> {
  return new Promise((resolve, reject) => {
    const tx = connection.transaction('kv');
    const store = tx.objectStore('kv');
    const bank = includeBank ? store.get('bank') : null;
    const state = store.get('state');
    const version = store.get('version');
    const count = store.get('attemptCount');
    const attempts = store.getAll(attemptRange());
    const examCount = store.get('examCount');
    const exams = store.getAll(examRange());

    tx.oncomplete = () => {
      const data = state.result ?? emptyState();
      const storedLog = Number.isSafeInteger(count.result) && data._attemptLog === count.result;
      if (storedLog) {
        if (attempts.result.length !== count.result) {
          reject(new Error('作答记录不完整，请保留备份后重试'));
          return;
        }
        data.attempts = attempts.result;
      }
      const storedExams = Number.isSafeInteger(examCount.result) && data._examLog === examCount.result;
      if (storedExams) {
        if (exams.result.length !== examCount.result) {
          reject(new Error('考试记录不完整，请保留备份后重试'));
          return;
        }
        data.exams = exams.result;
      }
      delete data._attemptLog;
      delete data._examLog;
      resolve({
        bank: bank?.result ?? emptyBank(),
        state: data,
        version: version.result ?? 0,
        storedLog,
        storedExams,
        needsSave: (includeBank && !bank?.result) || !state.result || !storedLog || !storedExams,
      });
    };
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('读取学习数据失败'));
  });
}

async function fetchCatalog(catalog: any) {
  if (!catalog) return fetchJSON(resolveAssetURL('./data/bank.json'), { timeout: 45000 });
  const url = resolveAssetURL('./' + catalog.path);
  if (catalog.gzip && typeof DecompressionStream === 'function') {
    try {
      return await fetchJSON(url + '.gz', { gzip: true, timeout: 12000 });
    } catch {
      /* Older caches and hosts may only serve the JSON file. */
    }
  }
  return fetchJSON(url, { timeout: 45000 });
}

export async function openStorage(): Promise<StorageSnapshot> {
  db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(storageName, 3);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('kv')) request.result.createObjectStore('kv');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开本地存储'));
    request.onblocked = () => reject(new Error('请关闭其他知行Hub页面后重试'));
  });

  db.onversionchange = () => {
    db?.close();
    markConflict();
  };

  const result = await readSnapshot(db);
  savedVersion = result.version;
  savedAttempts = result.state.attempts;
  savedAttemptCount = savedAttempts?.length ?? 0;
  savedLastAttempt = savedAttempts?.at(-1);
  logReady = result.storedLog;
  savedExams = result.state.exams;
  savedExamSlots = (savedExams ?? []).map(ref => ({ ref, status: ref.status }));
  examLogReady = result.storedExams;
  readReady = true;
  savedBank = result.bank;

  const current = result.bank;
  if (!current.questions.length || (current.managedBundle !== false && current.revision?.startsWith('pdf-'))) {
    try {
      const manifest = await fetchJSON(resolveAssetURL('./data/manifest.json'), {
        timeout: current.questions.length ? 3000 : 12000,
        cache: 'no-store',
      });
      result.readingIndex = manifest.readingIndex;
      if (
        !current.questions.length ||
        manifest.revision !== current.revision ||
        (manifest.catalog && current.contentCatalog?.sha256 !== manifest.catalog.sha256)
      ) {
        if (
          manifest.catalog &&
          (!/^data\/question-catalog-[a-f0-9]{16}\.json$/.test(manifest.catalog.path) ||
            !/^[a-f0-9]{64}$/.test(manifest.catalog.sha256))
        ) {
          throw new Error('题库目录版本无效');
        }
        const candidate = await fetchCatalog(manifest.catalog);
        if (manifest.catalog) {
          candidate.contentCatalog = { ...candidate.contentCatalog, sha256: manifest.catalog.sha256 };
        }
        if (candidate.revision !== manifest.revision) {
          throw new Error('题库文件版本不一致，请重新构建并部署网站');
        }
        result.bank = upgradeBundledBank(current, candidate);
        result.needsSave = true;
      }
    } catch (error: any) {
      if (!current.questions.length) {
        result.bankError = error;
      } else {
        result.notice = `题库暂未更新：${error.message}。已保留现有学习数据。`;
      }
    }
  }
  return result;
}

export function saveStorage(bank: any, state: any): Promise<void> {
  if (conflict) return Promise.reject(new StorageConflictError());
  if (!db) return Promise.reject(new Error('存储尚未初始化'));

  const replace =
    !logReady ||
    state.attempts !== savedAttempts ||
    state.attempts.length < savedAttemptCount ||
    state.attempts[savedAttemptCount - 1] !== savedLastAttempt;
  const start = replace ? 0 : savedAttemptCount;

  const replaceExams = !examLogReady || state.exams !== savedExams || state.exams.length < savedExamSlots.length;
  const examWrites: Array<{ index: number; value: any }> = [];
  const examSlots = state.exams.map((exam: any, index: number) => {
    const previous = replaceExams ? null : savedExamSlots[index];
    if (!previous || previous.ref !== exam || previous.status !== exam.status || exam.status === 'active') {
      examWrites.push({ index, value: { ...structuredClone(exam), questionStartedAt: null } });
    }
    return { ref: exam, status: exam.status };
  });

  const snapshot = {
    bank: bank === savedBank ? null : structuredClone(bank),
    state: structuredClone({ ...state, attempts: [], exams: [] }),
    attempts: structuredClone(state.attempts.slice(start)),
    count: state.attempts.length,
    start,
    replace,
    array: state.attempts,
    last: state.attempts.at(-1),
    examWrites,
    examSlots,
    examArray: state.exams,
    replaceExams,
  };
  snapshot.state._attemptLog = snapshot.count;
  snapshot.state._examLog = examSlots.length;
  if (snapshot.state.practice) snapshot.state.practice.questionStartedAt = null;
  if (snapshot.state.composeSession) snapshot.state.composeSession.questionStartedAt = null;
  if (snapshot.state.suspendedPractice) snapshot.state.suspendedPractice.questionStartedAt = null;
  if (snapshot.state.preparation?.session) snapshot.state.preparation.session.questionStartedAt = null;

  const database = db;
  const write = () =>
    new Promise<void>((resolve, reject) => {
      if (conflict) {
        reject(new StorageConflictError());
        return;
      }
      const tx = database.transaction('kv', 'readwrite');
      const store = tx.objectStore('kv');
      const version = store.get('version');
      let stale = false;
      version.onsuccess = () => {
        if ((version.result ?? 0) !== savedVersion) {
          stale = true;
          tx.abort();
          markConflict();
          return;
        }
        const apply = () => {
          for (const [offset, attempt] of snapshot.attempts.entries()) {
            store.put(attempt, attemptKey(snapshot.start + offset));
          }
          for (const { index, value } of snapshot.examWrites) store.put(value, examKey(index));
          store.put(snapshot.examSlots.length, 'examCount');
          if (snapshot.bank) store.put(snapshot.bank, 'bank');
          store.put(snapshot.state, 'state');
          store.put(snapshot.count, 'attemptCount');
          store.put(savedVersion + 1, 'version');
        };
        const removals = [snapshot.replace && attemptRange(), snapshot.replaceExams && examRange()].filter(Boolean) as IDBKeyRange[];
        let remaining = removals.length;
        if (!remaining) apply();
        for (const range of removals) {
          const keys = store.getAllKeys(range);
          keys.onsuccess = () => {
            for (const key of keys.result) store.delete(key);
            if (--remaining === 0) apply();
          };
        }
      };
      tx.oncomplete = () => {
        savedBank = bank;
        savedAttempts = snapshot.array;
        savedAttemptCount = snapshot.count;
        savedLastAttempt = snapshot.last;
        logReady = true;
        savedExams = snapshot.examArray;
        savedExamSlots = snapshot.examSlots;
        examLogReady = true;
        savedVersion++;
        channel?.postMessage({ version: savedVersion });
        try {
          localStorage.setItem(storageName + ':version', String(savedVersion));
        } catch {
          /* Optional notification. */
        }
        resolve();
      };
      tx.onabort = () => reject(stale ? new StorageConflictError() : tx.error ?? new Error('保存失败'));
      tx.onerror = () => reject(tx.error ?? new Error('保存失败'));
    });

  const pending = queue.catch(() => {}).then(write);
  queue = pending;
  return pending;
}
