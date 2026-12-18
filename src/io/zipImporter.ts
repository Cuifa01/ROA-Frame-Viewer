import { unzipSync } from 'fflate';
import type { ModFileSource } from '../engine/modParser';
import { discoverModRootsFromPaths } from './folderImporter';

class ZipModSource implements ModFileSource {
  public readonly id: string;
  public readonly sourceKind = 'zip' as const;
  public readonly canReload = false;
  private entries: Map<string, Uint8Array>;
  private blobUrls: Map<string, string> = new Map();
  private decoder = new TextDecoder('utf-8');

  constructor(id: string, entries: Map<string, Uint8Array>) {
    this.id = id;
    this.entries = entries;
  }

  public listPaths(): string[] {
    return Array.from(this.entries.keys());
  }

  public async readText(relPath: string): Promise<string | null> {
    const bytes = this.entries.get(relPath);
    if (!bytes) return null;
    return this.decoder.decode(bytes);
  }

  public async readBytes(relPath: string): Promise<Uint8Array | null> {
    return this.entries.get(relPath) ?? null;
  }

  public async readHeaderBytes(relPath: string, maxBytes: number): Promise<Uint8Array | null> {
    const bytes = this.entries.get(relPath);
    if (!bytes) return null;
    return bytes.subarray(0, Math.min(maxBytes, bytes.length));
  }

  public async getAssetUrl(relPath: string): Promise<string | null> {
    const existing = this.blobUrls.get(relPath);
    if (existing) return existing;
    const bytes = this.entries.get(relPath);
    if (!bytes) return null;
    const mime = relPath.toLowerCase().endsWith('.png') ? 'image/png' : 'application/octet-stream';
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const url = URL.createObjectURL(new Blob([copy], { type: mime }));
    this.blobUrls.set(relPath, url);
    return url;
  }

  public async snapshotFiles(): Promise<Record<string, Uint8Array>> {
    const out: Record<string, Uint8Array> = {};
    for (const [rel, bytes] of this.entries.entries()) {
      const low = rel.toLowerCase();
      if (low.endsWith('.ogg') || low.endsWith('.wav') || low.endsWith('.aseprite')) continue;
      out[rel] = bytes;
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

export async function importZipFile(file: File): Promise<ZipModSource[]> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const rawEntries = unzipSync(buf);

  const allFiles = new Map<string, Uint8Array>();
  for (const [rawPath, bytes] of Object.entries(rawEntries)) {
    const norm = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!norm || norm.endsWith('/') || norm.startsWith('__MACOSX/') || norm.includes('/.')) {
      continue;
    }
    allFiles.set(norm, bytes);
  }

  const baseZipName = file.name.replace(/\.zip$/i, '');
  const roots = discoverModRootsFromPaths(Array.from(allFiles.keys()));

  if (roots.length === 0) {
    const hasScriptsOrSprites = Array.from(allFiles.keys()).some(
      (p) => /^scripts\//i.test(p) || /^sprites\//i.test(p),
    );
    if (!hasScriptsOrSprites) return [];
    return [new ZipModSource(baseZipName, allFiles)];
  }

  return roots.map(({ prefix, id }) => {
    const subMap = new Map<string, Uint8Array>();
    for (const [k, bytes] of allFiles.entries()) {
      if (prefix === '' || k.startsWith(prefix)) {
        const rel = prefix === '' ? k : k.slice(prefix.length);
        subMap.set(rel, bytes);
      }
    }
    const modId = id === 'imported_mod' ? baseZipName : id;
    return new ZipModSource(modId, subMap);
  });
}
