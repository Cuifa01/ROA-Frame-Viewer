import type { ModFileSource } from '../engine/modParser';

interface DemoManifest {
  mods: Array<{
    id: string;
    files: string[];
  }>;
}

interface EmbeddedDemoPayload {
  mods: Array<{
    id: string;
    /** Map of relative path -> base64-encoded file bytes */
    files: Record<string, string>;
  }>;
}

declare global {
  interface Window {
    __ROA_EMBEDDED_DEMO__?: EmbeddedDemoPayload;
  }
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

class EmbeddedDemoModSource implements ModFileSource {
  public readonly id: string;
  public readonly sourceKind = 'demo' as const;
  public readonly canReload = false;
  private rawFiles: Record<string, string>;
  private bytesCache = new Map<string, Uint8Array>();
  private urlCache = new Map<string, string>();
  private decoder = new TextDecoder('utf-8');

  constructor(id: string, files: Record<string, string>) {
    this.id = id;
    this.rawFiles = files;
  }

  public listPaths(): string[] {
    return Object.keys(this.rawFiles);
  }

  public async readBytes(relPath: string): Promise<Uint8Array | null> {
    const cached = this.bytesCache.get(relPath);
    if (cached) return cached;
    const b64 = this.rawFiles[relPath];
    if (b64 === undefined) return null;
    const bytes = base64ToBytes(b64);
    this.bytesCache.set(relPath, bytes);
    return bytes;
  }

  public async readText(relPath: string): Promise<string | null> {
    const bytes = await this.readBytes(relPath);
    if (!bytes) return null;
    return this.decoder.decode(bytes);
  }

  public async getAssetUrl(relPath: string): Promise<string | null> {
    const existing = this.urlCache.get(relPath);
    if (existing) return existing;
    const bytes = await this.readBytes(relPath);
    if (!bytes) return null;
    const mime = relPath.toLowerCase().endsWith('.png') ? 'image/png' : 'application/octet-stream';
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const url = URL.createObjectURL(new Blob([copy], { type: mime }));
    this.urlCache.set(relPath, url);
    return url;
  }
}

class DemoHttpModSource implements ModFileSource {
  public readonly id: string;
  public readonly sourceKind = 'demo' as const;
  public readonly canReload = false;
  private baseUrl: string;
  private paths: string[];
  private bytesCache = new Map<string, Uint8Array>();

  constructor(id: string, baseUrl: string, files: string[]) {
    this.id = id;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.paths = files;
  }

  public listPaths(): string[] {
    return this.paths;
  }

  private urlFor(relPath: string): string {
    const encoded = relPath
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    return `${this.baseUrl}/${encoded}`;
  }

  public async readText(relPath: string): Promise<string | null> {
    const res = await fetch(this.urlFor(relPath));
    if (!res.ok) return null;
    return res.text();
  }

  public async readBytes(relPath: string): Promise<Uint8Array | null> {
    const cached = this.bytesCache.get(relPath);
    if (cached) return cached;
    const res = await fetch(this.urlFor(relPath));
    if (!res.ok) return null;
    const arr = new Uint8Array(await res.arrayBuffer());
    this.bytesCache.set(relPath, arr);
    return arr;
  }

  public async getAssetUrl(relPath: string): Promise<string | null> {
    return this.urlFor(relPath);
  }
}

export async function loadBundledDemoSources(): Promise<ModFileSource[]> {
  // Single-file offline HTML mode: use embedded open-source demo payload (works over file://!)
  if (typeof window !== 'undefined' && window.__ROA_EMBEDDED_DEMO__) {
    return window.__ROA_EMBEDDED_DEMO__.mods.map(
      (m) => new EmbeddedDemoModSource(m.id, m.files),
    );
  }

  // Standard web server / dev mode: fetch from ./demo/manifest.json
  try {
    const res = await fetch('./demo/manifest.json');
    if (!res.ok) return [];
    const manifest = (await res.json()) as DemoManifest;
    return manifest.mods.map(
      (m) => new DemoHttpModSource(m.id, `./demo/${encodeURIComponent(m.id)}`, m.files),
    );
  } catch {
    return [];
  }
}
