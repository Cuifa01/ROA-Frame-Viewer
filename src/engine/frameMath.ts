import type { ActiveSpan, AttackWindow, HitboxData, MoveData } from './types';
import { DEFAULT_FLOOR_LEFT, DEFAULT_FLOOR_RIGHT, moveFeet, windowVelocity } from './motion';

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
  spriteAngle: number;
  facing: number;
  scaleX?: number;
  scaleY?: number;
  alpha?: number;
  trail: Array<{ x: number; y: number }>;
}

/** Returns total playable frames for the current Hit/Whiff mode. */
export function getEffectiveTotalFrames(
  move: MoveData | null,
  whiffMode = false,
): number {
  if (!move) return 0;
  if (move.scene) return move.scene.duration;
  return whiffMode ? move.totalFramesWhiff : move.totalFrames;
}

/** Returns the active window at 0-indexed frame `f` for either Hit or Whiff timeline. */
export function getWindowAtFrame(
  move: MoveData | null,
  frame: number,
  whiffMode = false,
): AttackWindow | null {
  if (!move || move.windows.length === 0 || (move.scene && frame>=move.scene.action)) return null;
  frame=move.scene?.sourceFrames[frame]??frame;
  for (const w of move.windows) {
    const s = whiffMode ? w.whiffStartFrame : w.startFrame;
    const e = whiffMode ? w.whiffEndFrame : w.endFrame;
    if (frame >= s && frame <= e) return w;
  }
  return move.windows[move.windows.length - 1];
}

/** The action clock stops at recovery, even if other entities keep playing. */
export function getPoseAtFrame(move: MoveData, frame: number): MoveData {
  const scene = move.scene;
  return scene?.restPose && frame >= scene.action ? scene.restPose : move;
}

/** Returns the 0-indexed sprite animation frame for the current gameplay frame. */
export function getSpriteFrameIndex(
  move: MoveData | null,
  frame: number,
  whiffMode = false,
): number {
  if (!move) return 0;
  if (move.scene?.spriteFrames[frame] !== undefined) return move.scene.spriteFrames[frame];
  const pose = getPoseAtFrame(move, frame);
  if (move.scene && pose !== move) {
    frame = (frame - move.scene.action) % Math.max(1, pose.totalFrames);
    whiffMode = false;
  } else if (move.scene) {
    // Mods without a rest sprite can still show the last valid action frame.
    frame = Math.min(frame, move.scene.action - 1);
  }
  const w = getWindowAtFrame(pose, frame, whiffMode);
  if (!w) return 0;
  const start = whiffMode ? w.whiffStartFrame : w.startFrame;
  const len = whiffMode ? w.whiffLength : w.length;
  const local = Math.max(0, (pose.scene?.sourceFrames[frame] ?? frame) - start);
  return windowSpriteFrame(w, local, len);
}

export function windowSpriteFrame(w: AttackWindow, local: number, len: number): number {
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
  if (move.scene) {
    const pos = move.scene.positions[frame];
    return [...(move.scene.ownerMelee[frame] ?? []), ...(move.scene.melee[frame] ?? []).map(h => ({
      ...h, x: h.x - (pos?.dx ?? 0), y: h.y - (pos?.dy ?? 0),
    }))];
  }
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
  if (move.scene) return [...getActiveMeleeHitboxes(move,frame,whiffMode),
    ...move.scene.shots.filter(s=>s.points[frame-s.start]).map(s=>s.points[frame-s.start].hitbox)];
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
  if(move.scene) {
    const pos=move.scene.positions[frame];
    for(const shot of move.scene.shots) {
      const age=frame-shot.start;
      const p=shot.points[age];
      if(!p) continue;
      const next=shot.points[age+1]??p;
      results.push({hitbox:p.hitbox,age,x:p.x-(pos?.dx??0),y:p.y-(pos?.dy??0),
        vx:next.x-p.x,vy:next.y-p.y,animFrame:p.anim,spriteAngle:p.spriteAngle,facing:p.facing,
        scaleX:p.scaleX,scaleY:p.scaleY,alpha:p.alpha,
        trail:shot.points.slice(0,age+1)});
    }
    return results;
  }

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
      spriteAngle: 0,
      facing: 1,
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
  stage: { floor?: boolean; floorLeft?: number; floorRight?: number; useAirSprite?: boolean; activeAltSpriteId?: string | null } = {},
): SimPosition {
  if (!enabled || !move || move.windows.length === 0) return { dx: 0, dy: 0 };
  if(move.scene?.positions[frame]) return move.scene.positions[frame];
  if (move.kind !== 'attack') return { dx: 0, dy: 0 };
  const defaultAir = move.category === 'aerials' || move.id.endsWith('_air');
  const floor = stage.floor ?? !defaultAir;
  const left = stage.floorLeft ?? DEFAULT_FLOOR_LEFT;
  const right = stage.floorRight ?? DEFAULT_FLOOR_RIGHT;
  let airborne = !!stage.useAirSprite || stage.activeAltSpriteId === 'air' || !floor;
  let dx = 0, dy = 0, vx = 0, vy = 0;
  for (let t = 0; t <= frame; t++) {
    const w = getWindowAtFrame(move, t, whiffMode);
    if (!w) continue;
    const first = t === (whiffMode ? w.whiffStartFrame : w.startFrame);
    const speed = windowVelocity(w, first, airborne, t > 0, vx, vy, move.movementStats, !!move.usesCustomGravity);
    const step = moveFeet(dx, dy, speed.hsp, speed.vsp, airborne, move.offLedge, floor,
      Math.min(left, right), Math.max(left, right));
    dx = step.x;
    dy = step.y;
    vx = step.hsp;
    vy = step.vsp;
    airborne = !!step.free;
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
