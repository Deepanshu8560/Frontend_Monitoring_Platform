export type VitalSample = {
  ts: number;
  lcpSeconds: number | null;
  fidMs: number | null;
  cls: number | null;
};

export type PerfBudgets = {
  lcpSeconds: number; // max
  fidMs: number; // max
  cls: number; // max
};

const DB_NAME = "frontend-perf-monitor";
const DB_VERSION = 1;

const STORE_SAMPLES = "samples";
const STORE_SETTINGS = "settings";

type SettingRow = { key: string; value: unknown };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;

      if (!db.objectStoreNames.contains(STORE_SAMPLES)) {
        db.createObjectStore(STORE_SAMPLES, { keyPath: "ts" });
      }

      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: "key" });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB"));
  });
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

async function withTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => Promise<T>
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);

    fn(store)
      .then((result) => {
        tx.oncomplete = () => resolve(result);
        tx.onerror = () =>
          reject(tx.error ?? new Error("IndexedDB transaction failed"));
        tx.onabort = () =>
          reject(tx.error ?? new Error("IndexedDB transaction aborted"));
      })
      .catch((err) => reject(err));
  });
}

export async function addSample(sample: VitalSample): Promise<void> {
  await withTx<void>(STORE_SAMPLES, "readwrite", async (store) => {
    // Use put to allow overwriting same ts (rare) safely
    await reqToPromise(store.put(sample));
  });
}

export async function getRecentSamples(options: {
  limit: number;
  sinceTs?: number;
}): Promise<VitalSample[]> {
  const { limit, sinceTs } = options;

  return withTx<VitalSample[]>(STORE_SAMPLES, "readonly", async (store) => {
    const out: VitalSample[] = [];

    // Iterate newest -> oldest
    const cursorReq = store.openCursor(null, "prev");
    return new Promise<VitalSample[]>((resolve, reject) => {
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return resolve(out);

        const row = cursor.value as VitalSample;

        if (typeof sinceTs === "number" && row.ts < sinceTs) {
          return resolve(out);
        }

        out.push(row);
        if (out.length >= limit) return resolve(out);

        cursor.continue();
      };

      cursorReq.onerror = () =>
        reject(cursorReq.error ?? new Error("Failed to read samples"));
    });
  }).then((rows) => rows.reverse()); // oldest -> newest for charting
}

export async function countSamples(): Promise<number> {
  return withTx<number>(STORE_SAMPLES, "readonly", async (store) => {
    const countReq = store.count();
    return reqToPromise(countReq);
  });
}

export async function clearSamples(): Promise<void> {
  await withTx<void>(STORE_SAMPLES, "readwrite", async (store) => {
    await reqToPromise(store.clear());
  });
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await withTx<void>(STORE_SETTINGS, "readwrite", async (store) => {
    const row: SettingRow = { key, value };
    await reqToPromise(store.put(row));
  });
}

export async function getSetting<T>(key: string): Promise<T | undefined> {
  return withTx<T | undefined>(STORE_SETTINGS, "readonly", async (store) => {
    const req = store.get(key);
    const row = (await reqToPromise(req)) as SettingRow | undefined;
    return row?.value as T | undefined;
  });
}
