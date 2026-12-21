import { GameState } from '../sim/types';
import { createInitialState, SAVE_VERSION } from '../sim/world';

const DB_NAME = 'age_of_discovery_db';
const STORE_NAME = 'saves';
const PRIMARY_KEY = 'primary';
const BACKUP_KEY = 'backup';
const LS_FALLBACK_KEY = 'age_of_discovery_save_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(db: IDBDatabase, key: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve((req.result as string | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(db: IDBDatabase, key: string, value: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function migrateState(raw: unknown): GameState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<GameState>;
  if (typeof obj.version !== 'number') return null;
  if (obj.version > SAVE_VERSION) return null; // Refuse future incompatible saves
  if (!obj.ports || !Array.isArray(obj.ships)) return null;
  return obj as GameState;
}

export async function saveGame(state: GameState): Promise<void> {
  state.lastSavedAt = Date.now();
  const payload = JSON.stringify(state);
  try {
    const db = await openDb();
    const prev = await idbGet(db, PRIMARY_KEY);
    if (prev) {
      await idbPut(db, BACKUP_KEY, prev);
    }
    await idbPut(db, PRIMARY_KEY, payload);
    db.close();
  } catch {
    localStorage.setItem(LS_FALLBACK_KEY, payload);
  }
}

export async function loadGame(): Promise<GameState> {
  try {
    const db = await openDb();
    const primary = await idbGet(db, PRIMARY_KEY);
    const backup = await idbGet(db, BACKUP_KEY);
    db.close();

    for (const candidate of [primary, backup]) {
      if (!candidate) continue;
      try {
        const migrated = migrateState(JSON.parse(candidate));
        if (migrated) return migrated;
      } catch {
        // Try backup if primary is corrupted
      }
    }
  } catch {
    const ls = localStorage.getItem(LS_FALLBACK_KEY);
    if (ls) {
      try {
        const migrated = migrateState(JSON.parse(ls));
        if (migrated) return migrated;
      } catch {
        // Ignore corrupted fallback
      }
    }
  }
  return createInitialState();
}

export async function resetSave(): Promise<GameState> {
  const fresh = createInitialState();
  await saveGame(fresh);
  return fresh;
}
