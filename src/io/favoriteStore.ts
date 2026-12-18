import type { ModFileSource } from '../engine/modParser';

const DB_NAME = 'roa_frame_viewer_v1';
const DB_VERSION = 1;
const STORE_MODS = 'favorite_mods';
const STORE_META = 'meta';
const LS_KEYS_KEY = 'roa_viewer_favorites_v1';
const MAX_SINGLE_MOD_CACHE_BYTES = 45 * 1024 * 1024; // 45 MB safety cap per cached mod

export interface CachedFavoriteModRecord {
  favKey: string;
  id: string;
  numericId: string | null;
  name: string;
  author: string;
  savedAt: number;
  files: Record<string, Uint8Array>;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
let idbBlocked = false;

export function isPersistentCacheBlocked(): boolean {
  return idbBlocked;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    idbBlocked = true;
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_MODS)) {
          db.createObjectStore(STORE_MODS, { keyPath: 'favKey' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        idbBlocked = true;
        resolve(null);
      };
      req.onblocked = () => {
        resolve(null);
      };
    } catch {
      idbBlocked = true;
      resolve(null);
    }
  });

  return dbPromise;
}

export function loadFavoriteKeysFromLocalStorage(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_KEYS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveFavoriteKeysToLocalStorage(keys: Iterable<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_KEYS_KEY, JSON.stringify(Array.from(keys)));
  } catch {
    // ignore opaque-origin or quota errors
  }
}

export async function persistFavoriteKeys(keys: Iterable<string>): Promise<void> {
  const arr = Array.from(keys);
  saveFavoriteKeysToLocalStorage(arr);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key: 'favorite_keys', value: arr });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadAllFavoriteKeys(): Promise<Set<string>> {
  const keys = new Set<string>(loadFavoriteKeysFromLocalStorage());
  const db = await openDb();
  if (!db) return keys;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_META, STORE_MODS], 'readonly');
      const metaReq = tx.objectStore(STORE_META).get('favorite_keys');
      metaReq.onsuccess = () => {
        const val = metaReq.result?.value;
        if (Array.isArray(val)) {
          for (const k of val) {
            if (typeof k === 'string') keys.add(k);
          }
        }
      };
      const modsReq = tx.objectStore(STORE_MODS).getAllKeys();
      modsReq.onsuccess = () => {
        for (const k of modsReq.result || []) {
          if (typeof k === 'string') keys.add(k);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  // Keep localStorage in sync
  saveFavoriteKeysToLocalStorage(keys);
  return keys;
}

export async function saveFavoriteModCache(
  record: CachedFavoriteModRecord,
): Promise<{ saved: boolean; reason?: 'blocked' | 'too_large' | 'error' }> {
  let totalBytes = 0;
  for (const bytes of Object.values(record.files)) {
    totalBytes += bytes.byteLength;
  }
  if (totalBytes > MAX_SINGLE_MOD_CACHE_BYTES) {
    return { saved: false, reason: 'too_large' };
  }

  const db = await openDb();
  if (!db) return { saved: false, reason: 'blocked' };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MODS, 'readwrite');
      tx.objectStore(STORE_MODS).put(record);
      tx.oncomplete = () => resolve({ saved: true });
      tx.onerror = () => resolve({ saved: false, reason: 'error' });
    } catch {
      resolve({ saved: false, reason: 'error' });
    }
  });
}

export async function removeFavoriteModCache(favKey: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_MODS, 'readwrite');
      tx.objectStore(STORE_MODS).delete(favKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadAllCachedFavoriteMods(): Promise<CachedFavoriteModRecord[]> {
  const db = await openDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MODS, 'readonly');
      const req = tx.objectStore(STORE_MODS).getAll();
      req.onsuccess = () => {
        const list = (req.result as CachedFavoriteModRecord[]) || [];
        list.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

/**
 * ModFileSource backed by an IndexedDB-cached favorite character snapshot.
 */
export class CachedModFileSource implements ModFileSource {
  public readonly id: string;
  public readonly sourceKind = 'folder' as const;
  public readonly canReload = false;
  private files: Record<string, Uint8Array>;
  private blobUrls = new Map<string, string>();
  private decoder = new TextDecoder('utf-8');

  constructor(record: CachedFavoriteModRecord) {
    this.id = record.id;
    this.files = record.files;
  }

  public listPaths(): string[] {
    return Object.keys(this.files);
  }

  public async readBytes(relPath: string): Promise<Uint8Array | null> {
    const raw = this.files[relPath];
    if (!raw) return null;
    return raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  }

  public async readHeaderBytes(relPath: string, maxBytes: number): Promise<Uint8Array | null> {
    const b = await this.readBytes(relPath);
    if (!b) return null;
    return b.subarray(0, Math.min(maxBytes, b.length));
  }

  public async readText(relPath: string): Promise<string | null> {
    const b = await this.readBytes(relPath);
    if (!b) return null;
    return this.decoder.decode(b);
  }

  public async getAssetUrl(relPath: string): Promise<string | null> {
    const existing = this.blobUrls.get(relPath);
    if (existing) return existing;
    const b = await this.readBytes(relPath);
    if (!b) return null;
    const mime = relPath.toLowerCase().endsWith('.png') ? 'image/png' : 'application/octet-stream';
    const copy = new Uint8Array(b.byteLength);
    copy.set(b);
    const url = URL.createObjectURL(new Blob([copy], { type: mime }));
    this.blobUrls.set(relPath, url);
    return url;
  }

  public async snapshotFiles(): Promise<Record<string, Uint8Array>> {
    return this.files;
  }
}

/** Exports favorite IDs to a downloadable JSON file for backup / cross-browser portability. */
export function exportFavoritesJson(keys: Iterable<string>): void {
  const payload = {
    app: 'ROA-Frame-Viewer',
    version: 1,
    exportedAt: new Date().toISOString(),
    favorites: Array.from(keys),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'roa-frame-viewer-favorites.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function parseFavoritesJsonFile(file: File): Promise<string[]> {
  const txt = await file.text();
  const data = JSON.parse(txt) as unknown;
  if (Array.isArray(data)) {
    return data.filter((x): x is string => typeof x === 'string');
  }
  if (data && typeof data === 'object' && 'favorites' in data && Array.isArray((data as { favorites: unknown }).favorites)) {
    return (data as { favorites: unknown[] }).favorites.filter((x): x is string => typeof x === 'string');
  }
  return [];
}
