import { simulate, type PreviewOptions } from './simulation';
import type { MoveData, RoAMod } from './types';

export interface HoldProbeResult {
  /** Dynamic preset hold frame values (always starts with 0 for Tap). */
  presets: number[];
  /** Dynamic upper bound for the hold slider. */
  maxHold: number;
}

const SCAN_CAP = 240;
const STABLE_STOP_FRAMES = 30;
const MAX_PRESET_BUTTONS = 8;

/**
 * Extract a structural outcome fingerprint for a simulated move so we can
 * detect genuine state/tier/cycle transitions without counting every +1f
 * charge-window extension as a distinct state.
 */
function structuralFingerprint(res: MoveData): string {
  const s = res.scene;
  if (!s) return 'none';

  const shots = (s.shots ?? [])
    .map(shot => {
      const hb = shot.points.at(-1)?.hitbox ?? shot.hitbox;
      const spr = hb.projectile?.spriteName ?? '';
      const spd = hb.projectile
        ? `${Math.round(hb.projectile.hspeed * 10)},${Math.round(hb.projectile.vspeed * 10)}`
        : '';
      return `${hb.index}:${spr}:${hb.damage}:${hb.bkb}:${spd}:${shot.points.length > 0 ? 1 : 0}`;
    })
    .join('|');

  const meleeSet = new Set<string>();
  for (const list of [s.ownerMelee, s.melee]) {
    if (!list) continue;
    for (const row of list) {
      if (!row) continue;
      for (const b of row) {
        meleeSet.add(`${b.index}:${b.damage}:${b.bkb}:${b.angle}:${b.w}x${b.h}`);
      }
    }
  }
  const melee = [...meleeSet].sort().join('|');

  const partners = (s.partnerAttacks ?? []).map(p => `${p.player}:${p.move}`).join('|');

  return `S[${shots}]M[${melee}]P[${partners}]`;
}

/**
 * Dynamically probe a `canHold` move to discover every hold-frame threshold
 * where the move's outcome changes (e.g. loop-selection options or charge tiers)
 * and compute a tailored slider maximum.
 */
export function probeHoldOptions(
  mod: RoAMod,
  move: MoveData,
  baseOpts: PreviewOptions = {},
): HoldProbeResult {
  const probeOpts: PreviewOptions = {
    air: baseOpts.air,
    movement: baseOpts.movement,
    whiff: baseOpts.whiff,
    floor: baseOpts.floor,
    floorLeft: baseOpts.floorLeft,
    floorRight: baseOpts.floorRight,
    dummy: baseOpts.dummy,
    wall: baseOpts.wall,
    followUp: 'off',
  };

  const cache = new Map<number, { fp: string; action: number }>();
  const sample = (h: number) => {
    const cached = cache.get(h);
    if (cached) return cached;
    const res = simulate(mod, move, { ...probeOpts, hold: h });
    const entry = {
      fp: structuralFingerprint(res),
      action: res.scene?.action ?? 0,
    };
    cache.set(h, entry);
    return entry;
  };

  const loopWin = move.windows.find(w => w.windowType === 9);
  const step = loopWin ? Math.max(4, Math.min(8, Math.floor(loopWin.length / 3))) : 5;

  const base = sample(0);
  let prevH = 0;
  let prev = base;
  let lastFpChangeH = 0;
  let lastActionChangeH = 0;
  let stableFrames = 0;
  let fpStableFrames = 0;

  const seenFps = new Set<string>();
  const transitions: number[] = [];

  for (let h = step; h <= SCAN_CAP; h += step) {
    const cur = sample(h);
    const fpChanged = cur.fp !== prev.fp;
    const actionChanged = cur.action !== prev.action;

    if (fpChanged) {
      lastFpChangeH = h;
      fpStableFrames = 0;
    } else {
      fpStableFrames += step;
    }

    if (fpChanged || actionChanged) {
      lastActionChangeH = h;
      stableFrames = 0;
    } else {
      stableFrames += step;
    }

    if (fpChanged) {
      // Binary search between (prevH, h] to locate the exact transition frame.
      let lo = prevH + 1;
      let hi = h;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sample(mid).fp === prev.fp) lo = mid + 1;
        else hi = mid;
      }
      const edge = lo;
      const edgeSample = sample(edge);
      if (!seenFps.has(edgeSample.fp)) {
        seenFps.add(edgeSample.fp);
        transitions.push(edge);
      }
    }

    prevH = h;
    prev = cur;

    if (stableFrames >= STABLE_STOP_FRAMES && h >= 60) break;
    if (transitions.length > 0 && fpStableFrames >= 60 && h >= lastFpChangeH + 60) break;
  }

  // Compute a clean slider upper bound tailored to this move.
  const effectiveEnd = transitions.length > 0 ? lastFpChangeH : lastActionChangeH;
  const rawMax = Math.max(60, effectiveEnd + 20);
  const maxHold = Math.min(SCAN_CAP, Math.ceil(rawMax / 10) * 10);

  let presets: number[];
  if (transitions.length > 0 && transitions.length <= MAX_PRESET_BUTTONS) {
    presets = [0, ...transitions];
  } else if (transitions.length > MAX_PRESET_BUTTONS) {
    // Continuous scaling (e.g. +damage per frame): collapse to evenly spaced stops.
    const cap = Math.max(transitions[transitions.length - 1], effectiveEnd);
    const stops = [0];
    const divisions = 4;
    for (let i = 1; i <= divisions; i++) {
      const val = Math.round((cap * i) / divisions);
      if (val > stops[stops.length - 1]) stops.push(val);
    }
    presets = stops;
  } else {
    // Duration-only hold: keep standard presets within the move's effective range.
    const defaults = [0, 15, 30, 60, 120].filter(n => n <= maxHold);
    presets = defaults.length >= 2 ? defaults : [0, maxHold];
  }

  return { presets, maxHold };
}
