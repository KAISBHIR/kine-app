import type { SessionRecord } from '@kine/shared';

/**
 * Where completed sessions live. The demo keeps them on the patient's own
 * phone (IndexedDB); a later HTTP implementation talking to the clinic's
 * PostgreSQL can sit behind this same interface without touching the screens.
 */
export interface SessionStore {
  save(record: SessionRecord, video?: Blob | null): Promise<void>;
  /** Newest first. */
  list(): Promise<SessionRecord[]>;
  get(id: string): Promise<SessionRecord | null>;
  getVideo(id: string): Promise<Blob | null>;
  remove(id: string): Promise<void>;
}

const DB_NAME = 'kine';
const DB_VERSION = 2;
const SESSIONS = 'sessions';
/** Consented camera video only, keyed by session id. Never uploaded. */
const VIDEOS = 'videos';
/** Sessions waiting to reach the physio (account mode). Survives reloads and lost connections. */
const OUTBOX = 'outbox';

export interface OutboxItem {
  id: string;
  localDate: string;
  programId: string | null;
  sessionSent: boolean;
  videoSent: boolean;
  attempts: number;
}

/**
 * A deliberately small IndexedDB wrapper — two object stores, five calls — so
 * the demo carries no storage dependency. Swap for Dexie if queries grow.
 */
export class IndexedDbSessionStore implements SessionStore {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private db(): Promise<IDBDatabase> {
    this.dbPromise ??= new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SESSIONS)) {
          db.createObjectStore(SESSIONS, { keyPath: 'id' }).createIndex('startedAt', 'startedAt');
        }
        if (!db.objectStoreNames.contains(VIDEOS)) db.createObjectStore(VIDEOS);
        if (!db.objectStoreNames.contains(OUTBOX)) db.createObjectStore(OUTBOX, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
      req.onblocked = () => reject(new Error('IndexedDB blocked'));
    });
    // A failed open must not poison every later call.
    this.dbPromise.catch(() => (this.dbPromise = null));
    return this.dbPromise;
  }

  async save(record: SessionRecord, video?: Blob | null): Promise<void> {
    const db = await this.db();
    await tx(db, [SESSIONS, VIDEOS], 'readwrite', (t) => {
      t.objectStore(SESSIONS).put(record);
      if (video) t.objectStore(VIDEOS).put(video, record.id);
    });
  }

  async list(): Promise<SessionRecord[]> {
    const db = await this.db();
    const all = await request<SessionRecord[]>(
      db.transaction(SESSIONS).objectStore(SESSIONS).getAll(),
    );
    return all.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  async get(id: string): Promise<SessionRecord | null> {
    const db = await this.db();
    const r = await request<SessionRecord | undefined>(
      db.transaction(SESSIONS).objectStore(SESSIONS).get(id),
    );
    return r ?? null;
  }

  async getVideo(id: string): Promise<Blob | null> {
    const db = await this.db();
    const r = await request<Blob | undefined>(db.transaction(VIDEOS).objectStore(VIDEOS).get(id));
    return r ?? null;
  }

  async outboxPut(item: OutboxItem): Promise<void> {
    const db = await this.db();
    await tx(db, [OUTBOX], 'readwrite', (t) => t.objectStore(OUTBOX).put(item));
  }

  async outboxList(): Promise<OutboxItem[]> {
    const db = await this.db();
    return request<OutboxItem[]>(db.transaction(OUTBOX).objectStore(OUTBOX).getAll());
  }

  async outboxRemove(id: string): Promise<void> {
    const db = await this.db();
    await tx(db, [OUTBOX], 'readwrite', (t) => t.objectStore(OUTBOX).delete(id));
  }

  async remove(id: string): Promise<void> {
    const db = await this.db();
    await tx(db, [SESSIONS, VIDEOS], 'readwrite', (t) => {
      t.objectStore(SESSIONS).delete(id);
      t.objectStore(VIDEOS).delete(id);
    });
  }
}

function request<T>(req: IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

function tx(
  db: IDBDatabase,
  stores: string[],
  mode: IDBTransactionMode,
  body: (t: IDBTransaction) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error ?? new Error('IndexedDB transaction failed'));
    t.onabort = () => reject(t.error ?? new Error('IndexedDB transaction aborted'));
    body(t);
  });
}

export const sessionStore = new IndexedDbSessionStore();

/**
 * Ask the browser not to evict our data under storage pressure. Best effort:
 * some browsers grant it silently, some only for installed apps.
 */
export function requestPersistentStorage(): void {
  try {
    void navigator.storage?.persist?.();
  } catch {
    // Not supported: data still persists, just without the eviction guarantee.
  }
}
