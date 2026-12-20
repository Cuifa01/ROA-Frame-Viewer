import { parseGml } from './gml/parser';
import { GmlVM, toNum } from './gml/evaluator';
import type { ColorData, ColorSlotRange, PaletteProfile, RGB } from './types';

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Extracts optional human-friendly palette names from comments right above
 * `set_color_profile_slot(<paletteIdx>, ...)` lines in colors.gml.
 */
function extractPaletteCommentNames(source: string): Record<number, string> {
  const names: Record<number, string> = {};
  const lines = source.split(/\r?\n/);
  let pendingComment: string | null = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('//')) {
      const text = trimmed.replace(/^\/\/+\s*/, '').trim();
      if (
        text &&
        !/^(colors\.gml|https?:|the easiest|color range|default color)/i.test(text) &&
        text.length <= 48
      ) {
        pendingComment = text;
      }
      continue;
    }

    const m = trimmed.match(/^set_color_profile_slot\s*\(\s*(\d+)\s*,\s*(\d+)\s*,/);
    if (m) {
      const altIdx = parseInt(m[1], 10);
      const shadeIdx = parseInt(m[2], 10);
      // Alt 0 is always Default (comments above Alt 0 slots usually name body parts like "// Sword")
      if (altIdx > 0 && shadeIdx === 0 && pendingComment && !names[altIdx]) {
        names[altIdx] = pendingComment;
      }
      pendingComment = null;
    } else if (!trimmed.startsWith('set_color_profile_slot_range') && !trimmed.startsWith('set_num_palettes')) {
      pendingComment = null;
    }
  }
  return names;
}

export function parseRawColorSlots(colorsGml: string | null): Map<number, Record<number, RGB>> | null {
  if (!colorsGml || !colorsGml.trim()) return null;
  const vm = new GmlVM();
  const paletteSlots = new Map<number, Record<number, RGB>>();

  vm.setBuiltin('set_num_palettes', () => 0);
  vm.setBuiltin('set_color_profile_slot_range', () => 0);
  vm.setBuiltin('set_color_profile_slot', (args) => {
    if (args.length < 5) return 0;
    const colorSlot = Math.trunc(toNum(args[0], -1));
    const shadeSlot = Math.trunc(toNum(args[1], -1));
    if (colorSlot < 0 || shadeSlot < 0 || colorSlot > 64 || shadeSlot > 32) return 0;
    const rgb: RGB = {
      r: clampByte(toNum(args[2], 0)),
      g: clampByte(toNum(args[3], 0)),
      b: clampByte(toNum(args[4], 0)),
    };
    let map = paletteSlots.get(colorSlot);
    if (!map) {
      map = {};
      paletteSlots.set(colorSlot, map);
    }
    map[shadeSlot] = rgb;
    return 0;
  });

  const getSlotComponent = (altIdx: number, shadeIdx: number, comp: 'r' | 'g' | 'b') => {
    const p = paletteSlots.get(altIdx) ?? paletteSlots.get(0);
    const rgb = p?.[shadeIdx] ?? paletteSlots.get(0)?.[shadeIdx];
    return rgb ? rgb[comp] : 0;
  };
  vm.setBuiltin('get_color_profile_slot_r', (a) => getSlotComponent(Math.trunc(toNum(a[0])), Math.trunc(toNum(a[1])), 'r'));
  vm.setBuiltin('get_color_profile_slot_g', (a) => getSlotComponent(Math.trunc(toNum(a[0])), Math.trunc(toNum(a[1])), 'g'));
  vm.setBuiltin('get_color_profile_slot_b', (a) => getSlotComponent(Math.trunc(toNum(a[0])), Math.trunc(toNum(a[1])), 'b'));

  const prog = parseGml(colorsGml);
  vm.run(prog, { maxSteps: 60_000 });
  return paletteSlots.size > 0 ? paletteSlots : null;
}

export function parseColorsAndShader(
  colorsGml: string | null,
  initShaderGml: string | null,
  sharedVars?: Map<string, unknown>,
  initGml?: string | null,
): ColorData | null {
  if (!colorsGml || !colorsGml.trim()) return null;

  const vm = new GmlVM();
  if (sharedVars) {
    for (const [k, v] of sharedVars.entries()) {
      vm.setVar(k, v as never);
    }
  }

  let declaredNumPalettes = 0;
  const paletteSlots = new Map<number, Record<number, RGB>>();
  const ranges: Record<number, ColorSlotRange> = {};

  vm.setBuiltin('set_num_palettes', (args) => {
    declaredNumPalettes = Math.max(declaredNumPalettes, Math.trunc(toNum(args[0], 0)));
    return 0;
  });

  vm.setBuiltin('set_color_profile_slot', (args) => {
    if (args.length < 5) return 0;
    const colorSlot = Math.trunc(toNum(args[0], -1));
    const shadeSlot = Math.trunc(toNum(args[1], -1));
    if (colorSlot < 0 || shadeSlot < 0 || colorSlot > 64 || shadeSlot > 32) return 0;
    const rgb: RGB = {
      r: clampByte(toNum(args[2], 0)),
      g: clampByte(toNum(args[3], 0)),
      b: clampByte(toNum(args[4], 0)),
    };
    let map = paletteSlots.get(colorSlot);
    if (!map) {
      map = {};
      paletteSlots.set(colorSlot, map);
    }
    map[shadeSlot] = rgb;
    return 0;
  });

  vm.setBuiltin('set_color_profile_slot_range', (args) => {
    if (args.length < 4) return 0;
    const shadeSlot = Math.trunc(toNum(args[0], -1));
    if (shadeSlot < 0 || shadeSlot > 32) return 0;
    ranges[shadeSlot] = {
      slot: shadeSlot,
      h: Math.max(0, toNum(args[1], 0)),
      s: Math.max(0, toNum(args[2], 0)),
      v: Math.max(0, toNum(args[3], 0)),
    };
    return 0;
  });

  const getSlotComponent = (altIdx: number, shadeIdx: number, comp: 'r' | 'g' | 'b') => {
    const p = paletteSlots.get(altIdx) ?? paletteSlots.get(0);
    const rgb = p?.[shadeIdx] ?? paletteSlots.get(0)?.[shadeIdx];
    return rgb ? rgb[comp] : 0;
  };
  vm.setBuiltin('get_color_profile_slot_r', (a) => getSlotComponent(Math.trunc(toNum(a[0])), Math.trunc(toNum(a[1])), 'r'));
  vm.setBuiltin('get_color_profile_slot_g', (a) => getSlotComponent(Math.trunc(toNum(a[0])), Math.trunc(toNum(a[1])), 'g'));
  vm.setBuiltin('get_color_profile_slot_b', (a) => getSlotComponent(Math.trunc(toNum(a[0])), Math.trunc(toNum(a[1])), 'b'));

  const prog = parseGml(colorsGml);
  vm.run(prog, { maxSteps: 60_000 });

  const baseSlots = paletteSlots.get(0);
  if (!baseSlots || Object.keys(baseSlots).length === 0) {
    return null;
  }

  // Determine how many palettes exist
  let maxIdx = 0;
  for (const idx of paletteSlots.keys()) {
    if (idx > maxIdx) maxIdx = idx;
  }
  const numPalettes = Math.max(declaredNumPalettes, maxIdx + 1, 1);
  const commentNames = extractPaletteCommentNames(colorsGml);

  // Prepare init_shader.gml AST once if present
  const shaderProg = initShaderGml && initShaderGml.trim() ? parseGml(initShaderGml) : null;
  // If init.gml reads palette colors (e.g. get_color_profile_slot_r/g/b or get_player_color),
  // re-run it per palette index so color-dependent init variables (like Mokou's fire_col)
  // evaluate with that exact palette's RGB slots before init_shader.gml runs.
  const initForShaderProg =
    shaderProg && initGml && /(?:get_color_profile_slot_|get_player_color)/i.test(initGml)
      ? parseGml(initGml)
      : null;
  let hasInitShaderOverrides = false;

  const palettes: PaletteProfile[] = [];
  for (let i = 0; i < numPalettes; i++) {
    const rawSlots = paletteSlots.get(i) ?? {};
    // Fill missing shade slots from palette 0 default
    const mergedSlots: Record<number, RGB> = {};
    for (const [sk, baseRgb] of Object.entries(baseSlots)) {
      const sn = Number(sk);
      mergedSlots[sn] = rawSlots[sn] ? { ...rawSlots[sn] } : { ...baseRgb };
    }

    const effectiveSlots: Record<number, RGB> = {};
    for (const [sk, rgb] of Object.entries(mergedSlots)) {
      effectiveSlots[Number(sk)] = { ...rgb };
    }
    const shading: Record<number, number> = {};

    if (shaderProg) {
      const svm = new GmlVM();
      if (sharedVars) {
        for (const [k, v] of sharedVars.entries()) {
          svm.setVar(k, v as never);
        }
      }
      svm.setVar('player', 1);
      svm.setBuiltin('get_player_color', () => i);
      svm.setBuiltin('get_color_profile_slot_r', (a) =>
        getSlotComponent(Math.trunc(toNum(a[0])), Math.trunc(toNum(a[1])), 'r'),
      );
      svm.setBuiltin('get_color_profile_slot_g', (a) =>
        getSlotComponent(Math.trunc(toNum(a[0])), Math.trunc(toNum(a[1])), 'g'),
      );
      svm.setBuiltin('get_color_profile_slot_b', (a) =>
        getSlotComponent(Math.trunc(toNum(a[0])), Math.trunc(toNum(a[1])), 'b'),
      );
      if (initForShaderProg) {
        svm.run(initForShaderProg, { maxSteps: 60_000 });
      }
      svm.setBuiltin('set_character_color_slot', (a) => {
        if (a.length < 4) return 0;
        const slot = Math.trunc(toNum(a[0], -1));
        if (slot < 0 || slot > 32) return 0;
        effectiveSlots[slot] = {
          r: clampByte(toNum(a[1], 0)),
          g: clampByte(toNum(a[2], 0)),
          b: clampByte(toNum(a[3], 0)),
        };
        hasInitShaderOverrides = true;
        return 0;
      });
      svm.setBuiltin('set_character_color_shading', (a) => {
        if (a.length < 2) return 0;
        const slot = Math.trunc(toNum(a[0], -1));
        if (slot < 0 || slot > 32) return 0;
        shading[slot] = Math.max(0, Math.min(2, toNum(a[1], 1)));
        hasInitShaderOverrides = true;
        return 0;
      });
      svm.run(shaderProg, { maxSteps: 20_000 });
    }

    const defaultLabel = i === 0 ? 'Default' : `Alt ${i}`;
    palettes.push({
      index: i,
      name: commentNames[i] || defaultLabel,
      slots: mergedSlots,
      effectiveSlots,
      shading,
    });
  }

  return {
    numPalettes,
    baseSlots,
    ranges,
    palettes,
    hasInitShaderOverrides,
  };
}

/** Converts RGB [0..255] to RoA HSV: H in [0..360), S in [0..100], V in [0..100]. */
export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rf = r / 255;
  const gf = g / 255;
  const bf = b / 255;
  const max = Math.max(rf, gf, bf);
  const min = Math.min(rf, gf, bf);
  const d = max - min;

  let h = 0;
  if (d > 1e-6) {
    if (max === rf) {
      h = 60 * (((gf - bf) / d) % 6);
    } else if (max === gf) {
      h = 60 * ((bf - rf) / d + 2);
    } else {
      h = 60 * ((rf - gf) / d + 4);
    }
    if (h < 0) h += 360;
  }
  const s = max > 1e-6 ? (d / max) * 100 : 0;
  const v = max * 100;
  return [h, s, v];
}

/** Converts RoA HSV (H [0..360), S [0..100], V [0..100]) back to RGB [0..255]. */
export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360;
  const sf = Math.max(0, Math.min(100, s)) / 100;
  const vf = Math.max(0, Math.min(100, v)) / 100;

  const c = vf * sf;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = vf - c;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hn < 60) {
    rp = c;
    gp = x;
  } else if (hn < 120) {
    rp = x;
    gp = c;
  } else if (hn < 180) {
    gp = c;
    bp = x;
  } else if (hn < 240) {
    gp = x;
    bp = c;
  } else if (hn < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }

  return [
    clampByte((rp + m) * 255),
    clampByte((gp + m) * 255),
    clampByte((bp + m) * 255),
  ];
}

export interface CompiledSlotSwap {
  slot: number;
  baseH: number;
  baseS: number;
  baseV: number;
  rangeH: number;
  rangeS: number;
  rangeV: number;
  targetH: number;
  targetS: number;
  targetV: number;
  shading: number;
  isIdentity: boolean;
}

/** Precompiles HSV bounds and targets for fast pixel-buffer color swapping. */
export function compilePaletteSwaps(colorData: ColorData, paletteIndex: number): CompiledSlotSwap[] {
  const profile = colorData.palettes[paletteIndex] ?? colorData.palettes[0];
  if (!profile) return [];

  const swaps: CompiledSlotSwap[] = [];
  const slotIds = Object.keys(colorData.baseSlots)
    .map(Number)
    .sort((a, b) => a - b);

  for (const slot of slotIds) {
    const baseRgb = colorData.baseSlots[slot];
    const targetRgb = profile.effectiveSlots[slot] ?? profile.slots[slot] ?? baseRgb;
    if (!baseRgb || !targetRgb) continue;

    const range = colorData.ranges[slot] ?? { slot, h: 1, s: 1, v: 1 };
    const [baseH, baseS, baseV] = rgbToHsv(baseRgb.r, baseRgb.g, baseRgb.b);
    const [targetH, targetS, targetV] = rgbToHsv(targetRgb.r, targetRgb.g, targetRgb.b);
    const shading = profile.shading[slot] ?? 1;
    const isIdentity =
      baseRgb.r === targetRgb.r &&
      baseRgb.g === targetRgb.g &&
      baseRgb.b === targetRgb.b &&
      Math.abs(shading - 1) < 1e-4;

    swaps.push({
      slot,
      baseH,
      baseS,
      baseV,
      rangeH: range.h,
      rangeS: range.s,
      rangeV: range.v,
      targetH,
      targetS,
      targetV,
      shading,
      isIdentity,
    });
  }
  return swaps;
}

/**
 * Applies RoA HSV-range color replacement in-place to an RGBA Uint8ClampedArray/Uint8Array.
 * Uses a fast exact-RGB cache so sprites with limited pixel-art palettes recolor in <1ms!
 */
export function applyPaletteToRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  swaps: CompiledSlotSwap[],
): boolean {
  if (swaps.length === 0 || swaps.every((s) => s.isIdentity)) {
    return false;
  }

  const rgbCache = new Map<number, number>();
  let changed = false;

  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a === 0) continue;

    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const packed = (r << 16) | (g << 8) | b;

    const cached = rgbCache.get(packed);
    if (cached !== undefined) {
      if (cached !== packed) {
        rgba[i] = (cached >> 16) & 0xff;
        rgba[i + 1] = (cached >> 8) & 0xff;
        rgba[i + 2] = cached & 0xff;
        changed = true;
      }
      continue;
    }

    const [ph, ps, pv] = rgbToHsv(r, g, b);
    let outPacked = packed;

    for (let si = 0; si < swaps.length; si++) {
      const sw = swaps[si];
      // Circular hue distance in degrees [0..180]
      let dhAbs = Math.abs(ph - sw.baseH);
      if (dhAbs > 180) dhAbs = 360 - dhAbs;
      // Note: if base color or pixel is pure grayscale (S ~= 0), hue is arbitrary
      const hueMatch =
        sw.rangeH >= 180 ||
        dhAbs <= sw.rangeH + 0.5 ||
        (sw.baseS < 0.5 && ps < 0.5);

      const dsAbs = Math.abs(ps - sw.baseS);
      const dvAbs = Math.abs(pv - sw.baseV);

      if (hueMatch && dsAbs <= sw.rangeS + 0.5 && dvAbs <= sw.rangeV + 0.5) {
        if (!sw.isIdentity) {
          // Shortest signed hue delta from base to pixel
          let dH = ph - sw.baseH;
          if (dH > 180) dH -= 360;
          if (dH < -180) dH += 360;
          if (sw.baseS < 0.5 || ps < 0.5) dH = 0;

          const outH = sw.targetH + dH * sw.shading;
          const outS = sw.targetS + (ps - sw.baseS) * sw.shading;
          const outV = sw.targetV + (pv - sw.baseV) * sw.shading;
          const [nr, ng, nb] = hsvToRgb(outH, outS, outV);
          outPacked = (nr << 16) | (ng << 8) | nb;
        }
        break;
      }
    }

    rgbCache.set(packed, outPacked);
    if (outPacked !== packed) {
      rgba[i] = (outPacked >> 16) & 0xff;
      rgba[i + 1] = (outPacked >> 8) & 0xff;
      rgba[i + 2] = outPacked & 0xff;
      changed = true;
    }
  }

  return changed;
}
