import type { ModFileSource } from '../engine/modParser';

const DB_NAME = 'roa_frame_viewer_v1';
const DB_VERSION = 2;
const STORE_LEGACY_FAV_MODS = 'favorite_mods';
const STORE_META = 'meta';
const STORE_IMPORTED_META = 'imported_meta';
const STORE_IMPORTED_FILES = 'imported_files';

const LS_KEYS_KEY = 'roa_viewer_favorites_v1';
const LS_LAST_ACTIVE_KEY = 'roa_viewer_last_active_v1';
const MAX_SINGLE_MOD_CACHE_BYTES = 45 * 1024 * 1024; // 45 MB safety cap per cached mod
const MAX_THUMB_BYTES = 256 * 1024; // 256 KB max thumbnail stored in lightweight index

/** Legacy v1 record format (kept for seamless migration). */
export interface CachedFavoriteModRecord {
  favKey: string;
  id: string;
  numericId: string | null;
  name: string;
  author: string;
  savedAt: number;
  files: Record<string, Uint8Array>;
}

/** Lightweight metadata record stored in `imported_meta` (fast to load even for 700+ characters). */
export interface CachedImportedModMeta {
  storageKey: string;
  id: string;
  numericId: string | null;
  name: string;
  author: string;
  description: string;
  modType: number;
  version: string;
  finished: boolean;
  attacksExtracted: number;
  savedAt: number;
  totalBytes: number;
  thumbBytes: Uint8Array | null;
}

/** Heavy file payload stored separately in `imported_files` (read on-demand only when opening a character). */
export interface CachedImportedModFiles {
  storageKey: string;
  id: string;
  savedAt: number;
  totalBytes: number;
  files: Record<string, Uint8Array>;
}

export type CacheSaveResult = {
  saved: boolean;
  reason?: 'blocked' | 'too_large' | 'quota' | 'error';
};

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
        if (!db.objectStoreNames.contains(STORE_LEGACY_FAV_MODS)) {
          db.createObjectStore(STORE_LEGACY_FAV_MODS, { keyPath: 'favKey' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_IMPORTED_META)) {
          db.createObjectStore(STORE_IMPORTED_META, { keyPath: 'storageKey' });
        }
        if (!db.objectStoreNames.contains(STORE_IMPORTED_FILES)) {
          db.createObjectStore(STORE_IMPORTED_FILES, { keyPath: 'storageKey' });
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

/** Extracts a tiny root portrait/icon PNG from a mod's files for instant thumbnail display. */
export function extractThumbBytesFromFiles(
  files: Record<string, Uint8Array>,
): Uint8Array | null {
  const candidates = [
    'charselect.png',
    'icon.png',
    'result_small.png',
    'portrait.png',
    'preview.png',
  ];
  const lowerMap = new Map<string, Uint8Array>();
  for (const [rel, bytes] of Object.entries(files)) {
    if (!rel.includes('/')) {
      lowerMap.set(rel.toLowerCase(), bytes);
    }
  }
  for (const name of candidates) {
    const found = lowerMap.get(name);
    if (found && found.byteLength > 0 && found.byteLength <= MAX_THUMB_BYTES) {
      return found;
    }
  }
  return null;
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
      const stores = db.objectStoreNames.contains(STORE_LEGACY_FAV_MODS)
        ? [STORE_META, STORE_LEGACY_FAV_MODS]
        : [STORE_META];
      const tx = db.transaction(stores, 'readonly');
      const metaReq = tx.objectStore(STORE_META).get('favorite_keys');
      metaReq.onsuccess = () => {
        const val = metaReq.result?.value;
        if (Array.isArray(val)) {
          for (const k of val) {
            if (typeof k === 'string') keys.add(k);
          }
        }
      };
      if (db.objectStoreNames.contains(STORE_LEGACY_FAV_MODS)) {
        const modsReq = tx.objectStore(STORE_LEGACY_FAV_MODS).getAllKeys();
        modsReq.onsuccess = () => {
          for (const k of modsReq.result || []) {
            if (typeof k === 'string') keys.add(k);
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  saveFavoriteKeysToLocalStorage(keys);
  return keys;
}

export function loadLastActiveModKeyFromLocalStorage(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(LS_LAST_ACTIVE_KEY);
    return val && val.trim() ? val : null;
  } catch {
    return null;
  }
}

export async function saveLastActiveModKey(key: string | null): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      if (key) window.localStorage.setItem(LS_LAST_ACTIVE_KEY, key);
      else window.localStorage.removeItem(LS_LAST_ACTIVE_KEY);
    } catch {
      // ignore
    }
  }
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_META, 'readwrite');
      if (key) {
        tx.objectStore(STORE_META).put({ key: 'last_active_mod', value: key });
      } else {
        tx.objectStore(STORE_META).delete('last_active_mod');
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadLastActiveModKey(): Promise<string | null> {
  const fromLs = loadLastActiveModKeyFromLocalStorage();
  const db = await openDb();
  if (!db) return fromLs;

  const fromIdb = await new Promise<string | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('last_active_mod');
      req.onsuccess = () => {
        const val = req.result?.value;
        resolve(typeof val === 'string' && val.trim() ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return fromIdb ?? fromLs;
}

/**
 * Saves an imported character into the two-tier IndexedDB cache:
 * - `imported_meta`: lightweight index card (~3 KB) loaded on startup
 * - `imported_files`: full script/sprite snapshot read lazily only when opening the character
 */
export async function saveImportedModCache(
  metaInput: Omit<CachedImportedModMeta, 'totalBytes' | 'thumbBytes'>,
  files: Record<string, Uint8Array>,
): Promise<CacheSaveResult> {
  let totalBytes = 0;
  for (const bytes of Object.values(files)) {
    totalBytes += bytes.byteLength;
  }
  if (totalBytes > MAX_SINGLE_MOD_CACHE_BYTES) {
    return { saved: false, reason: 'too_large' };
  }

  const db = await openDb();
  if (!db) return { saved: false, reason: 'blocked' };

  const thumbBytes = extractThumbBytesFromFiles(files);
  const metaRecord: CachedImportedModMeta = {
    ...metaInput,
    totalBytes,
    thumbBytes,
  };
  const filesRecord: CachedImportedModFiles = {
    storageKey: metaInput.storageKey,
    id: metaInput.id,
    savedAt: metaInput.savedAt,
    totalBytes,
    files,
  };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_IMPORTED_META, STORE_IMPORTED_FILES], 'readwrite');
      tx.objectStore(STORE_IMPORTED_META).put(metaRecord);
      tx.objectStore(STORE_IMPORTED_FILES).put(filesRecord);
      tx.oncomplete = () => resolve({ saved: true });
      tx.onabort = () => {
        const name = tx.error?.name || '';
        resolve({
          saved: false,
          reason: name === 'QuotaExceededError' ? 'quota' : 'error',
        });
      };
      tx.onerror = () => {
        const name = tx.error?.name || '';
        resolve({
          saved: false,
          reason: name === 'QuotaExceededError' ? 'quota' : 'error',
        });
      };
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      resolve({
        saved: false,
        reason: name === 'QuotaExceededError' ? 'quota' : 'error',
      });
    }
  });
}

/**
 * One-time silent migration of any legacy v1 `favorite_mods` records into `imported_meta` + `imported_files`
 * so existing v1.0.0 users never lose previously starred characters and never see unstarred keys resurrected.
 */
async function migrateLegacyFavoritesIfNeeded(db: IDBDatabase): Promise<void> {
  if (!db.objectStoreNames.contains(STORE_LEGACY_FAV_MODS)) return;

  const legacyList = await new Promise<CachedFavoriteModRecord[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_LEGACY_FAV_MODS, 'readonly');
      const req = tx.objectStore(STORE_LEGACY_FAV_MODS).getAll();
      req.onsuccess = () => resolve((req.result as CachedFavoriteModRecord[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });

  if (legacyList.length === 0) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(
        [STORE_IMPORTED_META, STORE_IMPORTED_FILES, STORE_LEGACY_FAV_MODS],
        'readwrite',
      );
      const metaStore = tx.objectStore(STORE_IMPORTED_META);
      const filesStore = tx.objectStore(STORE_IMPORTED_FILES);
      const legacyStore = tx.objectStore(STORE_LEGACY_FAV_MODS);

      for (const rec of legacyList) {
        let totalBytes = 0;
        for (const bytes of Object.values(rec.files || {})) {
          totalBytes += bytes.byteLength;
        }
        const meta: CachedImportedModMeta = {
          storageKey: rec.favKey,
          id: rec.id,
          numericId: rec.numericId,
          name: rec.name,
          author: rec.author || '',
          description: '',
          modType: 0,
          version: '1.0',
          finished: true,
          attacksExtracted: 0,
          savedAt: rec.savedAt || Date.now(),
          totalBytes,
          thumbBytes: extractThumbBytesFromFiles(rec.files || {}),
        };
        const filesRec: CachedImportedModFiles = {
          storageKey: rec.favKey,
          id: rec.id,
          savedAt: rec.savedAt || Date.now(),
          totalBytes,
          files: rec.files || {},
        };
        metaStore.put(meta);
        filesStore.put(filesRec);
        legacyStore.delete(rec.favKey);
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Loads ONLY the lightweight index cards (`imported_meta`) on startup.
 * Fast (< 50 ms even for 700+ cached characters) because heavy sprites/scripts are NOT read here!
 */
export async function loadAllCachedImportedMeta(): Promise<CachedImportedModMeta[]> {
  const db = await openDb();
  if (!db) return [];

  await migrateLegacyFavoritesIfNeeded(db);

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_IMPORTED_META, 'readonly');
      const req = tx.objectStore(STORE_IMPORTED_META).getAll();
      req.onsuccess = () => {
        const list = (req.result as CachedImportedModMeta[]) || [];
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
 * Lazily reads ONE character's script/sprite snapshot from `imported_files` when the user opens it.
 */
export async function loadCachedImportedFiles(
  storageKey: string,
): Promise<CachedImportedModFiles | null> {
  const db = await openDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_IMPORTED_FILES, 'readonly');
      const req = tx.objectStore(STORE_IMPORTED_FILES).get(storageKey);
      req.onsuccess = () => {
        resolve((req.result as CachedImportedModFiles | undefined) ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Removes a single character from local IndexedDB cache (both index + files). */
export async function removeImportedModCache(storageKey: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const stores = db.objectStoreNames.contains(STORE_LEGACY_FAV_MODS)
        ? [STORE_IMPORTED_META, STORE_IMPORTED_FILES, STORE_LEGACY_FAV_MODS]
        : [STORE_IMPORTED_META, STORE_IMPORTED_FILES];
      const tx = db.transaction(stores, 'readwrite');
      tx.objectStore(STORE_IMPORTED_META).delete(storageKey);
      tx.objectStore(STORE_IMPORTED_FILES).delete(storageKey);
      if (db.objectStoreNames.contains(STORE_LEGACY_FAV_MODS)) {
        tx.objectStore(STORE_LEGACY_FAV_MODS).delete(storageKey);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Clears all imported character snapshots from IndexedDB (keeps favoriteKeys list intact). */
export async function clearAllImportedModCaches(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const stores = db.objectStoreNames.contains(STORE_LEGACY_FAV_MODS)
        ? [STORE_IMPORTED_META, STORE_IMPORTED_FILES, STORE_LEGACY_FAV_MODS]
        : [STORE_IMPORTED_META, STORE_IMPORTED_FILES];
      const tx = db.transaction(stores, 'readwrite');
      tx.objectStore(STORE_IMPORTED_META).clear();
      tx.objectStore(STORE_IMPORTED_FILES).clear();
      if (db.objectStoreNames.contains(STORE_LEGACY_FAV_MODS)) {
        tx.objectStore(STORE_LEGACY_FAV_MODS).clear();
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * ModFileSource backed by an IndexedDB-cached character snapshot.
 */
export class CachedModFileSource implements ModFileSource {
  public readonly id: string;
  public readonly sourceKind = 'folder' as const;
  public readonly canReload = false;
  private files: Record<string, Uint8Array>;
  private blobUrls = new Map<string, string>();
  private decoder = new TextDecoder('utf-8');

  constructor(record: { id: string; files: Record<string, Uint8Array> }) {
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

  public revokeUrls(): void {
    for (const url of this.blobUrls.values()) {
      URL.revokeObjectURL(url);
    }
    this.blobUrls.clear();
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
