import { VeloRentDB } from '../types';
import { STORE_KEY } from './velorentStore';

const IDB_NAME = 'velorent_indexed_db_v2';
const IDB_VERSION = 1;
const STORE_NAME = 'snapshots';
const DB_RECORD_KEY = 'velorent_db';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function loadDBFromIndexedDB(): Promise<VeloRentDB | null> {
  try {
    const idb = await openDB();
    const result = await new Promise<VeloRentDB | null>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(DB_RECORD_KEY);
      req.onsuccess = () => {
        const val = req.result as VeloRentDB | undefined;
        if (val && Array.isArray(val.vehicles) && Array.isArray(val.users)) {
          resolve(val);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => reject(req.error);
    });
    idb.close();

    if (result) return result;

    // Load v5 localStorage snapshot into v2 IndexedDB if present
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as VeloRentDB;
        if (parsed && Array.isArray(parsed.vehicles) && Array.isArray(parsed.users)) {
          await saveDBToIndexedDB(parsed);
          return parsed;
        }
      }
    } catch {
      // ignore storage parse error
    }

    return null;
  } catch {
    return null;
  }
}

export async function saveDBToIndexedDB(db: VeloRentDB): Promise<boolean> {
  let idbSaved = false;
  try {
    const idb = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(db, DB_RECORD_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    idb.close();
    idbSaved = true;
  } catch {
    idbSaved = false;
  }

  // Keep localStorage mirror only when payload comfortably fits (< 3.5 MB)
  try {
    const serialized = JSON.stringify(db);
    if (serialized.length < 3_500_000) {
      localStorage.setItem(STORE_KEY, serialized);
    } else {
      localStorage.removeItem(STORE_KEY);
    }
  } catch {
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      // ignore
    }
  }

  return idbSaved;
}
