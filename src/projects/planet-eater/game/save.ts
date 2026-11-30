import type { PlanetSize } from './config';
import type { Economy } from './economy';

/**
 * One local save slot in IndexedDB (dig tiles can reach a few MB, too big for
 * localStorage). Solo game: nothing leaves the device.
 */
export interface SaveGame {
  version: 1;
  seed: number;
  size: PlanetSize;
  economy: Economy;
  removedVolume: number;
  tileKeys: number[];
  tileData: Float32Array;
  /** Last surface position (unit direction), for beaming back down. */
  landing: [number, number, number] | null;
  savedAt: number;
}

const DB = 'waffle-planet-eater';
const STORE = 'saves';
const SLOT = 'slot1';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => {
      resolve(req.result);
    };
    req.onerror = () => {
      reject(req.error ?? new Error('IndexedDB unavailable'));
    };
  });
}

function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        t.oncomplete = () => {
          db.close();
          resolve(req.result);
        };
        t.onerror = () => {
          db.close();
          reject(t.error ?? new Error('Save failed'));
        };
      }),
  );
}

export async function loadGame(): Promise<SaveGame | null> {
  try {
    const v = (await tx('readonly', (s) => s.get(SLOT))) as SaveGame | undefined;
    return v?.version === 1 ? v : null;
  } catch {
    return null;
  }
}

export async function saveGame(save: SaveGame): Promise<void> {
  await tx('readwrite', (s) => s.put(save, SLOT));
}

export async function deleteGame(): Promise<void> {
  await tx('readwrite', (s) => s.delete(SLOT));
}
