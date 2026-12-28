import type { CaseRecord, CaseStore, DocumentStorage } from '@fc/pipeline';
import { ApiError } from '../api-contract';

/**
 * Cases and their documents, in this browser's IndexedDB. Nothing here is ever
 * sent anywhere. Everything is deleted a day after the case was opened, which
 * is the same rule the S3 bucket has on AWS.
 *
 * Expiry is applied whenever the store is opened or read, because a page that
 * is closed cannot run a timer.
 */
export const KEEP_MS = 24 * 60 * 60 * 1000;

const NAME = 'baakibatao';
const CASES = 'cases';
/** Document bytes, what was read from them, and what the person confirmed. Keyed `<caseId>/<name>`. */
const FILES = 'files';
const KEYS = 'keys';

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(CASES, { keyPath: 'caseId' });
      req.result.createObjectStore(FILES);
      req.result.createObjectStore(KEYS);
    };
    req.onsuccess = () => {
      // Another tab upgrading or deleting the database must not be blocked by this one.
      req.result.onversionchange = () => {
        req.result.close();
        opening = null;
      };
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  }).catch((e: unknown) => {
    opening = null;
    throw new ApiError(
      507,
      `This browser will not let the page store files, so a case cannot be opened. A private window or a full disk can cause this. (${e instanceof Error ? e.message : String(e)})`,
    );
  });
  return opening;
}

/** One transaction. Resolves once it has committed, with whatever `work` asked for. */
async function transact<T>(
  stores: string | string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => IDBRequest<T> | void,
): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const req = work(tx);
    tx.oncomplete = () => resolve((req ? req.result : undefined) as T);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('the browser cancelled the write'));
  });
}

const filesOf = (caseId: string): IDBKeyRange => IDBKeyRange.bound(`${caseId}/`, `${caseId}/\uffff`);

const expired = (r: CaseRecord): boolean => Date.now() - Date.parse(r.createdAt) >= KEEP_MS;

export class BrowserCaseStore implements CaseStore {
  private readonly listeners = new Map<string, Set<() => void>>();

  async create(record: CaseRecord): Promise<void> {
    await transact(CASES, 'readwrite', (tx) => void tx.objectStore(CASES).add(record));
  }

  async get(caseId: string): Promise<CaseRecord | null> {
    const record = await transact<CaseRecord | undefined>(CASES, 'readonly', (tx) => tx.objectStore(CASES).get(caseId));
    if (!record) return null;
    if (!expired(record)) return record;
    await this.delete(caseId);
    return null;
  }

  /** There is one person per browser, so `ownerId` picks nothing out. */
  async listByOwner(): Promise<CaseRecord[]> {
    const all = await transact<CaseRecord[]>(CASES, 'readonly', (tx) => tx.objectStore(CASES).getAll());
    const old = all.filter(expired);
    await Promise.all(old.map((r) => this.delete(r.caseId)));
    return all.filter((r) => !expired(r)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  /** Read and write share one transaction, so two updates cannot interleave, even from two tabs. */
  async update(caseId: string, mutate: (r: CaseRecord) => CaseRecord): Promise<CaseRecord> {
    let updated: CaseRecord | null = null;
    await transact(CASES, 'readwrite', (tx) => {
      const store = tx.objectStore(CASES);
      const read = store.get(caseId) as IDBRequest<CaseRecord | undefined>;
      read.onsuccess = () => {
        if (!read.result) return;
        updated = { ...mutate(read.result), updatedAt: new Date().toISOString() };
        store.put(updated);
      };
    });
    if (!updated) throw new ApiError(404, 'This case has been deleted.');
    for (const notify of this.listeners.get(caseId) ?? []) notify();
    return updated;
  }

  async delete(caseId: string): Promise<void> {
    await transact([CASES, FILES], 'readwrite', (tx) => {
      tx.objectStore(CASES).delete(caseId);
      tx.objectStore(FILES).delete(filesOf(caseId));
    });
  }

  /** Every case and document, and the signing key with them. */
  async deleteEverything(): Promise<void> {
    await transact([CASES, FILES, KEYS], 'readwrite', (tx) => {
      for (const name of [CASES, FILES, KEYS]) tx.objectStore(name).clear();
    });
  }

  /** Calls back after each update to the case, in this tab. */
  watch(caseId: string, onChange: () => void): () => void {
    const set = this.listeners.get(caseId) ?? new Set();
    set.add(onChange);
    this.listeners.set(caseId, set);
    return () => {
      set.delete(onChange);
      if (set.size === 0) this.listeners.delete(caseId);
    };
  }
}

export class BrowserFiles implements DocumentStorage {
  async put(caseId: string, key: string, value: unknown): Promise<void> {
    await transact(FILES, 'readwrite', (tx) => void tx.objectStore(FILES).put(value, `${caseId}/${key}`));
  }

  async get(caseId: string, key: string): Promise<Uint8Array> {
    const bytes = await this.find<Uint8Array>(caseId, key);
    if (!bytes) throw new ApiError(404, 'This document has been deleted.');
    return bytes;
  }

  async find<T>(caseId: string, key: string): Promise<T | null> {
    return (await transact<T | undefined>(FILES, 'readonly', (tx) => tx.objectStore(FILES).get(`${caseId}/${key}`))) ?? null;
  }
}

export const savedKey = (): Promise<CryptoKeyPair | undefined> =>
  transact<CryptoKeyPair | undefined>(KEYS, 'readonly', (tx) => tx.objectStore(KEYS).get('signing'));

/** Keeps whichever key was saved first, so two tabs agree on one. */
export async function saveKey(pair: CryptoKeyPair): Promise<CryptoKeyPair> {
  await transact(KEYS, 'readwrite', (tx) => {
    const store = tx.objectStore(KEYS);
    const read = store.get('signing');
    read.onsuccess = () => {
      if (!read.result) store.put(pair, 'signing');
    };
  });
  return (await savedKey()) ?? pair;
}
