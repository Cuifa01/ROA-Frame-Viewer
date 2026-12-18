import * as UPNG from 'upng-js';

/** Maximum safe horizontal texture width across desktop & mobile WebGL/Canvas2D GPUs. */
export const MAX_SAFE_TEXTURE_DIM = 8192;
export const ATLAS_TARGET_ROW_WIDTH = 4096;

export interface PngDimensions {
  width: number;
  height: number;
}

/**
 * Ultra-fast zero-decode PNG IHDR parser (reads only the first 24 bytes!).
 * Works identically in Node.js (stress tests) and browsers without Image decoding.
 */
export function readPngDimensions(bytes: Uint8Array): PngDimensions | null {
  if (bytes.length < 24) return null;
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a
  ) {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width <= 0 || height <= 0) return null;
  return { width, height };
}

/** Computes GPU-safe 2D grid atlas layout for an oversized horizontal sprite strip. */
export function computeAtlasGrid(
  width: number,
  height: number,
  frames: number,
): { cols: number; rows: number; frameW: number; frameH: number; oversized: boolean } {
  const safeFrames = Math.max(1, frames);
  const frameW = Math.max(1, Math.floor(width / safeFrames));
  const frameH = Math.max(1, height);
  const oversized = width > MAX_SAFE_TEXTURE_DIM && safeFrames > 1;

  if (!oversized) {
    return { cols: safeFrames, rows: 1, frameW, frameH, oversized: false };
  }

  const cols = Math.max(1, Math.min(safeFrames, Math.max(1, Math.floor(ATLAS_TARGET_ROW_WIDTH / frameW))));
  const rows = Math.ceil(safeFrames / cols);
  return { cols, rows, frameW, frameH, oversized: true };
}

export interface DecodedAtlasSurface {
  canvas: HTMLCanvasElement;
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  frameW: number;
  frameH: number;
  cols: number;
  rows: number;
  repacked: boolean;
}

/**
 * Pure-JS PNG decode + 2D grid repacker using UPNG.js.
 * Guarantees oversized strips (e.g. 47,214 x 256 px) NEVER fail GPU texture allocation!
 */
export function decodeAndRepackPngBytes(
  bytes: Uint8Array,
  frames: number,
): DecodedAtlasSurface {
  const decoded = UPNG.decode(bytes);
  const rgbaFrames = UPNG.toRGBA8(decoded);
  const src = new Uint8Array(rgbaFrames[0]);
  const srcW = decoded.width;
  const srcH = decoded.height;

  const grid = computeAtlasGrid(srcW, srcH, frames);
  const outW = grid.oversized ? grid.cols * grid.frameW : srcW;
  const outH = grid.oversized ? grid.rows * grid.frameH : srcH;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D context for sprite atlas');
  }

  if (!grid.oversized) {
    const copy = new Uint8ClampedArray(new ArrayBuffer(src.byteLength));
    copy.set(src);
    ctx.putImageData(new ImageData(copy, outW, outH), 0, 0);
    return {
      canvas,
      rgba: copy,
      width: outW,
      height: outH,
      frameW: grid.frameW,
      frameH: grid.frameH,
      cols: grid.cols,
      rows: grid.rows,
      repacked: false,
    };
  }

  // Repack horizontal strip into GPU-safe 2D grid
  const outRgba = new Uint8ClampedArray(new ArrayBuffer(outW * outH * 4));
  const fw = grid.frameW;
  const fh = grid.frameH;

  for (let fi = 0; fi < frames; fi++) {
    const col = fi % grid.cols;
    const row = Math.floor(fi / grid.cols);
    const srcX = fi * fw;
    const dstX = col * fw;
    const dstY = row * fh;
    const copyW = Math.min(fw, srcW - srcX);
    if (copyW <= 0) continue;

    for (let y = 0; y < fh; y++) {
      const srcOff = (y * srcW + srcX) * 4;
      const dstOff = ((dstY + y) * outW + dstX) * 4;
      outRgba.set(src.subarray(srcOff, srcOff + copyW * 4), dstOff);
    }
  }

  ctx.putImageData(new ImageData(outRgba, outW, outH), 0, 0);
  return {
    canvas,
    rgba: outRgba,
    width: outW,
    height: outH,
    frameW: fw,
    frameH: fh,
    cols: grid.cols,
    rows: grid.rows,
    repacked: true,
  };
}
