import { toNum, type GmlValue } from '../gml/evaluator';
import { HG_CONSTANTS as HG, AG_CONSTANTS as AG, ALL_ROA_CONSTANTS as C } from '../roaConstants';
import type { AttackWindow, HitboxData, MoveData } from '../types';
import { type SimContext, type Vars, type Command, MAX_INSTANCES, MAX_FRAMES, num, assign } from './context';
import type { Effects } from './effects';
import type { AttackGrid } from './grid';
import type { SpawnProjectile } from './projectiles';

function hitboxIntersectsRect(
  hx: number,
  hy: number,
  hw: number,
  hh: number,
  shape: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
): boolean {
  if (hw <= 0 || hh <= 0) return false;
  const rx = hw / 2;
  const ry = hh / 2;
  if (shape === 1 || shape === 2) {
    return hx + rx >= left && hx - rx <= right && hy + ry >= top && hy - ry <= bottom;
  }
  const closestX = Math.max(left, Math.min(hx, right));
  const closestY = Math.max(top, Math.min(hy, bottom));
  const dx = closestX - hx;
  const dy = closestY - hy;
  return (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1;
}

interface HitboxFrame {
  w: AttackWindow;
  age: number;
  timer: number;
  baseLength: number;
  whiff: boolean;
  x: number;
  y: number;
}

export function createCombat(ctx: SimContext, gridData: AttackGrid, effects: Effects, spawnProjectile: SpawnProjectile) {
  const {
    move, opts, scripts, scene, vm, main, entities, attacks, overrides, cards, partnerCard, borrowedCard,
    hitboxValues, originX, originY, simFloorY, onFloor, run, entity, ownerOf, lookup,
  } = ctx;
  const { attackValue } = gridData;
  const { emitHitboxVisualEffect } = effects;
  const bulletHitDummy = new WeakSet<Vars>();
  const counts = new Map<string, number>();
  const dynamicMelees: Array<{
    vars: Vars;
    owner: Vars;
    move: MoveData;
    base: HitboxData;
    card: HitboxData;
    startFrame: number;
    untilFrame: number;
    hitTriggered: boolean;
  }> = [];
  let virtualTarget: Vars | null = null;
  let virtualHitbox: Vars | null = null;
  const simDummy = opts.dummy ? { ...opts.dummy, x: opts.dummy.x + originX, y: opts.dummy.y + originY } : undefined;

  function intersectsDummy(box: HitboxData, x: number, y: number) {
    const d = simDummy;
    return !!d && hitboxIntersectsRect(x, y, box.w, box.h, box.shape,
      d.x - d.w / 2, d.y - d.h, d.x + d.w / 2, d.y);
  }

  function triggerMeleeHit(attacker: Vars, m: MoveData, h: HitboxData, hx: number, hy: number, emitVisualEffect: boolean) {
    assign(attacker, { has_hit: 1, has_hit_player: 1, was_parried: 0 });
    const dir = num(attacker, 'spr_dir') || 1;
    if (emitVisualEffect) {
      emitHitboxVisualEffect(attacker, m, h, hx, hy, dir, simDummy);
    }
    if (!scripts?.hit_player) return;
    // Use actual dummy feet when present; otherwise approximate a target centered on the hit.
    const targetX = simDummy ? simDummy.x : hx;
    const grounded = simDummy ? onFloor(simDummy.x, simDummy.y) : onFloor(hx, hy + 35);
    const feetY = simDummy ? simDummy.y : (grounded ? simFloorY : hy + 35);
    if (!virtualTarget) {
      virtualTarget = entity('oPlayer', targetX, feetY);
      assign(virtualTarget, {
        player: 2, clone: 0, bubbled: 0, percent: 0, state: C.PS_HITSTUN ?? 0, state_cat: 0, spr_dir: -1,
        char_height: simDummy ? simDummy.h : 64, char_width: simDummy ? simDummy.w : 40, hurt_img: 0,
      });
    }
    assign(virtualTarget, {
      x: targetX, y: feetY, free: Number(!grounded), destroyed: 0,
      last_player_hit_me: num(attacker, 'player') || 1,
    });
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

  vm.setBuiltin('attack_end', () => {
    const cmd = attacks.get(ownerOf(vm.instanceVars));
    cmd?.hitGroups.clear();
    cmd?.hitBoxes.clear();
    return 0;
  });
  const gridKey = (a: GmlValue[]) => [ownerOf(vm.instanceVars).get('id'), ...a.slice(0, 3)].join(':');
  vm.setBuiltin('set_num_hitboxes', ([atk, count]) => {
    counts.set([ownerOf(vm.instanceVars).get('id'), atk].join(':'), Math.max(0, Math.trunc(toNum(count))));
    return 0;
  });
  vm.setBuiltin('set_hitbox_value', a => { overrides.set(gridKey(a), a[3]); return 0; });
  vm.setBuiltin('get_hitbox_value', a => {
    const h = lookup(a[0])?.hitboxes.find(h => h.index === a[1]);
    const key = toNum(a[2]);
    const ov = overrides.get(gridKey(a));
    if (ov !== undefined) return ov;
    if (!h) return 0;
    const known: Record<number, number | undefined> = {
      [HG.HG_HITBOX_TYPE]: h.type,
      [HG.HG_WINDOW]: h.window ?? 0,
      [HG.HG_WINDOW_CREATION_FRAME]: h.creationFrame,
      [HG.HG_LIFETIME]: h.lifetime,
      [HG.HG_HITBOX_X]: h.x,
      [HG.HG_HITBOX_Y]: h.y,
      [HG.HG_WIDTH]: h.w,
      [HG.HG_HEIGHT]: h.h,
      [HG.HG_SHAPE]: h.shape,
      [HG.HG_PRIORITY]: h.priority,
      [HG.HG_DAMAGE]: h.damage,
      [HG.HG_ANGLE]: h.angle,
      [HG.HG_BASE_KNOCKBACK]: h.bkb,
      [HG.HG_KNOCKBACK_SCALING]: h.kbs,
      [HG.HG_HITBOX_GROUP]: h.group,
      [HG.HG_VISUAL_EFFECT]: h.visualEffect,
      [HG.HG_VISUAL_EFFECT_X_OFFSET]: h.visualEffectXOffset,
      [HG.HG_VISUAL_EFFECT_Y_OFFSET]: h.visualEffectYOffset,
      [HG.HG_PROJECTILE_HSPEED]: h.projectile?.hspeed,
      [HG.HG_PROJECTILE_VSPEED]: h.projectile?.vspeed,
      [HG.HG_PROJECTILE_GRAVITY]: h.projectile?.gravity,
      [HG.HG_PROJECTILE_WALL_BEHAVIOR]: h.projectile?.wallBehavior,
      [HG.HG_PROJECTILE_GROUND_BEHAVIOR]: h.projectile?.groundBehavior,
      [HG.HG_PROJECTILE_ENEMY_BEHAVIOR]: h.projectile?.enemyBehavior,
    };
    return known[key] ?? h.rawValues?.[key] ?? 0;
  });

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
    const { frame } = ctx.clock;
    if (++spawnCount > MAX_FRAMES * 2 || entities.size >= MAX_INSTANCES) { scene.limited = true; return 0; }
    const { read } = hitboxValues(owner, m, base);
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
      const dir = num(owner, 'spr_dir') || 1;
      const hxOff = read(HG.HG_HITBOX_X, base.x);
      const hyOff = read(HG.HG_HITBOX_Y, base.y);
      const xPos = (x - num(owner, 'x')) + hxOff * dir;
      const yPos = (y - num(owner, 'y')) + hyOff;
      const wx = num(owner, 'x') + xPos;
      const wy = num(owner, 'y') + yPos;
      const life = Math.max(1, Math.round(h.lifetime));
      const hb = entity('pHitBox', wx, wy, owner);
      assign(hb, {
        attack: m.atkId, hbox_num: h.index, type: 1, hitbox_type: 1,
        player: num(owner, 'player') || 1, orig_player: num(owner, 'player') || 1,
        player_id: owner.get('id'), orig_player_id: owner.get('id'),
        x_pos: xPos, y_pos: yPos, damage: h.damage, lifetime: life, hitbox_timer: 0,
        spr_dir: dir, hsp: 0, vsp: 0, destroyed: 0,
      });
      const card = owner !== main ? partnerCard(owner, m, h) : m.atkId !== move.atkId ? borrowedCard(m, h) : h;
      dynamicMelees.push({
        vars: hb, owner, move: m, base, card,
        startFrame: frame, untilFrame: frame + life - 1, hitTriggered: false,
      });
      return hb.get('id');
    }
    return spawnProjectile(owner, m, base, h, nested);
  }
  vm.setBuiltin('create_hitbox', ([atk, i, x, y]) => {
    const m = lookup(atk);
    const h = m?.hitboxes.find(h => h.index === i);
    return m && h ? spawn(ownerOf(vm.instanceVars), m, h, toNum(x), toNum(y), true) : 0;
  });

  function updateHitboxes(v: Vars, command: Command, state: HitboxFrame) {
    const { frame } = ctx.clock;
    const { w, age, timer, baseLength, whiff, x, y } = state;
    const m = command.move;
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
      const live = command.liveMelee.get(h);
      if (live && live.until >= frame) {
        if (v === main) (scene.ownerMelee[frame] ??= []).push(live.box);
        else (scene.melee[frame] ??= []).push({ ...partnerCard(v, m, live.box), x: x - originX + live.box.x, y: y - originY + live.box.y });
        if (!whiff && opts.dummy) {
          const box = live.box;
          const group = box.group;
          const alreadyHit = group !== -1 ? command.hitGroups.has(group) : command.hitBoxes.has(h);
          if (!alreadyHit && intersectsDummy(box, x + box.x, y + box.y)) {
            const key = group === -1 ? h : group;
            const prev = contacts.get(key);
            if (!prev || box.priority > prev.priority || (box.priority === prev.priority && box.index < prev.index)) {
              contacts.set(key, box);
            }
          }
        }
      }
      if (!whiff && !opts.dummy && startsHere) {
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
    }
    for (const [key, h] of contacts.entries()) {
      if (h.group !== -1) command.hitGroups.add(h.group);
      else if (typeof key !== 'number') command.hitBoxes.add(key);
      triggerMeleeHit(v, m, h, x + h.x, y + h.y, Boolean(opts.dummy));
    }
    for (let i = dynamicMelees.length - 1; i >= 0; i--) {
      const entry = dynamicMelees[i];
      if (entry.owner !== v) continue;
      if (entry.vars.get('destroyed') || frame > entry.untilFrame) {
        entry.vars.set('destroyed', 1);
        dynamicMelees.splice(i, 1);
        continue;
      }
      const wx = x + num(entry.vars, 'x_pos');
      const wy = y + num(entry.vars, 'y_pos');
      assign(entry.vars, { x: wx, y: wy, hitbox_timer: frame - entry.startFrame });
      const viewCard = { ...entry.card, x: wx - originX, y: wy - originY };
      (scene.melee[frame] ??= []).push(viewCard);
      if (!whiff && !entry.hitTriggered) {
        const group = entry.card.group;
        const alreadyHit = group !== -1 ? command.hitGroups.has(group) : command.hitBoxes.has(entry.base);
        const hitNow = opts.dummy
          ? !alreadyHit && intersectsDummy(entry.card, wx, wy)
          : !alreadyHit && frame === entry.startFrame;
        if (hitNow) {
          entry.hitTriggered = true;
          if (group !== -1) command.hitGroups.add(group);
          else command.hitBoxes.add(entry.base);
          triggerMeleeHit(v, entry.move, entry.card, wx, wy, Boolean(opts.dummy));
        }
      }
    }
  }

  function checkProjectileHit(v: Vars, hitbox: HitboxData, x: number, y: number, facing: number) {
    if (!opts.whiff && simDummy && !bulletHitDummy.has(v)) {
      if (intersectsDummy(hitbox, x, y)) {
        bulletHitDummy.add(v);
        const projOwner = ownerOf(v);
        const projMove = lookup(v.get('attack')) ?? move;
        emitHitboxVisualEffect(projOwner, projMove, hitbox, x, y, facing, simDummy);
        assign(projOwner, { has_hit: 1, has_hit_player: 1, was_parried: 0 });
        assign(v, { has_hit: 1, has_hit_player: 1 });
        const targetX = simDummy.x;
        const feetY = simDummy.y;
        const grounded = onFloor(targetX, feetY);
        if (!virtualTarget) {
          virtualTarget = entity('oPlayer', targetX, feetY);
          assign(virtualTarget, {
            player: 2, clone: 0, bubbled: 0, percent: 0, state: C.PS_HITSTUN ?? 0, state_cat: 0, spr_dir: -1, hurt_img: 0,
          });
        }
        assign(virtualTarget, {
          x: targetX,
          y: feetY,
          char_height: simDummy.h,
          char_width: simDummy.w,
          free: Number(!grounded),
          destroyed: 0,
          last_player_hit_me: num(projOwner, 'player') || 1,
        });
        assign(projOwner, {
          my_hitboxID: v.get('id'),
          hit_player_obj: virtualTarget.get('id'),
          hit_player: 2,
        });
        if (scripts?.hit_player) {
          run(projOwner, 'hit_player');
        }
        const enemies = Math.trunc(toNum(v.get('enemies'), hitbox.projectile?.enemyBehavior ?? 0));
        if (enemies === 0) {
          v.set('destroyed', 1);
        } else if (enemies === 2) {
          v.set('hsp', -num(v, 'hsp'));
        }
      }
    }
  }

  const isVirtual = (v: Vars) => v === virtualTarget || v === virtualHitbox;
  return { updateHitboxes, checkProjectileHit, isVirtual };
}

export type Combat = ReturnType<typeof createCombat>;
