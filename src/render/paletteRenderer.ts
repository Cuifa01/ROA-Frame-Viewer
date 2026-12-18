import {
  applyPaletteToRgba,
  compilePaletteSwaps,
  type CompiledSlotSwap,
} from '../engine/colorsParser';
import { decodeAndRepackPngBytes } from '../engine/pngSlicer';
import type { ColorData, SpriteAsset } from '../engine/types';

export interface SpriteSurface {
  canvas: HTMLCanvasElement;
  frameW: number;
  frameH: number;
  cols: number;
  rows: number;
  repacked: boolean;
}

interface BaseSpriteEntry {
  surface: SpriteSurface;
  baseRgba: Uint8ClampedArray;
}

/**
 * Manages asynchronous decoding, GPU-safe 2D atlas repacking (for >8192px strips via UPNG),
 * and HSV palette recoloring with LRU caching.
 */
export class SpriteSurfaceCache {
  private baseEntries = new Map<string, BaseSpriteEntry>();
  private loadingPromises = new Map<string, Promise<BaseSpriteEntry | null>>();
  private recoloredCache = new Map<string, SpriteSurface>();
  private swapCache = new Map<string, CompiledSlotSwap[]>();
  private maxRecoloredEntries = 140;

  public clear(): void {
    this.baseEntries.clear();
    this.loadingPromises.clear();
    this.recoloredCache.clear();
    this.swapCache.clear();
  }

  private getSwaps(colorData: ColorData | null, paletteIndex: number): CompiledSlotSwap[] {
    if (!colorData) return [];
    const key = `${colorData.numPalettes}:${paletteIndex}:${colorData.hasInitShaderOverrides ? 1 : 0}`;
    const existing = this.swapCache.get(key);
    if (existing) return existing;
    const compiled = compilePaletteSwaps(colorData, paletteIndex);
    this.swapCache.set(key, compiled);
    return compiled;
  }

  private async decodeBase(sprite: SpriteAsset): Promise<BaseSpriteEntry | null> {
    try {
      // Oversized horizontal strips (>8192px) MUST decode in JS via UPNG and repack to 2D grid!
      if (sprite.oversized) {
        if (!sprite.getBytes) return null;
        const bytes = await sprite.getBytes();
        const decoded = decodeAndRepackPngBytes(bytes, sprite.frames);
        return {
          surface: {
            canvas: decoded.canvas,
            frameW: decoded.frameW,
            frameH: decoded.frameH,
            cols: decoded.cols,
            rows: decoded.rows,
            repacked: decoded.repacked,
          },
          baseRgba: decoded.rgba,
        };
      }

      // Fast native browser image decode for normal-sized sprites
      let url = sprite.url ?? (sprite.getUrl ? (await sprite.getUrl()) ?? undefined : undefined);
      let revokeAfter = false;
      if (!url && sprite.getBytes) {
        const bytes = await sprite.getBytes();
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        url = URL.createObjectURL(new Blob([copy], { type: 'image/png' }));
        revokeAfter = true;
      }
      if (!url) return null;

      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const im = new Image();
          im.crossOrigin = 'anonymous';
          im.onload = () => resolve(im);
          im.onerror = (e) => reject(e);
          im.src = url!;
        });

        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || sprite.width;
        canvas.height = img.naturalHeight || sprite.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return null;
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);

        return {
          surface: {
            canvas,
            frameW: sprite.frameW,
            frameH: sprite.frameH,
            cols: sprite.cols,
            rows: sprite.rows,
            repacked: false,
          },
          baseRgba: new Uint8ClampedArray(imgData.data),
        };
      } catch {
        // Fallback to UPNG if native Image decode fails (e.g. strict GPU size cap < 8192px)
        if (!sprite.getBytes) return null;
        const bytes = await sprite.getBytes();
        const decoded = decodeAndRepackPngBytes(bytes, sprite.frames);
        return {
          surface: {
            canvas: decoded.canvas,
            frameW: decoded.frameW,
            frameH: decoded.frameH,
            cols: decoded.cols,
            rows: decoded.rows,
            repacked: decoded.repacked,
          },
          baseRgba: decoded.rgba,
        };
      } finally {
        if (revokeAfter && url) URL.revokeObjectURL(url);
      }
    } catch {
      return null;
    }
  }

  public async ensureBase(sprite: SpriteAsset): Promise<BaseSpriteEntry | null> {
    const cacheKey = `${sprite.relPath}::${sprite.width}x${sprite.height}`;
    const hit = this.baseEntries.get(cacheKey);
    if (hit) return hit;

    let pending = this.loadingPromises.get(cacheKey);
    if (!pending) {
      pending = this.decodeBase(sprite).then((entry) => {
        this.loadingPromises.delete(cacheKey);
        if (entry) this.baseEntries.set(cacheKey, entry);
        return entry;
      });
      this.loadingPromises.set(cacheKey, pending);
    }
    return pending;
  }

  private buildRecolored(
    cacheKey: string,
    base: BaseSpriteEntry,
    swaps: CompiledSlotSwap[],
  ): SpriteSurface {
    const existing = this.recoloredCache.get(cacheKey);
    if (existing) return existing;

    if (swaps.length === 0 || swaps.every((s) => s.isIdentity)) {
      return base.surface;
    }

    const rgbaCopy = new Uint8ClampedArray(new ArrayBuffer(base.baseRgba.byteLength));
    rgbaCopy.set(base.baseRgba);
    const changed = applyPaletteToRgba(rgbaCopy, swaps);
    if (!changed) {
      this.recoloredCache.set(cacheKey, base.surface);
      return base.surface;
    }

    const canvas = document.createElement('canvas');
    canvas.width = base.surface.canvas.width;
    canvas.height = base.surface.canvas.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.putImageData(new ImageData(rgbaCopy, canvas.width, canvas.height), 0, 0);
    }

    const result: SpriteSurface = {
      ...base.surface,
      canvas,
    };

    // Simple FIFO eviction to keep memory bounded
    if (this.recoloredCache.size >= this.maxRecoloredEntries) {
      const oldestKey = this.recoloredCache.keys().next().value;
      if (oldestKey) this.recoloredCache.delete(oldestKey);
    }
    this.recoloredCache.set(cacheKey, result);
    return result;
  }

  /**
   * Synchronous lookup for 60fps Canvas render loop.
   * If not yet decoded, triggers background decode and invokes `onReady()` once ready.
   */
  public getSurfaceSync(
    sprite: SpriteAsset | null,
    opts: {
      colorData: ColorData | null;
      paletteIndex: number;
      rawMask: boolean;
      applyPalette: boolean;
    },
    onReady?: () => void,
  ): SpriteSurface | null {
    if (!sprite) return null;
    const baseKey = `${sprite.relPath}::${sprite.width}x${sprite.height}`;
    const base = this.baseEntries.get(baseKey);
    if (!base) {
      void this.ensureBase(sprite).then((res) => {
        if (res && onReady) onReady();
      });
      return null;
    }

    if (!opts.applyPalette || opts.rawMask || !opts.colorData) {
      return base.surface;
    }

    const swaps = this.getSwaps(opts.colorData, opts.paletteIndex);
    const recolorKey = `${baseKey}::pal${opts.paletteIndex}`;
    return this.buildRecolored(recolorKey, base, swaps);
  }

  /** Async version used by GIF exporter to guarantee all frames are loaded before rendering. */
  public async getSurfaceAsync(
    sprite: SpriteAsset | null,
    opts: {
      colorData: ColorData | null;
      paletteIndex: number;
      rawMask: boolean;
      applyPalette: boolean;
    },
  ): Promise<SpriteSurface | null> {
    if (!sprite) return null;
    const base = await this.ensureBase(sprite);
    if (!base) return null;

    if (!opts.applyPalette || opts.rawMask || !opts.colorData) {
      return base.surface;
    }
    const swaps = this.getSwaps(opts.colorData, opts.paletteIndex);
    const baseKey = `${sprite.relPath}::${sprite.width}x${sprite.height}`;
    return this.buildRecolored(`${baseKey}::pal${opts.paletteIndex}`, base, swaps);
  }
}
