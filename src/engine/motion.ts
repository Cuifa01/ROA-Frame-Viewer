import type { AttackWindow, MoveData } from './types';

export const DEFAULT_FLOOR_LEFT = -400;
export const DEFAULT_FLOOR_RIGHT = 400;

type MotionStats = NonNullable<MoveData['movementStats']>;

/** Apply passive physics to existing momentum, then the window's speed rule.
 * Explicit launch and scripted speeds may exceed the natural falling limit. */
export function windowVelocity(
  w: AttackWindow, first: boolean, airborne: boolean, elapsed: boolean,
  vx: number, vy: number, stats: MotionStats | undefined, customGravity: boolean,
  facing = 1,
) {
  if (elapsed) {
    const friction = w.hasCustomFriction
      ? (airborne ? w.customAirFriction : w.customGroundFriction)
      : (airborne ? stats?.airFriction : stats?.groundFriction);
    vx = Math.sign(vx) * Math.max(0, Math.abs(vx) - (friction ?? 0));
    if (airborne) {
      const gravity = customGravity ? w.customGravity ?? 0 : stats?.gravitySpeed ?? 0.5;
      const terminal = stats?.maxFall ?? Infinity;
      if (vy < terminal || gravity < 0) vy = Math.min(terminal, vy + gravity);
    }
  }
  const speed = (old: number, value: number, type: number) => {
    if (type === 1 || (type === 2 && first)) return value;
    return first && type === 0 ? old + value : old;
  };
  return { hsp: speed(vx, w.hspeed * facing, w.hspeedType), vsp: speed(vy, w.vspeed, w.vspeedType) };
}

export function moveFeet(
  x: number, y: number, hsp: number, vsp: number, airborne: boolean, offLedge: boolean,
  floor: boolean, left: number, right: number,
) {
  let nx = x + hsp;
  if (floor && !airborne && !offLedge && x >= left && x <= right && (nx < left || nx > right)) {
    nx = Math.max(left, Math.min(right, nx));
    hsp = 0;
  }
  const ny = y + vsp;
  const landed = floor && nx >= left && nx <= right && y <= 0 && ny >= 0 && vsp >= 0;
  return { x: nx, y: landed ? 0 : ny, hsp, vsp: landed ? 0 : vsp, free: landed ? 0 : 1 };
}
