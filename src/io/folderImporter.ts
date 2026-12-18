import type { ModFileSource } from '../engine/modParser';

/**
 * Given a flat map of normalized relative file paths -> File objects,
 * detects one or more RoA mod roots (directories containing `config.ini` + `scripts/`).
 * Works whether the user drops a single character folder OR a parent folder with multiple mods!
 */
export function discoverModRootsFromPaths(paths: string[]): Array<{ prefix: string; id: string }> {
  const normPaths = paths.map((p) => p.replace(/\\/g, '/').replace(/^\/+/, ''));
  const configDirs: string[] = [];

  for (const p of normPaths) {
    const low = p.toLowerCase();
    if (low === 'config.ini') {
      configDirs.push('');
    } else if (low.endsWith('/config.ini')) {
      configDirs.push(p.slice(0, p.length - 'config.ini'.length));
    }
  }

  // Deduplicate and prefer shallowest mod roots (ignore nested sub-configs inside a mod)
  configDirs.sort((a, b) => a.length - b.length);
  const roots: Array<{ prefix: string; id: string }> = [];

  for (const prefix of configDirs) {
    if (roots.some((r) => r.prefix === '' || prefix.startsWith(r.prefix))) {
      continue;
    }
    const trimmed = prefix.replace(/\/+$/, '');
    const id = trimmed ? trimmed.slice(trimmed.lastIndexOf('/') + 1) : 'imported_mod';
    roots.push({ prefix, id });
  }

  return roots;
}

class BrowserFileMapSource implements ModFileSource {
  public readonly id: string;
  public readonly sourceKind: 'folder' | 'zip';
  public readonly canReload: boolean;
  private files: Map<string, File>;
  private blobUrls: Map<string, string> = new Map();

  constructor(
    id: string,
    files: Map<string, File>,
    sourceKind: 'folder' | 'zip',
    canReload: boolean,
  ) {
    this.id = id;
    this.files = files;
    this.sourceKind = sourceKind;
    this.canReload = canReload;
  }

  public listPaths(): string[] {
    return Array.from(this.files.keys());
  }

  public async readText(relPath: string): Promise<string | null> {
    const f = this.files.get(relPath);
    if (!f) return null;
    return f.text();
  }

  public async readBytes(relPath: string): Promise<Uint8Array | null> {
    const f = this.files.get(relPath);
    if (!f) return null;
    const buf = await f.arrayBuffer();
    return new Uint8Array(buf);
  }

  public async readHeaderBytes(relPath: string, maxBytes: number): Promise<Uint8Array | null> {
    const f = this.files.get(relPath);
    if (!f) return null;
    const buf = await f.slice(0, maxBytes).arrayBuffer();
    return new Uint8Array(buf);
  }

  public async getAssetUrl(relPath: string): Promise<string | null> {
    const existing = this.blobUrls.get(relPath);
    if (existing) return existing;
    const f = this.files.get(relPath);
    if (!f) return null;
    const url = URL.createObjectURL(f);
    this.blobUrls.set(relPath, url);
    return url;
  }

  public async snapshotFiles(): Promise<Record<string, Uint8Array>> {
    const out: Record<string, Uint8Array> = {};
    for (const [rel, f] of this.files.entries()) {
      const low = rel.toLowerCase();
      if (low.endsWith('.ogg') || low.endsWith('.wav') || low.endsWith('.aseprite')) continue;
      out[rel] = new Uint8Array(await f.arrayBuffer());
    }
    return out;
  }

  public revokeUrls(): void {
    for (const url of this.blobUrls.values()) {
      URL.revokeObjectURL(url);
    }
    this.blobUrls.clear();
  }
}

export interface ImportedFolderResult {
  sources: BrowserFileMapSource[];
  dirHandle?: FileSystemDirectoryHandle;
}

export interface LibraryModEntry {
  id: string;
  numericId: string | null;
  name: string;
  author: string;
  description: string;
  modType: number;
  version: string;
  finished: boolean;
  dirHandle?: FileSystemDirectoryHandle;
  loadSources: () => Promise<BrowserFileMapSource[]>;
  getThumbUrl: () => Promise<string | null>;
}

export type PickFolderOutcome =
  | { kind: 'mods'; sources: BrowserFileMapSource[]; dirHandle?: FileSystemDirectoryHandle }
  | { kind: 'library'; libraryName: string; entries: LibraryModEntry[]; rootHandle?: FileSystemDirectoryHandle };

const SKIP_DIRS = new Set(['node_modules', '__macosx', 'sounds', 'anims']);

/** Recursively walks a FileSystemDirectoryHandle (modern File System Access API), skipping heavy audio/aseprite folders. */
async function collectFromDirectoryHandle(
  handle: FileSystemDirectoryHandle,
  prefix = '',
  out = new Map<string, File>(),
): Promise<Map<string, File>> {
  const iter = (handle as unknown as {
    values(): AsyncIterableIterator<FileSystemFileHandle | FileSystemDirectoryHandle>;
  }).values();

  for await (const entry of iter) {
    const lowName = entry.name.toLowerCase();
    if (entry.name.startsWith('.') || SKIP_DIRS.has(lowName)) {
      continue;
    }
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'file') {
      if (lowName.endsWith('.aseprite') || lowName.endsWith('.ogg') || lowName.endsWith('.wav')) {
        continue;
      }
      try {
        const file = await (entry as FileSystemFileHandle).getFile();
        out.set(rel, file);
      } catch {
        // Ignore unreadable system files
      }
    } else if (entry.kind === 'directory') {
      await collectFromDirectoryHandle(entry as FileSystemDirectoryHandle, rel, out);
    }
  }
  return out;
}

/** Builds ModFileSources from a flat Map<relPath, File>. */
export function buildSourcesFromFileMap(
  fileMap: Map<string, File>,
  fallbackRootName: string,
  canReload = false,
): BrowserFileMapSource[] {
  const roots = discoverModRootsFromPaths(Array.from(fileMap.keys()));
  if (roots.length === 0) {
    // Allow loading a partial folder if it has scripts/ or sprites/ directly
    const hasScriptsOrSprites = Array.from(fileMap.keys()).some(
      (p) => /^scripts\//i.test(p) || /^sprites\//i.test(p),
    );
    if (!hasScriptsOrSprites) return [];
    return [new BrowserFileMapSource(fallbackRootName, fileMap, 'folder', canReload)];
  }

  return roots.map(({ prefix, id }) => {
    const subMap = new Map<string, File>();
    for (const [k, f] of fileMap.entries()) {
      if (prefix === '' || k.startsWith(prefix)) {
        const rel = prefix === '' ? k : k.slice(prefix.length);
        subMap.set(rel, f);
      }
    }
    const modId = id === 'imported_mod' ? fallbackRootName : id;
    return new BrowserFileMapSource(modId, subMap, 'folder', canReload);
  });
}

/** Supports Chrome/Edge `window.showDirectoryPicker` with one-click reload handle retention! */
export function supportsDirectoryPicker(): boolean {
  return typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

function quickParseIni(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  const cleaned = text.replace(/^\uFEFF/, '');
  for (const rawLine of cleaned.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';') || line.startsWith('#') || line.startsWith('[')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim().toLowerCase();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

async function readSubModSummary(subHandle: FileSystemDirectoryHandle): Promise<LibraryModEntry | null> {
  let cfgFile: File | null = null;
  let hasScriptsOrSprites = false;

  try {
    const cfgHandle = await subHandle.getFileHandle('config.ini');
    cfgFile = await cfgHandle.getFile();
  } catch {
    // Check if it's a WIP folder with scripts/ or sprites/
    try {
      await subHandle.getDirectoryHandle('scripts');
      hasScriptsOrSprites = true;
    } catch {
      try {
        await subHandle.getDirectoryHandle('sprites');
        hasScriptsOrSprites = true;
      } catch {
        return null;
      }
    }
  }

  let cfg: Record<string, string> = {};
  if (cfgFile) {
    try {
      cfg = quickParseIni(await cfgFile.text());
    } catch {
      // ignore
    }
  } else if (!hasScriptsOrSprites) {
    return null;
  }

  const folderId = subHandle.name;
  const urlDigits = (cfg['url'] || '').match(/\d{5,}/)?.[0] ?? null;
  const folderDigits = /^\d+$/.test(folderId) ? folderId : null;
  const numericId = folderDigits ?? urlDigits;
  const name = (cfg['name'] || '').trim() || folderId;
  const author = (cfg['author'] || '').trim();
  const description = [cfg['description'], cfg['info1'], cfg['info2'], cfg['info3']]
    .filter((s): s is string => Boolean(s && s.trim()))
    .join(' ');
  const modType = parseInt(cfg['type'] || '0', 10) || 0;
  const version = `${cfg['major version'] || '1'}.${cfg['minor version'] || '0'}`;
  const finished = cfg['finished'] === '1';

  let cachedThumbUrl: string | null | undefined = undefined;
  const getThumbUrl = async (): Promise<string | null> => {
    if (cachedThumbUrl !== undefined) return cachedThumbUrl;
    for (const candidate of ['icon.png', 'charselect.png', 'portrait.png', 'preview.png']) {
      try {
        const fh = await subHandle.getFileHandle(candidate);
        const f = await fh.getFile();
        cachedThumbUrl = URL.createObjectURL(f);
        return cachedThumbUrl;
      } catch {
        // try next
      }
    }
    cachedThumbUrl = null;
    return null;
  };

  return {
    id: folderId,
    numericId,
    name,
    author,
    description,
    modType,
    version,
    finished,
    dirHandle: subHandle,
    loadSources: () => loadModSourceFromDirectoryHandle(subHandle),
    getThumbUrl,
  };
}

/**
 * Picks either a single RoA character folder OR a parent Workshop library folder (e.g. steamapps/workshop/content/383980).
 * For multi-mod folders, fast-indexes ONLY `config.ini` in parallel batches so 1,000+ mods load in ~1–2s!
 */
export async function pickFolderOrLibrary(
  onProgress?: (scanned: number, total: number) => void,
): Promise<PickFolderOutcome | null> {
  const picker = (window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;
  if (!picker) return null;

  let handle: FileSystemDirectoryHandle;
  try {
    handle = await picker({ mode: 'read' });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }

  // Inspect top-level entries first to distinguish single-mod vs multi-mod library folder
  const topIter = (handle as unknown as {
    values(): AsyncIterableIterator<FileSystemFileHandle | FileSystemDirectoryHandle>;
  }).values();

  let hasTopConfig = false;
  let hasTopScriptsOrSprites = false;
  const subDirs: FileSystemDirectoryHandle[] = [];

  for await (const entry of topIter) {
    const low = entry.name.toLowerCase();
    if (entry.kind === 'file' && low === 'config.ini') {
      hasTopConfig = true;
    } else if (entry.kind === 'directory') {
      if (low === 'scripts' || low === 'sprites') {
        hasTopScriptsOrSprites = true;
      } else if (!entry.name.startsWith('.') && !SKIP_DIRS.has(low)) {
        subDirs.push(entry as FileSystemDirectoryHandle);
      }
    }
  }

  // Case 1: User picked a single character folder directly
  if (hasTopConfig || hasTopScriptsOrSprites) {
    const fileMap = await collectFromDirectoryHandle(handle);
    const sources = buildSourcesFromFileMap(fileMap, handle.name, true);
    return { kind: 'mods', sources, dirHandle: handle };
  }

  // Case 2: User picked a parent folder containing multiple mods (e.g. Steam Workshop 383980)
  if (subDirs.length >= 2) {
    const entries: LibraryModEntry[] = [];
    const BATCH = 36;
    let scanned = 0;

    for (let i = 0; i < subDirs.length; i += BATCH) {
      const slice = subDirs.slice(i, i + BATCH);
      const batchRes = await Promise.all(slice.map((d) => readSubModSummary(d)));
      for (const item of batchRes) {
        if (item) entries.push(item);
      }
      scanned += slice.length;
      onProgress?.(scanned, subDirs.length);
    }

    if (entries.length >= 2) {
      entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
      return {
        kind: 'library',
        libraryName: handle.name,
        entries,
        rootHandle: handle,
      };
    }
    if (entries.length === 1) {
      const only = entries[0];
      const src = await only.loadSources();
      return { kind: 'mods', sources: src, dirHandle: only.dirHandle };
    }
  }

  // Fallback: deep walk small folder
  const fileMap = await collectFromDirectoryHandle(handle);
  const sources = buildSourcesFromFileMap(fileMap, handle.name, true);
  return { kind: 'mods', sources, dirHandle: handle };
}

export async function loadModSourceFromDirectoryHandle(
  handle: FileSystemDirectoryHandle,
): Promise<BrowserFileMapSource[]> {
  const fileMap = await collectFromDirectoryHandle(handle);
  return buildSourcesFromFileMap(fileMap, handle.name, true);
}

export async function pickFolderWithHandle(): Promise<ImportedFolderResult | null> {
  const picker = (window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' }) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;
  if (!picker) return null;

  try {
    const handle = await picker({ mode: 'read' });
    const fileMap = await collectFromDirectoryHandle(handle);
    const sources = buildSourcesFromFileMap(fileMap, handle.name, true);
    return { sources, dirHandle: handle };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return null;
    }
    throw err;
  }
}

export async function reloadFromDirectoryHandle(
  handle: FileSystemDirectoryHandle,
): Promise<BrowserFileMapSource[]> {
  const fileMap = await collectFromDirectoryHandle(handle);
  return buildSourcesFromFileMap(fileMap, handle.name, true);
}

/**
 * Builds either a single mod OR a lazy Character Library directly from a FileList
 * (from `<input type="file" webkitdirectory>` or Drag & Drop).
 * Unlike Chromium's `showDirectoryPicker()`, `webkitdirectory` & `webkitGetAsEntry`
 * have FULL read access to `config.ini` so character names, authors, and types always load!
 */
export async function buildFolderOrLibraryFromFileMap(
  rawFileMap: Map<string, File>,
  rootLabel: string,
  onProgress?: (scanned: number, total: number) => void,
): Promise<PickFolderOutcome | null> {
  // Filter out heavy audio/aseprite/hidden files up front
  const fileMap = new Map<string, File>();
  for (const [rawPath, file] of rawFileMap.entries()) {
    const norm = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const segments = norm.split('/');
    if (segments.some((s) => s.startsWith('.') || SKIP_DIRS.has(s.toLowerCase()))) {
      continue;
    }
    const low = norm.toLowerCase();
    if (low.endsWith('.aseprite') || low.endsWith('.ogg') || low.endsWith('.wav')) {
      continue;
    }
    fileMap.set(norm, file);
  }

  if (fileMap.size === 0) return null;

  const paths = Array.from(fileMap.keys());
  const roots = discoverModRootsFromPaths(paths);

  // Single mod (or partial WIP mod without config.ini)
  if (roots.length <= 1) {
    const sources = buildSourcesFromFileMap(fileMap, rootLabel, false);
    if (sources.length === 0) return null;
    return { kind: 'mods', sources };
  }

  // Multi-mod library (e.g. Steam Workshop 383980 with 1,000+ folders!)
  // Group files by mod prefix in O(N) using a prefix map
  const modFileMaps = new Map<string, { id: string; prefix: string; files: Map<string, File> }>();
  for (const r of roots) {
    modFileMaps.set(r.prefix, { id: r.id, prefix: r.prefix, files: new Map() });
  }

  // Determine common root depth for O(1) prefix lookup
  // Most Workshop folders look like: `383980/1866016173/config.ini` (prefix = `383980/1866016173/`)
  for (const [normPath, file] of fileMap.entries()) {
    // Find matching prefix by walking '/' boundaries (O(depth) ~ 2-3 ops, NOT O(roots)!)
    let slashIdx = normPath.indexOf('/');
    while (slashIdx >= 0) {
      const candidatePrefix = normPath.slice(0, slashIdx + 1);
      const bucket = modFileMaps.get(candidatePrefix);
      if (bucket) {
        bucket.files.set(normPath.slice(candidatePrefix.length), file);
        break;
      }
      slashIdx = normPath.indexOf('/', slashIdx + 1);
    }
  }

  const groups = Array.from(modFileMaps.values());
  const entries: LibraryModEntry[] = [];
  const BATCH = 48;
  let scanned = 0;

  for (let i = 0; i < groups.length; i += BATCH) {
    const slice = groups.slice(i, i + BATCH);
    const batchEntries = await Promise.all(
      slice.map(async (g): Promise<LibraryModEntry | null> => {
        // Case-insensitive lookup for config.ini and thumbnails inside g.files
        let cfgFile: File | null = null;
        const thumbCandidates: Record<string, File> = {};

        for (const [rel, f] of g.files.entries()) {
          const low = rel.toLowerCase();
          if (low === 'config.ini') cfgFile = f;
          else if (
            low === 'icon.png' ||
            low === 'charselect.png' ||
            low === 'portrait.png' ||
            low === 'preview.png'
          ) {
            thumbCandidates[low] = f;
          }
        }

        let cfg: Record<string, string> = {};
        if (cfgFile) {
          try {
            cfg = quickParseIni(await cfgFile.text());
          } catch {
            // ignore
          }
        }

        const folderId = g.id;
        const urlDigits = (cfg['url'] || '').match(/\d{5,}/)?.[0] ?? null;
        const folderDigits = /^\d+$/.test(folderId) ? folderId : null;
        const numericId = folderDigits ?? urlDigits;
        const name = (cfg['name'] || '').trim() || folderId;
        const author = (cfg['author'] || '').trim();
        const description = [cfg['description'], cfg['info1'], cfg['info2'], cfg['info3']]
          .filter((s): s is string => Boolean(s && s.trim()))
          .join(' ');
        const modType = parseInt(cfg['type'] || '0', 10) || 0;
        const version = `${cfg['major version'] || '1'}.${cfg['minor version'] || '0'}`;
        const finished = cfg['finished'] === '1';

        let cachedThumb: string | null | undefined = undefined;
        const getThumbUrl = async (): Promise<string | null> => {
          if (cachedThumb !== undefined) return cachedThumb;
          const pick =
            thumbCandidates['icon.png'] ??
            thumbCandidates['charselect.png'] ??
            thumbCandidates['portrait.png'] ??
            thumbCandidates['preview.png'] ??
            null;
          cachedThumb = pick ? URL.createObjectURL(pick) : null;
          return cachedThumb;
        };

        return {
          id: folderId,
          numericId,
          name,
          author,
          description,
          modType,
          version,
          finished,
          loadSources: async () => [new BrowserFileMapSource(folderId, g.files, 'folder', false)],
          getThumbUrl,
        };
      }),
    );

    for (const item of batchEntries) {
      if (item) entries.push(item);
    }
    scanned += slice.length;
    onProgress?.(scanned, groups.length);
  }

  entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  return {
    kind: 'library',
    libraryName: rootLabel,
    entries,
  };
}

export async function buildFolderOrLibraryFromFileList(
  fileList: FileList | File[],
  onProgress?: (scanned: number, total: number) => void,
): Promise<PickFolderOutcome | null> {
  const fileMap = new Map<string, File>();
  let topDir = 'imported_folder';
  const files = Array.from(fileList);

  for (const f of files) {
    const rawRel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    const norm = rawRel.replace(/\\/g, '/').replace(/^\/+/, '');
    if (topDir === 'imported_folder') {
      const slash = norm.indexOf('/');
      if (slash > 0) topDir = norm.slice(0, slash);
    }
    fileMap.set(norm, f);
  }

  return buildFolderOrLibraryFromFileMap(fileMap, topDir, onProgress);
}

/** Fallback for Firefox/Safari `<input type="file" webkitdirectory>` FileList. */
export function buildSourcesFromFileList(fileList: FileList | File[]): BrowserFileMapSource[] {
  const fileMap = new Map<string, File>();
  let topDir = 'imported_mod';
  const files = Array.from(fileList);

  for (const f of files) {
    const rawRel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
    const norm = rawRel.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!topDir || topDir === 'imported_mod') {
      const slash = norm.indexOf('/');
      if (slash > 0) topDir = norm.slice(0, slash);
    }
    fileMap.set(norm, f);
  }
  return buildSourcesFromFileMap(fileMap, topDir, false);
}

// --- Drag & Drop DataTransferItem.webkitGetAsEntry ---

interface WebkitEntry {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
  createReader?: () => {
    readEntries: (cb: (entries: WebkitEntry[]) => void, err?: (e: unknown) => void) => void;
  };
}

async function readAllDirectoryEntries(entry: WebkitEntry): Promise<WebkitEntry[]> {
  const reader = entry.createReader?.();
  if (!reader) return [];
  const all: WebkitEntry[] = [];
  while (true) {
    const batch = await new Promise<WebkitEntry[]>((resolve, reject) => {
      reader.readEntries(resolve, reject);
    });
    if (batch.length === 0) break;
    all.push(...batch);
  }
  return all;
}

async function walkWebkitEntry(
  entry: WebkitEntry,
  prefix: string,
  out: Map<string, File>,
): Promise<void> {
  const lowName = entry.name.toLowerCase();
  if (entry.name.startsWith('.') || SKIP_DIRS.has(lowName)) {
    return;
  }
  const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
  if (entry.isFile && entry.file) {
    if (lowName.endsWith('.aseprite') || lowName.endsWith('.ogg') || lowName.endsWith('.wav')) {
      return;
    }
    try {
      const file = await new Promise<File>((resolve, reject) => {
        entry.file!(resolve, reject);
      });
      out.set(rel, file);
    } catch {
      // skip unreadable
    }
  } else if (entry.isDirectory) {
    const children = await readAllDirectoryEntries(entry);
    for (const child of children) {
      await walkWebkitEntry(child, rel, out);
    }
  }
}

export interface DropImportResult {
  folderOutcome: PickFolderOutcome | null;
  zipFiles: File[];
}

export async function collectDroppedItems(
  dataTransfer: DataTransfer,
  onProgress?: (scanned: number, total: number) => void,
): Promise<DropImportResult> {
  const zipFiles: File[] = [];
  const fileMap = new Map<string, File>();
  let rootName = 'dropped_mod';

  const items = Array.from(dataTransfer.items || []);
  const entries: WebkitEntry[] = [];

  for (const item of items) {
    if (item.kind !== 'file') continue;
    const webkitGet = (item as DataTransferItem & { webkitGetAsEntry?: () => WebkitEntry | null }).webkitGetAsEntry;
    const entry = webkitGet ? webkitGet.call(item) : null;
    if (entry) {
      entries.push(entry);
    } else {
      const f = item.getAsFile();
      if (f) {
        if (f.name.toLowerCase().endsWith('.zip')) zipFiles.push(f);
        else fileMap.set(f.name, f);
      }
    }
  }

  for (const entry of entries) {
    if (entry.isFile && entry.name.toLowerCase().endsWith('.zip') && entry.file) {
      const f = await new Promise<File>((resolve, reject) => entry.file!(resolve, reject));
      zipFiles.push(f);
    } else {
      if (entry.isDirectory && rootName === 'dropped_mod') {
        rootName = entry.name;
      }
      await walkWebkitEntry(entry, '', fileMap);
    }
  }

  const folderOutcome =
    fileMap.size > 0
      ? await buildFolderOrLibraryFromFileMap(fileMap, rootName, onProgress)
      : null;

  return { folderOutcome, zipFiles };
}
