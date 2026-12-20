// Minimal IndexedDB key-value wrapper (two stores: cache, queue). Falls back to no-ops if unavailable.
const DB = "debate-platform";
const STORES = ["cache", "queue"] as const;
type Store = (typeof STORES)[number];

let dbPromise: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") return reject(new Error("indexeddb unavailable"));
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => STORES.forEach((s) => req.result.objectStoreNames.contains(s) || req.result.createObjectStore(s));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}
function tx<T>(store: Store, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((resolve, reject) => {
    const r = fn(db.transaction(store, mode).objectStore(store));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
}
export const idbGet = async <T>(store: Store, key: string): Promise<T | undefined> => {
  try { return await tx<T | undefined>(store, "readonly", (s) => s.get(key) as IDBRequest<T | undefined>); } catch { return undefined; }
};
export const idbSet = async (store: Store, key: string, value: unknown): Promise<void> => {
  try { await tx(store, "readwrite", (s) => s.put(value, key)); } catch { /* cache is best effort */ }
};
export const idbDel = async (store: Store, key: string): Promise<void> => {
  try { await tx(store, "readwrite", (s) => s.delete(key)); } catch { /* ignore */ }
};
/** Remove every cached/queued record, e.g. on sign-out so the next user never sees them. */
export async function idbClearAll(): Promise<void> {
  try {
    const db = await open();
    await Promise.all(STORES.map((s) => new Promise<void>((res) => {
      const r = db.transaction(s, "readwrite").objectStore(s).clear();
      r.onsuccess = () => res();
      r.onerror = () => res();
    })));
  } catch { /* ignore */ }
}
