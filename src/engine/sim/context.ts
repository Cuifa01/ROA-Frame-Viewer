import type { InputTrace, FollowUp, InputTrial } from '../followUp';
import { GmlVM, gmlBool, toNum, extractSpriteRefName, type GmlValue } from '../gml/evaluator';
import { parseGml } from '../gml/parser';
import type { GmlProgram } from '../gml/ast';
import { getEffectiveTotalFrames, type SimPosition } from '../frameMath';
import { DEFAULT_FLOOR_LEFT, DEFAULT_FLOOR_RIGHT } from '../motion';
import type { HitboxData, MoveData, RoAMod, SpriteAsset } from '../types';

export type Vars = Map<string, GmlValue>;
type Point = { x: number; y: number };
export type Layer = Point & {
  sprite: SpriteAsset;
  index: number;
  offset?: [number, number] | null;
  crop?: { left: number; top: number; width: number; height: number };
  scaleX?: number;
  scaleY?: number;
  angle?: number;
  alpha?: number;
  tint?: number;
  fogColor?: number;
  additive?: boolean;
  behind?: boolean;
  applyPalette?: boolean;
  kind?: 'partner' | 'article' | 'fx' | 'draw';
};
export type PrimitiveShape =
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; width: number; color: number; alpha: number; additive?: boolean; behind?: boolean }
  | { kind: 'circle'; x: number; y: number; r: number; outline: boolean; color: number; alpha: number; additive?: boolean; behind?: boolean }
  | { kind: 'rect'; x1: number; y1: number; x2: number; y2: number; outline: boolean; color: number; alpha: number; additive?: boolean; behind?: boolean }
  | { kind: 'triangle'; x1: number; y1: number; x2: number; y2: number; x3: number; y3: number; outline: boolean; color: number; alpha: number; additive?: boolean; behind?: boolean };
export type Shot = {
  start: number;
  ageOffset?: number;
  hitbox: HitboxData;
  points: (Point & {
    anim: number;
    spriteAngle: number;
    facing: number;
    scaleX?: number;
    scaleY?: number;
    alpha?: number;
    hitbox: HitboxData;
  })[];
};
export interface SerializedBullet {
  vars: Record<string, GmlValue>;
  hitbox: HitboxData;
  ageOffset: number;
}
export interface Scene {
  duration: number;
  action: number;
  /** Movement animation used while the remaining entities finish. */
  restPose?: MoveData;
  sourceFrames: number[];
  spriteFrames: number[];
  positions: SimPosition[];
  distance: number;
  layers: Layer[][];
  primitives?: PrimitiveShape[][];
  shots: Shot[];
  /** Owner-relative melee boxes, timed by actual spawn and lifetime. */
  ownerMelee: HitboxData[][];
  melee: HitboxData[][];
  limited: boolean;
  repeat?: boolean;
  hasPartner?: boolean;
  partnerActive?: boolean;
  canFollowUp?: boolean;
  canHold?: boolean;
  input?: InputTrial;
  automatic?: boolean;
  partnerAttacks: { player: number; move: string; frame: number }[];
  floor?: boolean;
  floorLeft?: number;
  floorRight?: number;
  cards?: HitboxData[];
  focus?: 'main' | 'extra';
  hasExtras?: boolean;
  /** Per-frame ROA yellow strong-charge flash state (mirrors player `strong_flashing`). */
  strongFlashing?: boolean[];
  /** Per-frame `strong_charge` value (0–60) on the main player. */
  strongCharge?: number[];
  /** Per-frame ROA armor state on the main player: 0 = none, 1 = soft armor, 2 = super armor. */
  armorState?: number[];
  /** Per-frame numeric `soft_armor` value on the main player when soft armor is active. */
  softArmorValue?: number[];
  /** Per-frame ROA invincibility state on the main player: 0 = none, 1 = full invincible, 2 = projectile invincible. */
  invincibilityState?: number[];
  /** Per-frame snapshots of live projectiles for cross-move carry-over. */
  liveBullets?: SerializedBullet[][];
}
export interface PreviewOptions {
  whiff?: boolean;
  air?: boolean;
  shield?: boolean;
  hold?: number;
  strongCharge?: number;
  movement?: boolean;
  linear?: boolean;
  followUp?: FollowUp;
  repeat?: boolean;
  floor?: boolean;
  floorLeft?: number;
  floorRight?: number;
  /** Reference dummy hurtbox in unflipped simulation space (x = center, y = feet/bottom). */
  dummy?: { x: number; y: number; w: number; h: number };
  /** Optional solid wall/block (par_block) in unflipped simulation space (x, y = center). */
  wall?: { x: number; y: number; w: number; h: number };
  /** Carried-over projectiles from a previous move's preview frame. */
  initialBullets?: SerializedBullet[];
  /** Record per-frame live projectile snapshots on `scene.liveBullets`. */
  captureLiveBullets?: boolean;
  /** Immediately destroy all active projectiles starting at this frame. */
  clearBulletsAt?: number;
}

export type Command = {
  move: MoveData; start: number; step: number; elapsed: number;
  explicitStep?: number; end?: boolean; hitGroups: Set<number>; hitBoxes: Set<HitboxData>;
  liveMelee: Map<HitboxData, { until: number; box: HitboxData }>;
};

const SIDE_MARGIN = 300;
export const TOP_BOUND = -500;
export const BOTTOM_BOUND = 400;

// Project the sprite's rotated rectangle onto the world axes, including
// off-center origins and mirroring. Hitboxes use their own dimensions.
export function spriteInBounds(sprite: SpriteAsset, offset: [number, number] | null | undefined,
  x: number, y: number, angle: number, sx: number, sy: number, left: number, right: number) {
  const w = sprite.frameW / 2, h = sprite.frameH / 2;
  const dx = (w - (offset?.[0] ?? w)) * sx, dy = (h - (offset?.[1] ?? h)) * sy;
  const rad = -angle * Math.PI / 180, c = Math.cos(rad), s = Math.sin(rad);
  const cx = x + dx * c - dy * s, cy = y + dx * s + dy * c;
  const rx = Math.abs(w * sx * c) + Math.abs(h * sy * s);
  const ry = Math.abs(w * sx * s) + Math.abs(h * sy * c);
  return cx + rx >= left && cx - rx <= right && cy + ry >= TOP_BOUND && cy - ry <= BOTTOM_BOUND;
}

// Only parsed programs are shared. Each trial gets a fresh VM and entity registry.
const programs = new WeakMap<object, Map<string, GmlProgram>>();
export const num = (v: Vars, key: string) => toNum(v.get(key));
export const assign = (v: Vars, data: Record<string, GmlValue>) => {
  for (const [k, val] of Object.entries(data)) v.set(k, val);
};
export const spriteKey = (v: GmlValue) => extractSpriteRefName(v)?.name.toLowerCase();
export const MAX_FRAMES = 480;
export const MAX_PROJECTILE_FRAMES = 1200;
// Preview an attack ten seconds into play. Starting the match clock at
// zero would let opening cutscenes interrupt the selected move.
export const MATCH_START_FRAME = 600;
export const MAX_INSTANCES = 96;
// Stable preview samples without consuming shared RNG state on seeks or input trials.
function previewRandom(player: number, frame: number, index: number): number {
  let n = Math.imul(player, 0x9e3779b1) ^ Math.imul(frame + 1, 0x85ebca6b) ^ index;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 0x100000000;
}

export function createContext(mod: RoAMod, move: MoveData, opts: PreviewOptions, trial?: InputTrial, trace?: InputTrace) {
  const scripts = mod.scripts;
  const action = getEffectiveTotalFrames(move, opts.whiff);
  // A long placeholder window can end early on landing or a script jump.
  // Bound the actual replay, not the sum of the original window lengths.
  if (!scripts || move.kind !== 'attack' || !move.windows.length) return null;
  const defaultAir = move.category === 'aerials' || move.id.endsWith('_air');
  const floor = opts.floor ?? (opts.air !== undefined ? !opts.air : !defaultAir);
  const air = opts.air ?? (opts.floor !== undefined ? !opts.floor : defaultAir);
  const rawLeft = opts.floorLeft ?? DEFAULT_FLOOR_LEFT;
  const rawRight = opts.floorRight ?? DEFAULT_FLOOR_RIGHT;
  const floorLeft = Math.min(rawLeft, rawRight);
  const floorRight = Math.max(rawLeft, rawRight);
  const leftBound = floorLeft - SIDE_MARGIN, rightBound = floorRight + SIDE_MARGIN;
  // Run GML in authentic RoA room coordinates where (0, 0) is the top-left blastzone
  // and (originX, originY) is stage center on the floor, then translate back to viewer coords on output.
  const originX = -leftBound;
  const originY = -TOP_BOUND;
  const roomWidth = rightBound - leftBound;
  const roomHeight = BOTTOM_BOUND - TOP_BOUND;
  const simFloorLeft = floorLeft + originX;
  const simFloorRight = floorRight + originX;
  const simFloorY = originY;
  const onFloor = (x: number, y: number) => floor && x >= simFloorLeft && x <= simFloorRight && y >= simFloorY;
  const wall = opts.wall ? { ...opts.wall, x: opts.wall.x + originX, y: opts.wall.y + originY } : undefined;
  const inWall = (px: number, py: number) => Boolean(
    wall && px >= wall.x - wall.w / 2 && px <= wall.x + wall.w / 2
      && py >= wall.y - wall.h / 2 && py <= wall.y + wall.h / 2,
  );
  const inSolid = (px: number, py: number) => onFloor(px, py) || inWall(px, py);
  const scene: Scene = { floor, floorLeft, floorRight, input: trial, partnerAttacks: [], action, duration: 0, sourceFrames: [], spriteFrames: [], positions: [], distance: 0, layers: [], shots: [], ownerMelee: [], melee: [], limited: false, strongFlashing: [], strongCharge: [], armorState: [], softArmorValue: [], invincibilityState: [] };
  const cache = programs.get(scripts) ?? new Map<string, GmlProgram>();
  programs.set(scripts, cache);
  const vm = new GmlVM();
  // get_stage_data resolves these identifiers in the simulator's room coordinates.
  for (const [name, value] of Object.entries({
    SD_X_POS: simFloorLeft, SD_Y_POS: simFloorY, SD_WIDTH: floorRight - floorLeft,
    SD_SIDE_BLASTZONE: SIDE_MARGIN, SD_TOP_BLASTZONE: -TOP_BOUND, SD_BOTTOM_BLASTZONE: BOTTOM_BOUND,
    SD_LEFT_BLASTZONE_X: 0, SD_RIGHT_BLASTZONE_X: roomWidth,
    SD_TOP_BLASTZONE_Y: 0, SD_BOTTOM_BLASTZONE_Y: roomHeight,
  })) vm.lockVar(name, value);
  vm.allocationLimit = 1_000_000;
  let budget = 2500000;
  const clock = { frame: 0 };
  let nextId = 100000;
  const entities = new Map<number, Vars>();
  // Keep UI identifiers distinct even when multiple players use the same grid index.
  const cards = [...move.hitboxes];
  const linked = new Map<string, HitboxData>();
  const borrowed = new Map<string, HitboxData>();
  let nextCard = cards.reduce((max, h) => Math.max(max, h.index), 0) + 1;
  function borrowedCard(m: MoveData, h: HitboxData) {
    const key = [m.atkId, h.index].join(':');
    const existing = borrowed.get(key);
    if (existing) return { ...h, index: existing.index, name: existing.name, sourceAttack: existing.sourceAttack, sourceIndex: h.index };
    const index = nextCard++;
    const name = h.name === `Hitbox #${h.index}` ? `Hitbox #${index}` : h.name;
    const card: HitboxData = {
      ...h, index, name, sourceAttack: m.displayName, sourceIndex: h.index,
      dynamicOnly: true, startFrame: null, endFrame: null, whiffStartFrame: null, whiffEndFrame: null,
    };
    borrowed.set(key, card);
    cards.push(card);
    return card;
  }
  function partnerCard(v: Vars, m: MoveData, h: HitboxData) {
    const key = [v.get('id'), m.atkId, h.index].join(':');
    const existing = linked.get(key);
    if (existing) return { ...h, index: existing.index, name: existing.name, sourceIndex: h.index, sourcePlayer: existing.sourcePlayer };
    // Some authors duplicate the partner grid as unbound definitions on the owner.
    // Only reuse the slot when the whole ordered sequence matches.
    const unbound = move.hitboxes.filter(b => b.dynamicOnly && !b.projectile);
    const partner = m.hitboxes.filter(b => !b.dynamicOnly && !b.projectile);
    const same = !h.projectile && !h.dynamicOnly && m.atkId === move.atkId && unbound.length === partner.length && partner.every((b, i) => {
      const a = unbound[i];
      return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h && a.damage === b.damage && a.angle === b.angle;
    });
    const player = [...players.keys()].indexOf(v) + 1;
    const alias = same ? unbound[partner.findIndex(b => b.index === h.index)] : undefined;
    const slot = alias && cards.includes(alias) ? alias : undefined;
    const index = slot?.index ?? nextCard++;
    const name = slot?.name ?? (h.name === `Hitbox #${h.index}` ? `Hitbox #${index}` : h.name);
    const card = {
      ...h, index, name, sourceIndex: h.index,
      sourcePlayer: player, dynamicOnly: true, startFrame: null, endFrame: null, whiffStartFrame: null, whiffEndFrame: null
    };
    linked.set(key, card);
    if (slot) cards[cards.indexOf(slot)] = card;
    else cards.push(card);
    return card;
  }
  const articles = new Map<Vars, string>();
  const players = new Map<Vars, MoveData[]>();
  const attacks = new Map<Vars, Command>();
  const bullets = new Map<Vars, Shot>();
  // Keep the excursion of a scripted shot only if it returns during the preview.
  const outsideSince = new Map<Shot, number>();
  const overrides = new Map<string, GmlValue>();
  function hitboxValues(owner: Vars, m: MoveData, base: HitboxData) {
    const value = (k: number) => overrides.get([owner.get('id'), m.atkId, base.index, k].join(':'));
    const read = (k: number, d: number) => toNum(value(k), d);
    return { value, read };
  }

  let inAttackScript = 0;
  let readHoldInput = false;
  function run(v: Vars, key: string) {
    if (!scripts?.[key] || budget <= 0) return;
    const previous = vm.instanceVars;
    const trackHold = v === main && (key === 'attack_update' || key === 'set_attack');
    if (trackHold) inAttackScript++;
    vm.instanceVars = v;
    try {
      if (!cache.has(key)) cache.set(key, parseGml(scripts[key]));
      const res = vm.run(cache.get(key)!, { maxSteps: Math.min(budget, 24000), resetDefines: true });
      budget -= vm.stepCount;
      if (res.hitStepLimit || budget <= 0) scene.limited = true;
      if (res.hitStepLimit) budget = 0;
    } catch { scene.limited = true; }
    finally {
      if (trackHold) inAttackScript--;
      vm.instanceVars = previous;
    }
  }
  function entity(kind: string, x: number, y: number, owner?: Vars) {
    const v: Vars = new Map();
    const id = nextId++;
    assign(v, {
      id, self: id, object_index: kind, x, y, player: owner ? toNum(owner.get('player'), 1) : 1, player_id: owner?.get('id') ?? id,
      spr_dir: 1, visible: 1, depth: 0, move_cooldown: [], small_sprites: mod.smallSprites ? 1 : 0,
      url: toNum(mod.numericId), game_time: MATCH_START_FRAME + clock.frame,
      oPlayer: 'oPlayer', pHitBox: 'pHitBox', hit_fx_obj: 'hit_fx_obj',
      room_height: roomHeight, room_width: roomWidth, SC_HITSTUN: -99
    });
    entities.set(id, v);
    return v;
  }
  const main = entity('oPlayer', originX, originY);
  players.set(main, mod.moves);
  vm.setBuiltin('user_event', ([index]) => {
    const key = 'user_event' + toNum(index);
    if (!scripts[key]) return 0;
    if (!cache.has(key)) cache.set(key, parseGml(scripts[key]));
    return vm.runNested(cache.get(key)!);
  });
  vm.onInstanceRead = (vars, key) => {
    if (vars !== main) return;
    if (trace) trace.record(key, clock.frame);
    if (inAttackScript > 0 && (key === 'special_down' || key === 'attack_down')) readHoldInput = true;
  };

  // A creator may set a role flag *after* instance_create returns. Resolve
  // the move table when a command is sent, not only during initialization.
  function resolveMoves(v: Vars) {
    if (v === main) return mod.moves;
    const form = mod.forms?.find(f => {
      const t = f.trigger;
      return t?.kind === 'var' && num(v, t.varName) === t.value && num(main, t.varName) !== t.value;
    });
    return form?.moves ?? mod.moves;
  }
  vm.resolveInstance = id => entities.get(toNum(id));
  vm.resolveTargets = id => {
    const kind = typeof id === 'string' ? id : extractSpriteRefName(id)?.name;
    if (kind) return [...entities.values()].filter(v => !v.get('destroyed') && v.get('object_index') === kind);
    const inst = entities.get(toNum(id));
    return inst && !inst.get('destroyed') ? [inst] : [];
  };
  vm.setBuiltin('instance_exists', ([id]) => {
    if (id === 1) return 1;
    return Number(vm.resolveTargets!(id).some(v => !v.get('destroyed')));
  });
  vm.setBuiltin('instance_destroy', ([id]) => {
    (id === undefined ? vm.instanceVars : entities.get(toNum(id)))?.set('destroyed', 1);
    return 0;
  });
  function initialize(v: Vars, key: string) {
    if (!scripts?.[key]) return;
    const previous = vm.instanceVars;
    vm.instanceVars = v;
    try {
      if (!cache.has(key)) cache.set(key, parseGml(scripts[key]));
      vm.runNested(cache.get(key)!);
    } finally { vm.instanceVars = previous; }
  }
  const ownerOf = (v: Vars) => players.has(v) ? v : entities.get(num(v, 'player_id')) ?? main;
  vm.setBuiltin('random_func', ([index, high, floored]) => {
    const sample = previewRandom(num(ownerOf(vm.instanceVars), 'id'), clock.frame, Math.trunc(toNum(index)));
    const value = sample * toNum(high);
    return gmlBool(floored) ? Math.floor(value) : value;
  });
  const lookup = (atk: GmlValue) => players.get(ownerOf(vm.instanceVars))?.find(m => m.atkId === atk);
  vm.setBuiltin('get_gameplay_time', () => MATCH_START_FRAME + clock.frame);
  const FLOOR_BLOCK_ID = 900000;
  const WALL_BLOCK_ID = 900001;
  // Finite stage floor at Y = 0 spanning [floorLeft, floorRight] plus optional wall block.
  // Disabling floor must also disable scripted floor collision checks and article landings.
  vm.setBuiltin('ground_at_pos', ([x, y]) => Number(onFloor(toNum(x), toNum(y))));
  vm.setBuiltin('position_meeting', ([x, y, obj]) => {
    const name = typeof obj === 'string' ? obj.toLowerCase() : spriteKey(obj);
    return Number(!!name && /^(par_block|solid_32_obj|par_solid)$/.test(name) && inSolid(toNum(x), toNum(y)));
  });
  vm.setBuiltin('place_meeting', ([x, y, obj]) => {
    if (typeof obj === 'number' && entities.has(obj)) return 0;
    if (obj === 'pHitBox' || obj === 'oPlayer') return 0;
    const px = toNum(x), py = toNum(y);
    return Number(inWall(px, py) || (onFloor(px, py) && num(vm.instanceVars, 'vsp') >= 0));
  });
  vm.setBuiltin('collision_point', ([x, y, obj]) => {
    const px = toNum(x), py = toNum(y);
    const name = typeof obj === 'string' ? obj.toLowerCase() : spriteKey(obj);
    if (name && /^(par_block|solid_32_obj|par_solid)$/.test(name)) {
      if (inWall(px, py)) return WALL_BLOCK_ID;
      if (onFloor(px, py)) return FLOOR_BLOCK_ID;
      return -4;
    }
    if (name === 'par_jumpthrough') {
      return onFloor(px, py) ? FLOOR_BLOCK_ID : -4;
    }
    return -4;
  });
  vm.setBuiltin('collision_line', ([x1, y1, x2, y2, obj]) => {
    const name = typeof obj === 'string' ? obj.toLowerCase() : spriteKey(obj);
    const checkSolid = Boolean(name && /^(par_block|solid_32_obj|par_solid)$/.test(name));
    const checkPlat = name === 'par_jumpthrough';
    if (!checkSolid && !checkPlat) return -4;
    const ax = toNum(x1), ay = toNum(y1), bx = toNum(x2), by = toNum(y2);
    const steps = Math.max(1, Math.min(200, Math.ceil(Math.hypot(bx - ax, by - ay) / 4)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = ax + (bx - ax) * t;
      const py = ay + (by - ay) * t;
      if (checkSolid && inWall(px, py)) return WALL_BLOCK_ID;
      if (onFloor(px, py)) return FLOOR_BLOCK_ID;
    }
    return -4;
  });
  vm.setBuiltin('distance_to_point', ([x, y]) =>
    Math.hypot(toNum(x) - num(vm.instanceVars, 'x'), toNum(y) - num(vm.instanceVars, 'y')));
  vm.setBuiltin('get_stage_data', ([k]) => toNum(k));
  vm.setBuiltin('view_get_xview', () => 0);
  vm.setBuiltin('view_get_yview', () => 0);
  vm.setBuiltin('view_get_wview', () => roomWidth);
  vm.setBuiltin('view_get_hview', () => roomHeight);

  return {
    mod, move, opts, scripts, trial, clock, scene, vm, main,
    entities, players, attacks, articles, bullets, outsideSince, overrides,
    cards, linked, partnerCard, borrowedCard, hitboxValues,
    air, floor, floorLeft, floorRight, leftBound, rightBound,
    originX, originY, simFloorLeft, simFloorRight, simFloorY, roomWidth, roomHeight, onFloor,
    wall, inWall, inSolid,
    run, initialize, entity, ownerOf, lookup, resolveMoves,
    get exhausted() { return budget <= 0; },
    get readHoldInput() { return readHoldInput; },
  };
}

export type SimContext = NonNullable<ReturnType<typeof createContext>>;
