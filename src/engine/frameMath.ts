import type { ActiveSpan, AttackWindow, HitboxData, MoveData } from './types';

export interface SimPosition {
  dx: number;
  dy: number;
}

export interface ProjectileInstanceState {
  hitbox: HitboxData;
  age: number; // 0-indexed frame since projectile spawned
  x: number;
  y: number;
  vx: number;
  vy: number;
  animFrame: number;
  trail: Array<{ x: number; y: number }>;
}

/** Returns total playable frames for the current Hit/Whiff + Branch Windows mode. */
export function getEffectiveTotalFrames(
  move: MoveData | null,
  whiffMode = false,
  showBranchWindows = false,
): number {
  if (!move) return 0;
  if (showBranchWindows && move.branchWindowCount > 0) {
    return whiffMode ? move.totalFramesWhiffWithBranch : move.totalFramesWithBranch;
  }
  return whiffMode ? move.totalFramesWhiff : move.totalFrames;
}

/** Returns the active window at 0-indexed frame `f` for either Hit or Whiff timeline. */
export function getWindowAtFrame(
  move: MoveData | null,
  frame: number,
  whiffMode = false,
): AttackWindow | null {
  if (!move || move.windows.length === 0) return null;
  for (const w of move.windows) {
    const s = whiffMode ? w.whiffStartFrame : w.startFrame;
    const e = whiffMode ? w.whiffEndFrame : w.endFrame;
    if (frame >= s && frame <= e) return w;
  }
  return move.windows[move.windows.length - 1];
}

/** Returns the 0-indexed sprite animation frame for the current gameplay frame. */
export function getSpriteFrameIndex(
  move: MoveData | null,
  frame: number,
  whiffMode = false,
): number {
  const w = getWindowAtFrame(move, frame, whiffMode);
  if (!w) return 0;
  const start = whiffMode ? w.whiffStartFrame : w.startFrame;
  const len = whiffMode ? w.whiffLength : w.length;
  const local = Math.max(0, frame - start);
  const ratio = len > 0 ? local / len : 0;
  const idx = w.animStart + Math.min(Math.max(1, w.animFrames) - 1, Math.floor(ratio * Math.max(1, w.animFrames)));
  return Math.max(0, idx);
}

/** Returns melee hitboxes active at 0-indexed frame `frame`. */
export function getActiveMeleeHitboxes(
  move: MoveData | null,
  frame: number,
  whiffMode = false,
): HitboxData[] {
  if (!move) return [];
  return move.hitboxes.filter((h) => {
    if (h.dynamicOnly || h.type === 2) return false;
    const s = whiffMode ? h.whiffStartFrame : h.startFrame;
    const e = whiffMode ? h.whiffEndFrame : h.endFrame;
    return s !== null && e !== null && frame >= s && frame <= e;
  });
}

/** Returns ALL active hitboxes (melee + projectile spawn/active) at 0-indexed frame `frame`. */
export function getActiveHitboxes(
  move: MoveData | null,
  frame: number,
  whiffMode = false,
): HitboxData[] {
  if (!move) return [];
  return move.hitboxes.filter((h) => {
    if (h.dynamicOnly) return false;
    const s = whiffMode ? h.whiffStartFrame : h.startFrame;
    const e = whiffMode ? h.whiffEndFrame : h.endFrame;
    return s !== null && e !== null && frame >= s && frame <= e;
  });
}

/**
 * Simulates active projectile positions & trails at 0-indexed frame `frame`.
 * Projectile physics in RoA:
 *   Each frame: x += vx; y += vy; vy += gravity; vx moves toward 0 by airFriction.
 */
export function getActiveProjectiles(
  move: MoveData | null,
  frame: number,
  whiffMode = false,
): ProjectileInstanceState[] {
  if (!move) return [];
  const results: ProjectileInstanceState[] = [];

  for (const h of move.hitboxes) {
    if (h.dynamicOnly || h.type !== 2 || !h.projectile) continue;
    const s = whiffMode ? h.whiffStartFrame : h.startFrame;
    const e = whiffMode ? h.whiffEndFrame : h.endFrame;
    if (s === null || e === null) continue;
    if (frame < s || frame > e) continue;

    const age = frame - s;
    const p = h.projectile;
    let x = h.x;
    let y = h.y;
    let vx = p.hspeed;
    let vy = p.vspeed;
    const trail: Array<{ x: number; y: number }> = [{ x, y }];

    // Simulate up to `age` frames (also pre-simulate full trajectory faintly if desired)
    for (let t = 0; t < age; t++) {
      x += vx;
      y += vy;
      vy += p.gravity;
      if (p.airFriction > 0) {
        if (Math.abs(vx) <= p.airFriction) vx = 0;
        else vx -= Math.sign(vx) * p.airFriction;
      }
      trail.push({ x, y });
    }

    const animFrames = p.sprite ? Math.max(1, p.sprite.frames) : 1;
    const animFrame = Math.floor(age * (p.animSpeed || 0.2)) % animFrames;

    results.push({
      hitbox: h,
      age,
      x,
      y,
      vx,
      vy,
      animFrame,
      trail,
    });
  }

  return results;
}

/** Precomputes full projectile trajectory points for previewing flight path on canvas. */
export function computeProjectileFullPath(
  h: HitboxData,
  maxSteps = 90,
): Array<{ x: number; y: number }> {
  if (!h.projectile) return [];
  const p = h.projectile;
  const steps = Math.min(maxSteps, Math.max(1, h.lifetime));
  let x = h.x;
  let y = h.y;
  let vx = p.hspeed;
  let vy = p.vspeed;
  const pts: Array<{ x: number; y: number }> = [{ x, y }];

  for (let t = 1; t < steps; t++) {
    x += vx;
    y += vy;
    vy += p.gravity;
    if (p.airFriction > 0) {
      if (Math.abs(vx) <= p.airFriction) vx = 0;
      else vx -= Math.sign(vx) * p.airFriction;
    }
    pts.push({ x, y });
  }
  return pts;
}

/** Simulates character window displacement (hspeed / vspeed) up to frame `f`. */
export function getSimulatedOffset(
  move: MoveData | null,
  frame: number,
  enabled: boolean,
  whiffMode = false,
): SimPosition {
  if (!enabled || !move || move.windows.length === 0) return { dx: 0, dy: 0 };
  let dx = 0;
  let dy = 0;
  let vx = 0;
  let vy = 0;

  for (let t = 0; t <= frame; t++) {
    const w = getWindowAtFrame(move, t, whiffMode);
    if (!w) continue;
    const wStart = whiffMode ? w.whiffStartFrame : w.startFrame;

    // Horizontal speed types: 0 = default (set/preserve), 1 = set every frame, 2 = set on first frame
    if (w.hspeedType === 1) {
      vx = w.hspeed;
    } else if (w.hspeedType === 2) {
      if (t === wStart) vx = w.hspeed;
      else vx *= 0.92;
    } else {
      if (w.hspeed !== 0) vx = w.hspeed;
      else vx *= 0.85;
    }

    // Vertical speed types: 0 = default, 1 = set every frame, 2 = set on first frame
    if (w.vspeedType === 1) {
      vy = w.vspeed;
    } else if (w.vspeedType === 2) {
      if (t === wStart) vy = w.vspeed;
      else vy += w.customGravity ?? 0.5;
    } else {
      if (w.vspeed !== 0) vy = w.vspeed;
      else vy = 0;
    }

    dx += vx;
    dy += vy;
  }

  return { dx, dy };
}

/** Computes sorted, merged 1-indexed active frame spans using O(H log H) interval merging. */
export function computeActiveSpans(hitboxes: HitboxData[], totalFrames: number): {
  startup: number | null;
  activeSpans: ActiveSpan[];
  activeFrameCount: number;
  lastActiveFrame: number | null;
} {
  const rawIntervals: ActiveSpan[] = [];
  let firstFrame: number | null = null;
  let lastFrame: number | null = null;
  const maxFrameIdx = Math.max(0, totalFrames - 1);

  for (const h of hitboxes) {
    if (h.dynamicOnly || h.startFrame === null || h.endFrame === null) continue;
    // For projectiles, active span on the attacker timeline is the spawn frame
    const endCap =
      h.type === 2
        ? Math.min(h.startFrame, maxFrameIdx)
        : Math.min(h.endFrame, maxFrameIdx);

    if (firstFrame === null || h.startFrame < firstFrame) {
      firstFrame = h.startFrame;
    }
    if (lastFrame === null || endCap > lastFrame) {
      lastFrame = endCap;
    }
    if (endCap >= h.startFrame) {
      rawIntervals.push({ start: h.startFrame + 1, end: endCap + 1 });
    }
  }

  rawIntervals.sort((a, b) => a.start - b.start || a.end - b.end);
  const spans: ActiveSpan[] = [];
  for (const iv of rawIntervals) {
    const prev = spans[spans.length - 1];
    if (prev && iv.start <= prev.end + 1) {
      prev.end = Math.max(prev.end, iv.end);
    } else {
      spans.push({ start: iv.start, end: iv.end });
    }
  }

  const activeFrameCount = spans.reduce((acc, s) => acc + (s.end - s.start + 1), 0);

  return {
    startup: firstFrame !== null ? firstFrame + 1 : null,
    activeSpans: spans,
    activeFrameCount,
    lastActiveFrame: lastFrame !== null ? lastFrame + 1 : null,
  };
}

export function formatActiveSpans(spans: ActiveSpan[]): string {
  if (spans.length === 0) return '-';
  return spans.map((s) => (s.start === s.end ? `${s.start}` : `${s.start}-${s.end}`)).join(', ');
}
