import { appBaseURL } from '@/infra/app-base';

export interface InkStroke {
  /** Compact points: [x, y, pressure] in canvas logical coordinates */
  points: [number, number, number][];
  /** Base stroke width in logical px */
  size: number;
  /** True when captured from hardware stylus (pressure is real, not simulated) */
  hasPressure: boolean;
}

export interface InkDocument {
  questionId: string;
  strokes: InkStroke[];
  width: number;
  height: number;
  updatedAt: number;
}

const DB_NAME = 'zhixing-ink:' + appBaseURL().pathname;
const STORE_NAME = 'ink';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openInkDB(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'questionId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error);
      };
    });
  }
  return dbPromise;
}

export async function loadInk(questionId: string): Promise<InkDocument | null> {
  try {
    const db = await openInkDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(questionId);
      req.onsuccess = () => resolve((req.result as InkDocument | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveInk(doc: InkDocument, opts?: { preserveUpdatedAt?: boolean }): Promise<InkDocument> {
  const stamped: InkDocument = {
    ...doc,
    updatedAt: opts?.preserveUpdatedAt && doc.updatedAt > 0 ? doc.updatedAt : Date.now(),
  };
  try {
    const db = await openInkDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      if (stamped.strokes.length === 0) {
        tx.objectStore(STORE_NAME).delete(stamped.questionId);
      } else {
        tx.objectStore(STORE_NAME).put(stamped);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Best-effort local persistence; ignore quota/private-mode errors silently.
  }
  return stamped;
}

export async function loadAllInk(): Promise<InkDocument[]> {
  try {
    const db = await openInkDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as InkDocument[]) : []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function countLocalInk(): Promise<number> {
  try {
    const db = await openInkDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).count();
      req.onsuccess = () => resolve(Number(req.result ?? 0));
      req.onerror = () => reject(req.error);
    });
  } catch {
    return 0;
  }
}

export async function deleteInk(questionId: string): Promise<void> {
  try {
    const db = await openInkDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(questionId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function clearAllInk(): Promise<void> {
  try {
    const db = await openInkDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}
