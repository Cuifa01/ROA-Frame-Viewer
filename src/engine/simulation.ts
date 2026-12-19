import { buttons, InputTrace, isDown, type FollowUp, type InputTrial } from './followUp';
import { GmlVM, gmlBool, toNum, extractSpriteRefName, type GmlValue } from './gml/evaluator';
import { parseGml } from './gml/parser';
import type { GmlProgram } from './gml/ast';
import { HG_CONSTANTS as HG, AG_CONSTANTS as AG, ALL_ROA_CONSTANTS as C } from './roaConstants';
import { getEffectiveTotalFrames, windowSpriteFrame, type SimPosition } from './frameMath';
import { DEFAULT_FLOOR_LEFT, DEFAULT_FLOOR_RIGHT, moveFeet, windowVelocity } from './motion';
import type { AttackWindow, HitboxData, MoveData, RoAMod, SpriteAsset } from './types';

type Vars = Map<string, GmlValue>;
type Point = { x: number; y: number };
export type Layer = Point & {
  sprite: SpriteAsset;
  index: number;
  offset?: [number, number] | null;
  scaleX?: number;
  scaleY?: number;
  angle?: number;
  alpha?: number;
  behind?: boolean;
  applyPalette?: boolean;
  kind?: 'partner' | 'article' | 'fx' | 'draw';
};
export type Shot = {
  start: number;
  hitbox: HitboxData;
  points: (Point & { anim: number; spriteAngle: number; facing: number; hitbox: HitboxData })[];
};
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
}
export { DEFAULT_FLOOR_LEFT, DEFAULT_FLOOR_RIGHT };
const SIDE_MARGIN = 300;
const TOP_BOUND = -500;
const BOTTOM_BOUND = 400;

// Project the sprite's rotated rectangle onto the world axes, including
// off-center origins and mirroring. Hitboxes use their own dimensions.
function spriteInBounds(sprite: SpriteAsset, offset: [number, number] | null | undefined,
  x: number, y: number, angle: number, sx: number, sy: number, left: number, right: number) {
  const w = sprite.frameW / 2, h = sprite.frameH / 2;
  const dx = (w - (offset?.[0] ?? w)) * sx, dy = (h - (offset?.[1] ?? h)) * sy;
  const rad = -angle * Math.PI / 180, c = Math.cos(rad), s = Math.sin(rad);
  const cx = x + dx * c - dy * s, cy = y + dx * s + dy * c;
  const rx = Math.abs(w * sx * c) + Math.abs(h * sy * s);
  const ry = Math.abs(w * sx * s) + Math.abs(h * sy * c);
  return cx + rx >= left && cx - rx <= right && cy + ry >= TOP_BOUND && cy - ry <= BOTTOM_BOUND;
}
const programs = new WeakMap<object, Map<string, GmlProgram>>();
const num = (v: Vars, key: string) => toNum(v.get(key));
const assign = (v: Vars, data: Record<string, GmlValue>) => {
  for (const [k, val] of Object.entries(data)) v.set(k, val);
};
const spriteKey = (v: GmlValue) => extractSpriteRefName(v)?.name.toLowerCase();
const MAX_FRAMES = 480;
// Preview an attack ten seconds into play. Starting the match clock at
// zero would let opening cutscenes interrupt the selected move.
const MATCH_START_FRAME = 600;
const MAX_INSTANCES = 96;
// Stable preview samples without consuming shared RNG state on seeks or input trials.
function previewRandom(player: number, frame: number, index: number): number {
  let n = Math.imul(player, 0x9e3779b1) ^ Math.imul(frame + 1, 0x85ebca6b) ^ index;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 0x100000000;
}

// Simulate the selected action only. Rebuild on input changes, never on scrub.
export function simulate(mod: RoAMod, move: MoveData, opts: PreviewOptions = {}): MoveData {
  const mode = opts.followUp ?? (opts.repeat === undefined ? 'auto' : opts.repeat ? 'attack' : 'off');
  const trace = new InputTrace();
  const manual = mode === 'auto' || mode === 'off' ? undefined : { button: mode, kind: 'repeat' as const, frame: 0 };
  const baseline = runScene(mod, move, opts, manual, mode === 'auto' ? trace : undefined);
  const s = baseline.scene;
  // Explicit input settings win. Never change the starting state, tilt, or floor
  // to manufacture a partner. Each trial starts from fresh script state.
  if (!s || mode !== 'auto' || opts.shield || opts.hold !== undefined || (opts.strongCharge ?? 0) > 0 || s.limited || s.partnerAttacks.length) return baseline;
  if (!s.canFollowUp) return baseline;
  let remaining = 10;
  for (const trial of trace.trials()) {
    if (--remaining < 0) break;
    const candidate = runScene(mod, move, opts, trial);
    const result = candidate.scene;
    if (result?.partnerAttacks.length && result.partnerActive && !result.limited) {
      result.automatic = true;
      result.canHold = !!result.canHold || !!s.canHold || trial.kind === 'hold';
      return candidate;
    }
  }
  return baseline;
}

function runScene(mod: RoAMod, move: MoveData, opts: PreviewOptions, trial?: InputTrial, trace?: InputTrace): MoveData {
  const scripts = mod.scripts;
  const action = getEffectiveTotalFrames(move, opts.whiff);
  // A long placeholder window can end early on landing or a script jump.
  // Bound the actual replay, not the sum of the original window lengths.
  if (!scripts || move.kind !== 'attack' || !move.windows.length) return move;
  const defaultAir = move.category === 'aerials' || move.id.endsWith('_air');
  const floor = opts.floor ?? (opts.air !== undefined ? !opts.air : !defaultAir);
  const air = opts.air ?? (opts.floor !== undefined ? !opts.floor : defaultAir);
  const rawLeft = opts.floorLeft ?? DEFAULT_FLOOR_LEFT;
  const rawRight = opts.floorRight ?? DEFAULT_FLOOR_RIGHT;
  const floorLeft = Math.min(rawLeft, rawRight);
  const floorRight = Math.max(rawLeft, rawRight);
  const leftBound = floorLeft - SIDE_MARGIN, rightBound = floorRight + SIDE_MARGIN;
  const onFloor = (x: number, y: number) => floor && x >= floorLeft && x <= floorRight && y >= 0;
  const scene: Scene = { floor, floorLeft, floorRight, input: trial, partnerAttacks: [], action, duration: 0, sourceFrames: [], spriteFrames: [], positions: [], distance: 0, layers: [], shots: [], ownerMelee: [], melee: [], limited: false, strongFlashing: [], strongCharge: [], armorState: [], softArmorValue: [], invincibilityState: [] };
  const cache = programs.get(scripts) ?? new Map<string, GmlProgram>();
  programs.set(scripts, cache);
  const vm = new GmlVM();
  // get_stage_data resolves these identifiers in the preview's world coordinates.
  for (const [name, value] of Object.entries({
    SD_X_POS: floorLeft, SD_Y_POS: 0, SD_WIDTH: floorRight - floorLeft,
    SD_SIDE_BLASTZONE: SIDE_MARGIN, SD_TOP_BLASTZONE: -TOP_BOUND, SD_BOTTOM_BLASTZONE: BOTTOM_BOUND,
    SD_LEFT_BLASTZONE_X: leftBound, SD_RIGHT_BLASTZONE_X: rightBound,
    SD_TOP_BLASTZONE_Y: TOP_BOUND, SD_BOTTOM_BLASTZONE_Y: BOTTOM_BOUND,
  })) vm.lockVar(name, value);
  vm.allocationLimit = 1_000_000;
  let budget = 2500000;
  let frame = 0;
  let nextId = 100000;
  const entities = new Map<number, Vars>();
  // Keep UI identifiers distinct even when multiple players use the same grid index.
  const cards = [...move.hitboxes];
  const linked = new Map<string, HitboxData>();
  let nextCard = cards.reduce((max, h) => Math.max(max, h.index), 0) + 1;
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
  type Command = {
    move: MoveData; start: number; step: number; elapsed: number;
    explicitStep?: number; end?: boolean; hitGroups: Set<number>;
    liveMelee: Map<HitboxData, { until: number; box: HitboxData }>;
  };
  const attacks = new Map<Vars, Command>();
  const bullets = new Map<Vars, Shot>();
  // Keep the excursion of a scripted shot only if it returns during the preview.
  const outsideSince = new Map<Shot, number>();
  const overrides = new Map<string, GmlValue>();
  const counts = new Map<string, number>();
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
      id, self: id, object_index: kind, x, y, player: 1, player_id: owner?.get('id') ?? id,
      spr_dir: 1, visible: 1, move_cooldown: [], small_sprites: mod.smallSprites ? 1 : 0,
      url: toNum(mod.numericId), game_time: MATCH_START_FRAME + frame,
      oPlayer: 'oPlayer', pHitBox: 'pHitBox',
      room_height: 4096, room_width: 4096, SC_HITSTUN: -99
    });
    entities.set(id, v);
    return v;
  }
  const hitFxDefs = new Map<number, { sprite: SpriteAsset; length: number }>();
  let nextHitFxDefId = 1000;
  const activeEffects: Array<{ vars: Vars; sprite: SpriteAsset; start: number; length: number }> = [];
  vm.setBuiltin('hit_fx_create', ([spr, len]) => {
    const key = spriteKey(spr);
    const sprite = key ? mod.sprites[key] : undefined;
    if (!sprite) return 0;
    const id = nextHitFxDefId++;
    hitFxDefs.set(id, { sprite, length: Math.max(1, Math.round(toNum(len, sprite.frames * 3))) });
    return id;
  });
  vm.setBuiltin('spawn_hit_fx', ([x, y, fxId]) => {
    const def = hitFxDefs.get(toNum(fxId));
    if (!def || activeEffects.length >= MAX_INSTANCES || entities.size >= MAX_INSTANCES) return 0;
    const owner = ownerOf(vm.instanceVars);
    const v = entity('hit_fx', toNum(x), toNum(y), owner);
    assign(v, {
      spr_dir: num(vm.instanceVars, 'spr_dir') || 1,
      draw_angle: 0,
      depth: 0,
      hit_length: def.length,
      image_xscale: 1,
      image_yscale: 1,
      alpha: 1,
    });
    activeEffects.push({ vars: v, sprite: def.sprite, start: frame, length: def.length });
    return v.get('id');
  });
  vm.setBuiltin('sprite_get_number', ([spr]) => {
    const key = spriteKey(spr);
    return key ? (mod.sprites[key]?.frames ?? 1) : 1;
  });
  vm.setBuiltin('sprite_get_width', ([spr]) => {
    const key = spriteKey(spr);
    return key ? (mod.sprites[key]?.frameW ?? 0) : 0;
  });
  vm.setBuiltin('sprite_get_height', ([spr]) => {
    const key = spriteKey(spr);
    return key ? (mod.sprites[key]?.frameH ?? 0) : 0;
  });
  const HUD_SPRITE_RE = /(^|_)(hud|offscreen|arrow_cd|cooldown_arrow|parrow|origgui|origbar|meter)$|^(light|_pho_)/i;
  let drawTarget: Layer[] | null = null;
  let drawBehind = false;
  let drawOwnerX = 0;
  let drawOwnerY = 0;
  let drawOwnerSpriteKey = '';
  let shaderActive = false;
  let fogActive = false;
  let colorWriteOff = false;
  let blendMaskActive = false;
  let blendDisabled = false;
  let surfaceDepth = 0;
  let drawAlpha = 1;
  vm.setBuiltin('shader_start', () => { shaderActive = true; return 0; });
  vm.setBuiltin('shader_end', () => { shaderActive = false; return 0; });
  vm.setBuiltin('gpu_set_fog', ([enable]) => { fogActive = gmlBool(enable); return 0; });
  vm.setBuiltin('gpu_set_colorwriteenable', ([r, g, b]) => {
    colorWriteOff = !(gmlBool(r) && gmlBool(g) && gmlBool(b));
    return 0;
  });
  vm.setBuiltin('gpu_set_blendmode_ext', () => { blendMaskActive = true; return 0; });
  vm.setBuiltin('gpu_set_blendmode', ([mode]) => {
    blendMaskActive = toNum(mode, 0) !== 0;
    return 0;
  });
  vm.setBuiltin('gpu_set_blendenable', ([enable]) => { blendDisabled = !gmlBool(enable); return 0; });
  vm.setBuiltin('surface_set_target', () => { surfaceDepth++; return 0; });
  vm.setBuiltin('surface_reset_target', () => { surfaceDepth = Math.max(0, surfaceDepth - 1); return 0; });
  vm.setBuiltin('draw_set_alpha', ([a]) => { drawAlpha = toNum(a, 1); return 0; });
  const pushDrawSprite = (sprVal: GmlValue, subimg: GmlValue, xVal: GmlValue, yVal: GmlValue, sxVal: GmlValue, syVal: GmlValue, rotVal: GmlValue, alphaVal: GmlValue) => {
    if (!drawTarget || fogActive || colorWriteOff || blendMaskActive || blendDisabled || surfaceDepth > 0) return 0;
    const key = spriteKey(sprVal);
    if (!key || HUD_SPRITE_RE.test(key)) return 0;
    const sprite = mod.sprites[key];
    if (!sprite) return 0;
    const alpha = toNum(alphaVal, 1) * drawAlpha;
    if (alpha <= 0.01) return 0;
    const sx = toNum(sxVal, 1);
    const sy = toNum(syVal, 1);
    if (Math.abs(sx) < 0.01 || Math.abs(sy) < 0.01 || Math.abs(sx) > 30 || Math.abs(sy) > 30) return 0;
    const x = toNum(xVal, drawOwnerX);
    const y = toNum(yVal, drawOwnerY);
    if (Math.abs(x - drawOwnerX) > 1200 || Math.abs(y - drawOwnerY) > 1200) return 0;
    // Skip redundant opaque re-draw of the exact same main body sprite at the same spot
    if (key === drawOwnerSpriteKey && alpha >= 0.99 && Math.abs(x - drawOwnerX) < 0.5 && Math.abs(y - drawOwnerY) < 0.5) return 0;
    const rawIdx = Math.floor(toNum(subimg, 0));
    const idx = ((rawIdx % sprite.frames) + sprite.frames) % sprite.frames;
    drawTarget.push({
      sprite,
      index: idx,
      x,
      y,
      offset: mod.offsets[sprite.key] ?? [sprite.frameW / 2, sprite.frameH],
      scaleX: sx,
      scaleY: sy,
      angle: toNum(rotVal, 0),
      alpha,
      behind: drawBehind,
      applyPalette: shaderActive,
      kind: 'draw',
    });
    return 0;
  };
  vm.setBuiltin('draw_sprite', ([spr, sub, x, y]) => pushDrawSprite(spr, sub, x, y, 1, 1, 0, 1));
  vm.setBuiltin('draw_sprite_ext', ([spr, sub, x, y, sx, sy, rot, , alpha]) => pushDrawSprite(spr, sub, x, y, sx, sy, rot, alpha));
  function runDraw(v: Vars, key: 'pre_draw' | 'post_draw', target: Layer[], mainSprKey: string) {
    if (!scripts?.[key] || budget <= 0) return;
    drawTarget = target;
    drawBehind = key === 'pre_draw';
    drawOwnerX = num(v, 'x');
    drawOwnerY = num(v, 'y');
    drawOwnerSpriteKey = mainSprKey;
    shaderActive = false;
    fogActive = false;
    colorWriteOff = false;
    blendMaskActive = false;
    blendDisabled = false;
    surfaceDepth = 0;
    drawAlpha = 1;
    try {
      run(v, key);
    } finally {
      drawTarget = null;
    }
  }
  vm.setBuiltin('user_event', ([index]) => {
    const key = 'user_event' + toNum(index);
    if (!scripts[key]) return 0;
    if (!cache.has(key)) cache.set(key, parseGml(scripts[key]));
    return vm.runNested(cache.get(key)!);
  });
  const main = entity('oPlayer', 0, 0);
  players.set(main, mod.moves);
  let virtualTarget: Vars | null = null;
  let virtualHitbox: Vars | null = null;
  function triggerMeleeHit(attacker: Vars, m: MoveData, h: HitboxData, hx: number, hy: number) {
    assign(attacker, { has_hit: 1, has_hit_player: 1, was_parried: 0 });
    if (!scripts?.hit_player) return;
    // Approximate a target centered on the hit, with its feet 35px lower.
    // Only clamp the feet to the floor when there is a platform beneath it.
    const grounded = onFloor(hx, hy + 35);
    const feetY = grounded ? 0 : hy + 35;
    if (!virtualTarget) {
      virtualTarget = entity('oPlayer', hx, feetY);
      assign(virtualTarget, {
        player: 2, clone: 0, percent: 0, state: C.PS_HITSTUN ?? 0, state_cat: 0, spr_dir: -1,
      });
    }
    assign(virtualTarget, { x: hx, y: feetY, free: Number(!grounded), destroyed: 0 });
    if (!virtualHitbox) {
      virtualHitbox = entity('pHitBox', hx, hy, attacker);
    }
    assign(virtualHitbox, {
      attack: m.atkId, hbox_num: h.index, type: 1, hitbox_type: 1,
      player: 1, player_id: attacker.get('id'), orig_player_id: attacker.get('id'),
      x: hx, y: hy, damage: h.damage, hsp: 0, vsp: 0, destroyed: 0,
    });
    assign(attacker, {
      my_hitboxID: virtualHitbox.get('id'),
      hit_player_obj: virtualTarget.get('id'),
      hit_player: 2,
    });
    run(attacker, 'hit_player');
  }
  vm.onInstanceRead = (vars, key) => {
    if (vars !== main) return;
    if (trace) trace.record(key, frame);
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
  vm.resolveTargets = id => typeof id === 'string'
    ? [...entities.values()].filter(v => v.get('object_index') === id)
    : entities.has(toNum(id)) ? [entities.get(toNum(id))!] : [];
  vm.setBuiltin('instance_exists', ([id]) => Number(vm.resolveTargets!(id).some(v => !v.get('destroyed'))));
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
  vm.setBuiltin('instance_create', ([x, y, obj]) => {
    if (entities.size >= MAX_INSTANCES) { scene.limited = true; return 0; }
    const kind = extractSpriteRefName(obj)?.name ?? String(obj);
    if (kind === 'oPlayer') {
      if (players.size >= 4) return 0;
      const v = entity(kind, toNum(x), toNum(y), vm.instanceVars);
      players.set(v, mod.moves);
      initialize(v, 'init');
      players.set(v, resolveMoves(v));
      return v.get('id');
    }
    if (!/^obj_article(\d+|_solid|_platform)$/.test(kind)) return 0;
    const ax = toNum(x), ay = toNum(y);
    const v = entity(kind, ax, ay, vm.instanceVars);
    assign(v, {
      free: Number(!onFloor(ax, ay)),
      image_xscale: 1,
      image_yscale: 1,
      image_alpha: 1,
      uses_shader: 0,
      depth: 0,
    });
    articles.set(v, kind.slice(4));
    initialize(v, kind.slice(4) + '_init');
    const initSpr = mod.sprites[spriteKey(v.get('sprite_index')) ?? ''];
    if (initSpr) v.set('image_number', initSpr.frames);
    return v.get('id');
  });
  vm.setBuiltin('set_attack', ([atk]) => {
    const v = vm.instanceVars;
    if (v === main) {
      // The viewer follows the selected action only. A transition into
      // another attack must not replay its window resets on the old move.
      const command = attacks.get(v);
      if (!opts.linear && command && atk !== command.move.atkId && mod.moves.some(m => m.atkId === atk)) command.end = true;
      return 0;
    }
    if (!players.has(v) || v.get('destroyed')) return 0;
    const table = resolveMoves(v);
    const child = table.find(m => m.atkId === atk);
    if (!child || scene.partnerAttacks.length >= MAX_INSTANCES) return 0;
    players.set(v, table);
    assign(v, {
      attack: atk, state: num(v, 'free') || num(v, 'state') === C.PS_ATTACK_AIR ? C.PS_ATTACK_AIR : C.PS_ATTACK_GROUND,
      window: 1, window_timer: 0, state_timer: 0
    });
    scene.partnerAttacks.push({ player: [...players.keys()].indexOf(v) + 1, move: child.atkConst, frame });
    attacks.set(v, { move: child, start: frame, step: 0, elapsed: 0, hitGroups: new Set(), liveMelee: new Map() });
    initialize(v, 'set_attack');
    return 0;
  });
  const ownerOf = (v: Vars) => players.has(v) ? v : entities.get(num(v, 'player_id')) ?? main;
  vm.setBuiltin('random_func', ([index, high, floored]) => {
    const sample = previewRandom(num(ownerOf(vm.instanceVars), 'id'), frame, Math.trunc(toNum(index)));
    const value = sample * toNum(high);
    return gmlBool(floored) ? Math.floor(value) : value;
  });
  vm.setBuiltin('attack_end', () => {
    attacks.get(ownerOf(vm.instanceVars))?.hitGroups.clear();
    return 0;
  });
  const gridKey = (a: GmlValue[]) => [ownerOf(vm.instanceVars).get('id'), ...a.slice(0, 3)].join(':');
  vm.setBuiltin('set_num_hitboxes', ([atk, count]) => {
    counts.set([ownerOf(vm.instanceVars).get('id'), atk].join(':'), Math.max(0, Math.trunc(toNum(count))));
    return 0;
  });
  vm.setBuiltin('set_hitbox_value', a => { overrides.set(gridKey(a), a[3]); return 0; });
  const lookup = (atk: GmlValue) => players.get(ownerOf(vm.instanceVars))?.find(m => m.atkId === atk);
  // Copy on write so edits stay local to a player and to this replay.
  const windowFields: Record<number, keyof AttackWindow> = {
    [AG.AG_WINDOW_TYPE]: 'windowType', [AG.AG_WINDOW_LENGTH]: 'length',
    [AG.AG_WINDOW_HSPEED]: 'hspeed', [AG.AG_WINDOW_VSPEED]: 'vspeed',
    [AG.AG_WINDOW_HSPEED_TYPE]: 'hspeedType', [AG.AG_WINDOW_VSPEED_TYPE]: 'vspeedType',
    [AG.AG_WINDOW_HAS_CUSTOM_FRICTION]: 'hasCustomFriction',
    [AG.AG_WINDOW_CUSTOM_AIR_FRICTION]: 'customAirFriction',
    [AG.AG_WINDOW_CUSTOM_GROUND_FRICTION]: 'customGroundFriction',
    [AG.AG_WINDOW_CUSTOM_GRAVITY]: 'customGravity', [AG.AG_WINDOW_HAS_WHIFFLAG]: 'hasWhifflag',
    [AG.AG_WINDOW_ANIM_FRAMES]: 'animFrames', [AG.AG_WINDOW_ANIM_FRAME_START]: 'animStart',
    [AG.AG_WINDOW_GOTO]: 'gotoWindow',
  };
  const editedWindows = new Map<Vars, Map<AttackWindow, AttackWindow>>();
  const liveWindow = (v: Vars, w: AttackWindow) => editedWindows.get(v)?.get(w) ?? w;
  function editWindow([atk, i, key, value]: GmlValue[], reset: boolean) {
    const v = ownerOf(vm.instanceVars);
    const base = lookup(atk)?.windows.find(w => w.index === i);
    const field = windowFields[toNum(key)];
    if (!base || !field || opts.linear) return 0;
    const edits = editedWindows.get(v) ?? new Map<AttackWindow, AttackWindow>();
    editedWindows.set(v, edits);
    const val = field === 'hasCustomFriction' || field === 'hasWhifflag' ? gmlBool(value) : toNum(value);
    const w = { ...liveWindow(v, base), [field]: reset ? base[field] : val };
    w.length = Math.max(1, Math.min(600, Math.trunc(w.length)));
    w.whiffLength = w.hasWhifflag ? Math.ceil(w.length * 1.5) : w.length;
    edits.set(base, w);
    return 0;
  }
  vm.setBuiltin('set_window_value', a => editWindow(a, false));
  vm.setBuiltin('reset_window_value', a => editWindow(a, true));
  vm.setBuiltin('get_window_value', ([atk, i, key]) => {
    const base = lookup(atk)?.windows.find(w => w.index === i);
    const field = windowFields[toNum(key)];
    if (!base || !field) return 0;
    const w = liveWindow(ownerOf(vm.instanceVars), base);
    if (field === 'hasWhifflag') return Number(!!opts.whiff && w.hasWhifflag);
    return toNum(w[field]);
  });
  const attackEdits = new Map<string, number>();
  const attackKey = (v: Vars, atk: GmlValue, key: GmlValue) => [v.get('id'), atk, key].join(':');
  const attackValue = (v: Vars, m: MoveData, key: number) => {
    const edit = attackEdits.get(attackKey(v, m.atkId, key));
    if (edit !== undefined) return edit;
    if (key === AG.AG_USES_CUSTOM_GRAVITY) return Number(!!m.usesCustomGravity);
    if (key === AG.AG_OFF_LEDGE) return Number(m.offLedge);
    if (key === AG.AG_CATEGORY) return m.agCategory;
    if (key === AG.AG_NUM_WINDOWS) return m.windows.length - m.branchWindowCount;
    return 0;
  };
  vm.setBuiltin('set_attack_value', ([atk, key, value]) => {
    if (!opts.linear) attackEdits.set(attackKey(ownerOf(vm.instanceVars), atk, key), toNum(value));
    return 0;
  });
  vm.setBuiltin('reset_attack_value', ([atk, key]) => {
    attackEdits.delete(attackKey(ownerOf(vm.instanceVars), atk, key));
    return 0;
  });
  vm.setBuiltin('get_attack_value', ([atk, key]) => {
    const m = lookup(atk);
    return m ? attackValue(ownerOf(vm.instanceVars), m, toNum(key)) : 0;
  });
  vm.setBuiltin('get_gameplay_time', () => MATCH_START_FRAME + frame);
  vm.setBuiltin('window_time_is', ([time]) => Number(num(vm.instanceVars, 'window_timer') === toNum(time) && !num(vm.instanceVars, 'hitpause')));
  vm.setBuiltin('set_state', ([state]) => {
    const v = vm.instanceVars;
    const command = attacks.get(v);
    if (!opts.linear && command && state !== C.PS_ATTACK_GROUND && state !== C.PS_ATTACK_AIR) {
      command.end = true;
    }
    v.set('state', state);
    return 0;
  });
  vm.setBuiltin('get_hitbox_value', a => {
    const h = lookup(a[0])?.hitboxes.find(h => h.index === a[1]);
    return overrides.get(gridKey(a)) ?? (h ? ({
      [HG.HG_WINDOW]: h.window, [HG.HG_WINDOW_CREATION_FRAME]: h.creationFrame,
      [HG.HG_HITBOX_GROUP]: h.group, [HG.HG_PRIORITY]: h.priority,
      [HG.HG_DAMAGE]: h.damage, [HG.HG_PROJECTILE_HSPEED]: h.projectile?.hspeed,
      [HG.HG_PROJECTILE_VSPEED]: h.projectile?.vspeed, [HG.HG_LIFETIME]: h.lifetime,
      [HG.HG_PROJECTILE_GROUND_BEHAVIOR]: h.projectile?.groundBehavior
    })[toNum(a[2])] : 0) ?? 0;
  });
  // Finite stage floor at Y = 0 spanning [floorLeft, floorRight]. Disabling it
  // must also disable scripted collision checks and article landings.
  vm.setBuiltin('ground_at_pos', ([x, y]) => Number(onFloor(toNum(x), toNum(y))));
  vm.setBuiltin('position_meeting', ([x, y, obj]) => {
    const name = spriteKey(obj);
    return Number(!!name && /^(par_block|solid_32_obj|par_solid)$/.test(name) && onFloor(toNum(x), toNum(y)));
  });
  vm.setBuiltin('place_meeting', ([x, y, obj]) => {
    if (typeof obj === 'number' && entities.has(obj)) return 0;
    if (obj === 'pHitBox' || obj === 'oPlayer') return 0;
    return Number(onFloor(toNum(x), toNum(y)) && num(vm.instanceVars, 'vsp') >= 0);
  });
  vm.setBuiltin('get_stage_data', ([k]) => toNum(k));
  // Charging can create a short-lived hitbox every frame. Limit concurrent
  // instances separately from the total number of records in a replay.
  let spawnCount = 0;
  function strongScale(owner: Vars, m: MoveData) {
    const isStrong = m.chargeWindow !== null || attackValue(owner, m, AG.AG_STRONG_CHARGE_WINDOW) > 0;
    const sc = isStrong ? Math.min(60, Math.max(0, num(owner, 'strong_charge'))) : 0;
    const ratio = sc / 60;
    return {
      active: sc > 0,
      dmg: 1 + 0.6 * ratio,
      kb: 1 + 0.25 * ratio,
    };
  }
  function resolveMeleeBox(owner: Vars, m: MoveData, base: HitboxData, grid: string): HitboxData {
    const read = (key: number, fallback: number) =>
      toNum(overrides.get([grid, base.index, key].join(':')), fallback);
    const scale = strongScale(owner, m);
    const x = read(HG.HG_HITBOX_X, base.x);
    const y = read(HG.HG_HITBOX_Y, base.y);
    const w = read(HG.HG_WIDTH, base.w);
    const h = read(HG.HG_HEIGHT, base.h);
    const rawDmg = read(HG.HG_DAMAGE, base.damage);
    const rawBkb = read(HG.HG_BASE_KNOCKBACK, base.bkb);
    const rawKbs = read(HG.HG_KNOCKBACK_SCALING, base.kbs);
    const damage = scale.active ? Math.round(rawDmg * scale.dmg) : rawDmg;
    const bkb = scale.active ? Math.round(rawBkb * scale.kb * 100) / 100 : rawBkb;
    const kbs = scale.active ? Math.round(rawKbs * scale.kb * 100) / 100 : rawKbs;
    return {
      ...base,
      x, y, w, h,
      xMin: x - w / 2, xMax: x + w / 2, yTop: y - h / 2, yBot: y + h / 2,
      damage, bkb, kbs,
      angle: read(HG.HG_ANGLE, base.angle),
      lifetime: read(HG.HG_LIFETIME, base.lifetime),
      shape: read(HG.HG_SHAPE, base.shape),
      priority: read(HG.HG_PRIORITY, base.priority),
      group: read(HG.HG_HITBOX_GROUP, base.group),
    };
  }
  function spawn(owner: Vars, m: MoveData, base: HitboxData, x: number, y: number, nested = false) {
    if (++spawnCount > MAX_FRAMES * 2 || entities.size >= MAX_INSTANCES) { scene.limited = true; return 0; }
    const value = (k: number) => overrides.get([owner.get('id'), m.atkId, base.index, k].join(':'));
    const read = (k: number, d: number) => toNum(value(k), d);
    const scale = strongScale(owner, m);
    const rawDmg = read(HG.HG_DAMAGE, base.damage);
    const rawBkb = read(HG.HG_BASE_KNOCKBACK, base.bkb);
    const rawKbs = read(HG.HG_KNOCKBACK_SCALING, base.kbs);
    const h = {
      ...base, x, y,
      damage: scale.active ? Math.round(rawDmg * scale.dmg) : rawDmg,
      w: read(HG.HG_WIDTH, base.w), h: read(HG.HG_HEIGHT, base.h),
      lifetime: read(HG.HG_LIFETIME, base.lifetime), angle: read(HG.HG_ANGLE, base.angle),
      bkb: scale.active ? Math.round(rawBkb * scale.kb * 100) / 100 : rawBkb,
      kbs: scale.active ? Math.round(rawKbs * scale.kb * 100) / 100 : rawKbs,
    };
    if (!h.projectile) {
      const card = owner === main ? h : partnerCard(owner, m, h);
      for (let i = frame; i < Math.min(frame + h.lifetime, MAX_FRAMES); i++) (scene.melee[i] ??= []).push(card);
      return 0;
    }
    const key = spriteKey(value(HG.HG_PROJECTILE_SPRITE));
    const p = h.projectile = {
      ...h.projectile, hspeed: read(HG.HG_PROJECTILE_HSPEED, h.projectile.hspeed),
      vspeed: read(HG.HG_PROJECTILE_VSPEED, h.projectile.vspeed), gravity: read(HG.HG_PROJECTILE_GRAVITY, h.projectile.gravity),
      groundBehavior: read(HG.HG_PROJECTILE_GROUND_BEHAVIOR, h.projectile.groundBehavior)
    };
    if (key && mod.sprites[key]) { p.sprite = mod.sprites[key]; p.spriteName = key; p.spriteOffset = mod.offsets[key] ?? null; }
    const v = entity('pHitBox', x, y, owner);
    assign(v, {
      attack: m.atkId, hbox_num: h.index, hsp: p.hspeed, vsp: p.vspeed, grav: p.gravity, length: h.lifetime,
      free: 1, orig_spr_dir: 1, type: 2, hitbox_type: 2, owner: owner.get('id'), orig_player_id: owner.get('id'),
      player: owner.get('player'), orig_player: owner.get('player'), proj_angle: 0,
      kb_angle: h.angle, kb_value: h.bkb, kb_scale: h.kbs,
      image_xscale: h.w / 200, image_yscale: h.h / 200,
      grounds: p.groundBehavior, old_vsp: p.vspeed, image_number: p.sprite?.frames ?? 1,
    });
    const shot = { start: frame, hitbox: owner === main ? h : partnerCard(owner, m, h), points: [] };
    scene.shots.push(shot);
    bullets.set(v, shot);
    if (!nested) run(v, 'hitbox_init');
    else {
      try { initialize(v, 'hitbox_init'); } catch { /* ignore cosmetic init errors */ }
    }
    return v.get('id');
  }
  vm.setBuiltin('create_hitbox', ([atk, i, x, y]) => {
    const m = lookup(atk);
    const h = m?.hitboxes.find(h => h.index === i);
    return m && h ? spawn(ownerOf(vm.instanceVars), m, h, toNum(x), toNum(y), true) : 0;
  });

  run(main, 'init');
  const activeForm = mod.forms?.find(f => f.moves === mod.moves);
  const trigger = activeForm?.trigger;
  if (trigger?.kind === 'var') main.set(trigger.varName, trigger.value);
  scene.repeat = trial?.kind === 'repeat' && trial.button === 'attack';
  scene.cards = cards;
  // An up-special preview has upward stick input, including steerable recoveries.
  const up = move.atkId === C.AT_USPECIAL || move.atkId === C.AT_USPECIAL_GROUND || move.atkId === C.AT_USPECIAL_2;
  const strongChargeTarget = !opts.linear && move.chargeWindow !== null ? Math.max(0, Math.round(opts.strongCharge ?? 0)) : 0;
  let strongChargeHeld = 0;
  let strongChargeHolding = false;
  let strongChargeReleased = false;
  assign(main, {
    state: air ? C.PS_ATTACK_AIR : C.PS_ATTACK_GROUND, free: Number(air), attack: move.atkId,
    window: 1, window_timer: 0, joy_pad_idle: Number(!up), joy_dir: up ? 90 : 0, up_down: Number(up),
    strong_charge: 0, strong_flashing: 0, smash_charging: 0, strong_down: 0, strong_pressed: 0, strong_released: 0,
  });
  function applyInput() {
    const holdingStrong = strongChargeTarget > 0 && !strongChargeReleased;
    const wasStrongDown = !!num(main, 'strong_down');
    main.set('strong_pressed', Number(holdingStrong && frame === 0));
    main.set('strong_released', Number(wasStrongDown && !holdingStrong));
    main.set('strong_down', Number(holdingStrong));
    for (const button of buttons) {
      const wasDown = !!num(main, button + '_down');
      const held = button === 'shield' ? opts.shield :
        (button === 'attack' || button === 'special') && frame < (opts.hold ?? 0)
        || (button === 'attack' && holdingStrong);
      const down = isDown(trial, button, frame);
      const pressed = (down && !isDown(trial, button, frame - 1)) || (button === 'shield' && !!opts.shield && frame === 0);
      main.set(button + '_pressed', Number(pressed));
      main.set(button + '_released', Number(wasDown && !held && !down));
      main.set(button + '_down', Number(!!held || down));
    }
  }
  vm.setBuiltin('window_goto', ([target]) => {
    assign(vm.instanceVars, { window: toNum(target), window_timer: 0 });
    return 0;
  });
  applyInput();
  run(main, 'update');
  run(main, 'set_attack');
  attacks.set(main, { move, start: 0, step: 0, elapsed: 0, hitGroups: new Set(), liveMelee: new Map() });
  let dx = 0, dy = 0;
  const hold = trial?.kind === 'hold' && (trial.button === 'special' || trial.button === 'attack') ? trial.duration : opts.hold ?? 0;
  for (; frame < MAX_FRAMES; frame++) {
    // The input timeline keeps advancing even after the owner's recovery.
    if (frame > 0) applyInput();
    const layers = scene.layers[frame] = [] as Layer[];
    // Update in creation order. An idle helper can react to its owner's
    // input and start an attack from its own update script.
    for (const v of players.keys()) {
      if (v.get('destroyed')) { attacks.delete(v); continue; }
      const idle = v !== main && !attacks.has(v);
      if (idle) {
        v.set('game_time', MATCH_START_FRAME + frame);
        run(v, 'update');
      }
      const command = attacks.get(v);
      if (!command) continue;
      const { move: m, start } = command;
      const whiff = !!opts.whiff;
      // Each actor owns a window and a local clock. A hold or a resized
      // window must not spill into the next window of the parsed timeline.
      const canEnter = (index: number) => {
        const candidate = m.windows[index];
        if (!candidate || command.end) return false;
        if (command.explicitStep === index) return true;
        const limit = attackEdits.get(attackKey(v, m.atkId, AG.AG_NUM_WINDOWS));
        return limit === undefined ? !candidate.isBranch : candidate.index <= limit;
      };
      if (!opts.linear && frame === start && num(v, 'window') > 1) {
        const entry = m.windows.findIndex(w => w.index === num(v, 'window'));
        if (entry >= 0) command.step = command.explicitStep = entry;
      }
      if (!canEnter(command.step) || v.get('destroyed')) {
        attacks.delete(v);
        const airborne = !!num(v, 'free');
        v.set('state', airborne ? C.PS_IDLE_AIR : C.PS_IDLE);
        if (v === main) {
          const restId = airborne ? 'move_pratfall' : 'move_idle';
          scene.restPose = mod.moves.find(m => m.id === restId) ?? mod.moves.find(m => m.id === 'move_idle');
        }
        continue;
      }
      const base = m.windows[command.step];
      const entryWindow = liveWindow(v, base);
      const timer = command.elapsed + 1;
      const first = timer === 1;
      const baseStart = whiff ? base.whiffStartFrame : base.startFrame;
      const baseLength = whiff ? base.whiffLength : base.length;
      const age = baseStart + command.elapsed;
      assign(v, {
        attack: m.atkId, window: base.index, window_timer: timer, window_end: whiff ? entryWindow.whiffLength : entryWindow.length,
        window_last: attackValue(v, m, AG.AG_NUM_WINDOWS),
        state_timer: frame - start + 1, game_time: MATCH_START_FRAME + frame,
      });
      const stats = m.movementStats ?? mod.stats;
      const airborne = !!num(v, 'free');
      const vx = num(v, 'hsp'), vy = num(v, 'vsp');
      const speed = windowVelocity(entryWindow, first, airborne, frame > start, vx, vy, {
        gravitySpeed: toNum(v.get('gravity_speed'), stats.gravitySpeed ?? 0.5),
        maxFall: toNum(v.get('max_fall'), stats.maxFall ?? Infinity),
        airFriction: toNum(v.get('air_friction'), stats.airFriction ?? 0),
        groundFriction: toNum(v.get('ground_friction'), stats.groundFriction ?? 0),
      }, !!attackValue(v, m, AG.AG_USES_CUSTOM_GRAVITY), num(v, 'spr_dir') || 1);
      assign(v, speed);
      if (v === main) {
        v.set('smash_charging', Number(strongChargeHolding));
        if (strongChargeHolding && strongChargeHeld > 0) {
          const fast = num(v, 'strong_charge') >= 60 || strongChargeHeld > 60;
          const period = fast ? 2 : 4;
          v.set('strong_flashing', Number(Math.floor((strongChargeHeld - 1) / period) % 2 === 0));
        } else {
          v.set('strong_flashing', 0);
        }
      }
      if (frame > start) {
        const invTime = Math.max(0, Math.trunc(num(v, 'invincible_time')) - 1);
        v.set('invincible_time', invTime);
        v.set('invincible', invTime > 0 ? 1 : 0);
      }
      if (!idle && (frame || v !== main)) run(v, 'update');
      run(v, 'attack_update');
      if (v === main) {
        scene.strongFlashing![frame] = gmlBool(v.get('strong_flashing'));
        scene.strongCharge![frame] = Math.max(0, Math.round(num(v, 'strong_charge')));
      }
      // The launch has already happened. Resetting a charged speed here
      // restores the grid for future entries without undoing that launch.
      const w = liveWindow(v, base);
      const duration = whiff ? w.whiffLength : w.length;
      const curSprIdx = windowSpriteFrame(w, command.elapsed, duration);
      if (v === main) {
        const hasSuper = gmlBool(v.get('super_armor')) || w.invincibility === 3;
        const softVal = Math.max(0, num(v, 'soft_armor'));
        const hasSoft = !hasSuper && (softVal > 0 || w.invincibility === 4);
        scene.armorState![frame] = hasSuper ? 2 : hasSoft ? 1 : 0;
        scene.softArmorValue![frame] = hasSoft ? Math.round(softVal) : 0;
        const hasFullInvul = gmlBool(v.get('invincible')) || w.invincibility === 1;
        const hasProjInvul = !hasFullInvul && w.invincibility === 2;
        scene.invincibilityState![frame] = hasFullInvul ? 1 : hasProjInvul ? 2 : 0;
        scene.sourceFrames.push(baseStart + Math.min(command.elapsed, baseLength - 1));
        scene.spriteFrames.push(curSprIdx);
      }
      const x = num(v, 'x'), y = num(v, 'y');
      // Keep all boxes visible, but simulate just one contact per melee group.
      // Ungrouped (-1) boxes get independent entries. Ties prefer the lower index.
      const contacts = new Map<number | HitboxData, HitboxData>();
      const grid = [v.get('id'), m.atkId].join(':');
      for (const h of m.hitboxes) {
        const s = whiff ? h.whiffStartFrame : h.startFrame;
        const startsHere = s === age && (h.window ? h.window === w.index : command.elapsed < baseLength);
        if (h.projectile) {
          // A charge/release script may retime the salvo or change its size.
          // Keep overrides local to the issuing player and attack grid.
          if (h.index > (counts.get(grid) ?? Infinity)) continue;
          const win = overrides.get([grid, h.index, HG.HG_WINDOW].join(':'));
          const creation = overrides.get([grid, h.index, HG.HG_WINDOW_CREATION_FRAME].join(':'));
          if (h.dynamicOnly && win === undefined) continue;
          const due = win === undefined && creation === undefined
            ? startsHere
            : w.index === toNum(win, h.window ?? -1) && timer === toNum(creation, h.creationFrame) + 1;
          if (due) spawn(v, m, h, x + h.x, y + h.y);
          continue;
        }
        const e = whiff ? h.whiffEndFrame : h.endFrame;
        if (h.dynamicOnly || h.index > (counts.get(grid) ?? Infinity)) continue;
        if (startsHere && e !== null) {
          const resolved = resolveMeleeBox(v, m, h, grid);
          const lifeOverride = overrides.get([grid, h.index, HG.HG_LIFETIME].join(':'));
          const until = lifeOverride !== undefined
            ? frame + Math.max(1, Math.round(toNum(lifeOverride, h.lifetime))) - 1
            : frame + e - age;
          command.liveMelee.set(h, { until, box: resolved });
          if (v === main) {
            const cardIdx = cards.findIndex(c => !c.sourcePlayer && c.index === h.index);
            if (cardIdx >= 0) cards[cardIdx] = resolved;
          }
        }
        if (!whiff && startsHere) {
          const live = command.liveMelee.get(h);
          const resolved = live ? live.box : resolveMeleeBox(v, m, h, grid);
          const group = resolved.group;
          const priority = resolved.priority;
          const key = group === -1 ? h : group;
          const prev = contacts.get(key);
          if (!command.hitGroups.has(group) && (!prev || priority > prev.priority ||
              (priority === prev.priority && h.index < prev.index))) {
            contacts.set(key, resolved);
          }
        }
        const live = command.liveMelee.get(h);
        if (live && live.until >= frame) {
          if (v === main) (scene.ownerMelee[frame] ??= []).push(live.box);
          else (scene.melee[frame] ??= []).push({ ...partnerCard(v, m, live.box), x: x + live.box.x, y: y + live.box.y });
        }
      }
      for (const h of contacts.values()) {
        if (h.group !== -1) command.hitGroups.add(h.group);
        triggerMeleeHit(v, m, h, x + h.x, y + h.y);
      }
      if (v === main) {
        const sprKey = m.sprite?.key ?? '';
        assign(v, {
          image_index: curSprIdx,
          image_number: m.sprite?.frames ?? 1,
          sprite_index: sprKey ? { __roaRef: 'sprite', name: sprKey } : 0,
        });
        runDraw(v, 'pre_draw', layers, sprKey);
        runDraw(v, 'post_draw', layers, sprKey);
      } else if (m.sprite && v.get('visible')) {
        layers.push({ x, y, sprite: m.sprite, index: curSprIdx, offset: m.spriteOffset, kind: 'partner' });
      }
      const stationary = v === main && !opts.movement;
      // Even with displacement hidden, landing and loop decisions need the
      // accumulated position. Keep script draw coordinates anchored in this mode.
      const px = stationary ? dx + x : x, py = stationary ? dy + y : y;
      const step = moveFeet(px, py, num(v, 'hsp'), num(v, 'vsp'), !!num(v, 'free'),
        !!attackValue(v, m, AG.AG_OFF_LEDGE), floor, floorLeft, floorRight);
      if (v === main) {
        scene.distance += Math.hypot(step.x - dx, step.y - dy);
        dx = step.x;
        dy = step.y;
      }
      assign(v, step);
      if (stationary) assign(v, { x: 0, y: 0 });

      const target = num(v, 'window');
      const jump = !opts.linear && target !== w.index ? m.windows.findIndex(n => n.index === target) : -1;
      const elapsed = opts.linear ? timer : Math.max(0, Math.trunc(num(v, 'window_timer')));
      const landAdvance = !opts.linear && !step.free && (w.windowType === 8 || w.windowType === 10);
      const chargeWin = v === main ? (attackValue(v, m, AG.AG_STRONG_CHARGE_WINDOW) || (m.chargeWindow ?? 0)) : 0;
      const chargeHoldElapsed = Math.max(0, duration - 2);
      const shouldStrongHold = v === main && !opts.linear && jump < 0 && !landAdvance
        && chargeWin > 0 && w.index === chargeWin
        && strongChargeTarget > 0 && command.elapsed === chargeHoldElapsed && strongChargeHeld < strongChargeTarget;
      if (shouldStrongHold) {
        strongChargeHolding = true;
        strongChargeHeld++;
        v.set('strong_charge', Math.min(60, num(v, 'strong_charge') + 1));
        command.elapsed = chargeHoldElapsed;
      } else {
        if (v === main && strongChargeHolding) {
          strongChargeHolding = false;
          strongChargeReleased = true;
        }
        if (jump >= 0) {
          // Explicit script jumps may target extra windows even with the
          // optional linear branch preview disabled.
          command.step = command.explicitStep = jump;
          command.elapsed = 0;
        } else if (landAdvance || elapsed >= duration) {
          const loop = !opts.linear && !landAdvance &&
            ((w.windowType === 9 && frame + 1 < hold) || (w.windowType === 10 && !!step.free));
          const goto = !opts.linear && w.gotoWindow ? m.windows.findIndex(n => n.index === w.gotoWindow) : -1;
          if (!loop) {
            if (goto >= 0) command.step = command.explicitStep = goto;
            else command.step++;
          }
          command.elapsed = 0;
        } else {
          command.elapsed = elapsed;
        }
      }
      // Only the end of the final executed window starts the independent tail.
      if (v === main) scene.action = frame + (canEnter(command.step) ? 2 : 1);
    }
    if (layers.some(l => l.kind === 'partner')) scene.partnerActive = true;
    scene.positions.push(opts.movement ? { dx, dy } : { dx: 0, dy: 0 });
    for (const [v, key] of [...articles]) {
      if (v.get('destroyed')) { articles.delete(v); continue; }
      const preSpr = mod.sprites[spriteKey(v.get('sprite_index')) ?? ''];
      if (preSpr) v.set('image_number', preSpr.frames);
      run(v, key + '_update');
      const sprite = mod.sprites[spriteKey(v.get('sprite_index')) ?? ''];
      if (sprite) v.set('image_number', sprite.frames);
      const x = num(v, 'x'), y = num(v, 'y');
      if (sprite && v.get('visible') && !v.get('destroyed')) {
        const rawIdx = Math.floor(num(v, 'image_index'));
        const idx = ((rawIdx % sprite.frames) + sprite.frames) % sprite.frames;
        const dir = num(v, 'spr_dir') < 0 ? -1 : 1;
        layers.push({
          sprite,
          index: idx,
          x,
          y,
          offset: mod.offsets[sprite.key],
          scaleX: toNum(v.get('image_xscale'), 1) * dir,
          scaleY: toNum(v.get('image_yscale'), 1),
          angle: num(v, 'image_angle'),
          alpha: toNum(v.get('image_alpha'), 1),
          behind: num(v, 'depth') > 0,
          applyPalette: Boolean(v.get('uses_shader')),
          kind: 'article',
        });
      }
      const nextX = x + num(v, 'hsp');
      const next = y + num(v, 'vsp');
      assign(v, { x: nextX, y: next });
      const canGround = Boolean(v.get('can_be_grounded')) || (v.has('ignores_walls') && !gmlBool(v.get('ignores_walls')));
      if (canGround) {
        if (floor && nextX >= floorLeft && nextX <= floorRight && next >= 0 && num(v, 'vsp') >= 0) {
          assign(v, { free: 0, y: 0, vsp: 0 });
        } else {
          v.set('free', 1);
        }
      }
    }
    let visibleShot = false;
    for (const [v, shot] of [...bullets]) {
      const age = frame - shot.start;
      if (age >= num(v, 'length') || v.get('destroyed')) { v.set('destroyed', 1); bullets.delete(v); continue; }
      v.set('hitbox_timer', age);
      const wasGrounded = !num(v, 'free');
      const p = shot.hitbox.projectile!;
      // create_hitbox callers may override the grid velocity before the first update.
      if (!shot.points.length) {
        p.hspeed = num(v, 'hsp');
        p.vspeed = num(v, 'vsp');
        p.gravity = num(v, 'grav');
      }
      run(v, 'hitbox_update');
      if (v.get('destroyed')) { bullets.delete(v); continue; }
      const x = num(v, 'x'), y = num(v, 'y');
      const vx = num(v, 'hsp'), vy = num(v, 'vsp');
      const gravity = num(v, 'grav');
      const spriteAngle = num(v, 'proj_angle'), facing = num(v, 'spr_dir') < 0 ? -1 : 1;
      // pHitBox uses image scales for its 200px collision mask, not its artwork.
      const w = Math.abs(num(v, 'image_xscale')) * 200, h = Math.abs(num(v, 'image_yscale')) * 200;
      const angle = num(v, 'kb_angle'), bkb = num(v, 'kb_value'), kbs = num(v, 'kb_scale');
      let hitbox = shot.points.at(-1)?.hitbox ?? shot.hitbox;
      if (w !== hitbox.w || h !== hitbox.h || angle !== hitbox.angle || bkb !== hitbox.bkb || kbs !== hitbox.kbs) {
        hitbox = { ...shot.hitbox, w, h, angle, bkb, kbs,
          xMin: shot.hitbox.x - w / 2, xMax: shot.hitbox.x + w / 2,
          yTop: shot.hitbox.y - h / 2, yBot: shot.hitbox.y + h / 2 };
      }
      const beyondLeft = x + w / 2 < leftBound, beyondRight = x - w / 2 > rightBound;
      const above = y + h / 2 < TOP_BOUND, below = y - h / 2 > BOTTOM_BOUND;
      if ((beyondLeft || beyondRight || above || below) &&
          !(p.sprite && spriteInBounds(p.sprite, p.spriteOffset, x, y, spriteAngle, facing, 1, leftBound, rightBound))) {
        // Preserve incoming spawns, lobbed shots and scripted return paths.
        const escaping = (beyondLeft && vx <= 0) || (beyondRight && vx >= 0)
          || (above && vy <= 0 && gravity <= 0) || (below && vy >= 0 && gravity >= 0);
        if (escaping && !scripts.hitbox_update) {
          v.set('destroyed', 1);
          bullets.delete(v);
          continue;
        }
        if (!outsideSince.has(shot)) outsideSince.set(shot, shot.points.length);
      } else {
        outsideSince.delete(shot);
        visibleShot = true;
      }
      const anim = Math.floor(toNum(v.get('image_index'), age * (p.animSpeed || 0.2))) % Math.max(1, p.sprite?.frames ?? 1);
      shot.points.push({ x, y, anim, spriteAngle, facing, hitbox });
      const nextX = x + vx;
      let nextY = y + vy;
      let nextVsp = vy + gravity;
      let nextFree = 1;
      const grounds = num(v, 'grounds');
      const hitOrOnFloor = grounds !== 1 && floor && nextX >= floorLeft && nextX <= floorRight
        && y <= 0 && nextY >= 0 && (vy > 0 || (wasGrounded && vy >= 0));
      if (hitOrOnFloor) {
        nextY = 0;
        const bounce = grounds === 2 && vy > 0;
        nextVsp = bounce ? -vy : 0;
        nextFree = bounce ? 1 : 0;
      }
      const fric = nextFree ? p.airFriction : p.groundFriction;
      assign(v, {
        x: nextX,
        y: nextY,
        hsp: Math.sign(vx) * Math.max(0, Math.abs(vx) - fric),
        old_vsp: vy,
        vsp: nextVsp,
        free: nextFree,
      });
    }
    let hasRunningFx = false;
    for (let i = activeEffects.length - 1; i >= 0; i--) {
      const fx = activeEffects[i];
      const fxAge = frame - fx.start;
      const fxLen = Math.max(1, Math.round(toNum(fx.vars.get('hit_length'), fx.length)));
      if (fxAge < 0 || fxAge >= fxLen || fx.vars.get('destroyed')) {
        if (fxAge >= fxLen || fx.vars.get('destroyed')) {
          fx.vars.set('destroyed', 1);
          activeEffects.splice(i, 1);
        }
        continue;
      }
      const idx = Math.min(fx.sprite.frames - 1, Math.floor((fxAge / fxLen) * fx.sprite.frames));
      const dir = num(fx.vars, 'spr_dir') || 1;
      const sx = toNum(fx.vars.get('image_xscale'), 1) * dir;
      const sy = toNum(fx.vars.get('image_yscale'), 1);
      const x = num(fx.vars, 'x'), y = num(fx.vars, 'y'), angle = num(fx.vars, 'draw_angle');
      const offset = mod.offsets[fx.sprite.key];
      // Trails spawned by offstage scripts must not prolong the preview.
      if (!spriteInBounds(fx.sprite, offset, x, y, angle, sx, sy, leftBound, rightBound)) continue;
      hasRunningFx = true;
      layers.push({
        sprite: fx.sprite,
        index: idx,
        x, y, angle,
        offset: offset ?? [fx.sprite.frameW / 2, fx.sprite.frameH / 2],
        scaleX: sx,
        scaleY: sy,
        alpha: toNum(fx.vars.get('alpha'), 1),
        behind: num(fx.vars, 'depth') > 0,
        applyPalette: false,
        kind: 'fx',
      });
    }
    for (const [id, v] of entities) {
      if (v.get('destroyed') && v !== virtualTarget && v !== virtualHitbox && !players.has(v)) entities.delete(id);
    }
    const keepFxTail = hasRunningFx && frame < scene.action + 45;
    const hasContent = frame < scene.action || visibleShot || attacks.size || keepFxTail
      || scene.melee[frame]?.length || layers.some(l => l.kind === 'partner' || l.kind === 'article');
    if (hasContent) scene.duration = frame + 1;
    else if (!bullets.size) break;
    if (frame + 1 >= scene.action && !bullets.size && !articles.size && !keepFxTail && attacks.size <= 1 && attacks.has(main)) break;
    if (frame + 1 >= scene.action && !bullets.size && !attacks.size && frame >= scene.action + 119) {
      scene.limited = true;
      break;
    }
  }
  scene.action = scene.sourceFrames.length;
  for (const [shot, length] of outsideSince) shot.points.length = length;
  scene.layers.length = scene.positions.length = scene.duration;
  if (scene.strongFlashing) scene.strongFlashing.length = scene.duration;
  if (scene.strongCharge) scene.strongCharge.length = scene.duration;
  if (scene.armorState) scene.armorState.length = scene.duration;
  if (scene.softArmorValue) scene.softArmorValue.length = scene.duration;
  if (scene.invincibilityState) scene.invincibilityState.length = scene.duration;
  if (scene.duration === MAX_FRAMES) scene.limited = true;
  scene.hasPartner = players.size > 1;
  scene.canFollowUp = scene.hasPartner || Object.values(scripts).some(code => code.includes('oPlayer'));
  scene.canHold = readHoldInput
    || move.windows.some(w => w.windowType === 9)
    || opts.hold !== undefined
    || trial?.kind === 'hold';
  scene.partnerActive = !!scene.partnerActive || linked.size > 0;
  scene.hasExtras = linked.size > 0 || scene.layers.some(row => row.some(l => l.kind === 'partner' || l.kind === 'article'));
  const maxDamage = cards.length ? Math.max(...cards.map(c => c.damage)) : move.maxDamage;
  return { ...move, maxDamage, scene, hasProjectile: move.hasProjectile || scene.shots.length > 0 };
}

// Filtering is a projection of the same recorded timeline. It never reruns scripts.
export function focusScene(move: MoveData, focus?: 'main' | 'extra'): MoveData {
  const s = move.scene;
  if (!s?.hasExtras || !focus) return move;
  const main = focus === 'main';
  const keep = (h: HitboxData) => main ? !h.sourcePlayer : !!h.sourcePlayer;
  const base = move.hitboxes.filter(h => !s.cards?.some(c => c.index === h.index && c.sourcePlayer));
  return {
    ...move, hitboxes: main ? base : [], scene: {
      ...s, focus,
      layers: s.layers.map(row => row.filter(l => {
        const isExtra = l.kind === 'partner' || l.kind === 'article';
        return main ? !isExtra : isExtra;
      })),
      shots: s.shots.filter(shot => keep(shot.hitbox)),
      ownerMelee: main ? s.ownerMelee : [],
      melee: s.melee.map(row => row.filter(keep)),
      cards: s.cards?.filter(keep)
    }
  };
}
