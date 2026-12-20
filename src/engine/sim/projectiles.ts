import { toNum, type GmlValue } from '../gml/evaluator';
import { HG_CONSTANTS as HG } from '../roaConstants';
import type { HitboxData, MoveData } from '../types';
import {
  type SerializedBullet, type SimContext, type Vars,
  TOP_BOUND, BOTTOM_BOUND, num, assign, spriteKey, spriteInBounds,
} from './context';

function cloneGmlValue(v: GmlValue): GmlValue {
  if (Array.isArray(v)) return v.map(cloneGmlValue);
  if (v && typeof v === 'object') return { ...(v as Record<string, unknown>) } as unknown as GmlValue;
  return v;
}

export function createProjectiles(ctx: SimContext) {
  const {
    mod, move, scripts, scene, main, bullets, outsideSince, partnerCard, borrowedCard, hitboxValues, floor,
    leftBound, rightBound, originX, originY, simFloorLeft, simFloorRight, simFloorY, run, initialize, entity,
  } = ctx;

  function spawnProjectile(owner: Vars, m: MoveData, base: HitboxData, h: HitboxData, nested: boolean) {
    if (!h.projectile) return 0;
    const { frame } = ctx.clock;
    const { x, y } = h;
    const { value, read } = hitboxValues(owner, m, base);
    const key = spriteKey(value(HG.HG_PROJECTILE_SPRITE));
    const p = h.projectile = {
      ...h.projectile, hspeed: read(HG.HG_PROJECTILE_HSPEED, h.projectile.hspeed),
      vspeed: read(HG.HG_PROJECTILE_VSPEED, h.projectile.vspeed), gravity: read(HG.HG_PROJECTILE_GRAVITY, h.projectile.gravity),
      wallBehavior: Math.trunc(read(HG.HG_PROJECTILE_WALL_BEHAVIOR, h.projectile.wallBehavior)),
      groundBehavior: Math.trunc(read(HG.HG_PROJECTILE_GROUND_BEHAVIOR, h.projectile.groundBehavior)),
      enemyBehavior: Math.trunc(read(HG.HG_PROJECTILE_ENEMY_BEHAVIOR, h.projectile.enemyBehavior)),
    };
    if (key && mod.sprites[key]) { p.sprite = mod.sprites[key]; p.spriteName = key; p.spriteOffset = mod.offsets[key] ?? null; }
    const v = entity('pHitBox', x, y, owner);
    assign(v, {
      attack: m.atkId, hbox_num: h.index, hsp: p.hspeed, vsp: p.vspeed, grav: p.gravity, length: h.lifetime,
      x_pos: read(HG.HG_HITBOX_X, base.x), y_pos: read(HG.HG_HITBOX_Y, base.y),
      free: 1, orig_spr_dir: 1, type: 2, hitbox_type: 2, owner: owner.get('id'), orig_player_id: owner.get('id'),
      player: owner.get('player'), orig_player: owner.get('player'), proj_angle: 0,
      kb_angle: h.angle, kb_value: h.bkb, kb_scale: h.kbs,
      image_xscale: h.w / 200, image_yscale: h.h / 200,
      draw_xscale: 1, draw_yscale: 1, image_angle: 0, image_alpha: 1,
      sprite_index: p.sprite ? { __roaRef: 'sprite', name: p.sprite.key } : 0,
      walls: p.wallBehavior, grounds: p.groundBehavior, enemies: p.enemyBehavior,
      old_vsp: p.vspeed, image_number: p.sprite?.frames ?? 1,
    });
    const shot = {
      start: frame,
      hitbox: owner !== main ? partnerCard(owner, m, h) : m.atkId !== move.atkId ? borrowedCard(m, h) : h,
      points: [],
    };
    scene.shots.push(shot);
    bullets.set(v, shot);
    if (!nested) run(v, 'hitbox_init');
    else {
      try { initialize(v, 'hitbox_init'); } catch { /* ignore cosmetic init errors */ }
    }
    return v.get('id');
  }

  function updateProjectiles(checkProjectileHit: (v: Vars, hitbox: HitboxData, x: number, y: number, facing: number) => void) {
    const { frame } = ctx.clock;
    let visibleShot = false;
    for (const [v, shot] of [...bullets]) {
      const age = frame - shot.start + (shot.ageOffset ?? 0);
      const maxLen = num(v, 'length');
      if (v.get('destroyed')) { v.set('destroyed', 1); bullets.delete(v); continue; }
      if (age >= maxLen) {
        if (age === maxLen) {
          v.set('hitbox_timer', age);
          run(v, 'hitbox_update');
        }
        if (age >= num(v, 'length') || v.get('destroyed')) {
          v.set('destroyed', 1);
          bullets.delete(v);
          continue;
        }
      }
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
      const spriteAngle = num(v, 'proj_angle') || num(v, 'image_angle');
      const facing = num(v, 'spr_dir') < 0 ? -1 : 1;
      const drawScaleX = toNum(v.get('draw_xscale'), 1);
      const drawScaleY = toNum(v.get('draw_yscale'), 1);
      const drawAlphaVal = toNum(v.get('image_alpha'), 1);
      // pHitBox uses image scales for its 200px collision mask, not its artwork.
      const w = Math.abs(num(v, 'image_xscale')) * 200, h = Math.abs(num(v, 'image_yscale')) * 200;
      const angle = num(v, 'kb_angle'), bkb = num(v, 'kb_value'), kbs = num(v, 'kb_scale');
      const dynSprKey = spriteKey(v.get('sprite_index'));
      const dynSpr = dynSprKey ? mod.sprites[dynSprKey] : undefined;
      let hitbox = shot.points.at(-1)?.hitbox ?? shot.hitbox;
      const sprChanged = Boolean(dynSpr && dynSpr !== hitbox.projectile?.sprite);
      if (w !== hitbox.w || h !== hitbox.h || angle !== hitbox.angle || bkb !== hitbox.bkb || kbs !== hitbox.kbs || sprChanged) {
        const nextProj = sprChanged && hitbox.projectile
          ? { ...hitbox.projectile, sprite: dynSpr!, spriteName: dynSpr!.name, spriteOffset: mod.offsets[dynSpr!.key] ?? null }
          : hitbox.projectile;
        hitbox = { ...shot.hitbox, projectile: nextProj, w, h, angle, bkb, kbs,
          xMin: shot.hitbox.x - w / 2, xMax: shot.hitbox.x + w / 2,
          yTop: shot.hitbox.y - h / 2, yBot: shot.hitbox.y + h / 2 };
      }
      const curSpr = hitbox.projectile?.sprite ?? p.sprite;
      const curSprOff = hitbox.projectile?.spriteOffset ?? p.spriteOffset;
      const viewX = x - originX, viewY = y - originY;
      const beyondLeft = viewX + w / 2 < leftBound, beyondRight = viewX - w / 2 > rightBound;
      const above = viewY + h / 2 < TOP_BOUND, below = viewY - h / 2 > BOTTOM_BOUND;
      if ((beyondLeft || beyondRight || above || below) &&
          !(curSpr && spriteInBounds(curSpr, curSprOff, viewX, viewY, spriteAngle, facing * drawScaleX, drawScaleY, leftBound, rightBound))) {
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
      const anim = Math.floor(toNum(v.get('image_index'), age * (p.animSpeed || 0.2))) % Math.max(1, curSpr?.frames ?? 1);
      shot.points.push({
        x: viewX, y: viewY, anim, spriteAngle, facing,
        scaleX: drawScaleX !== 1 ? drawScaleX : undefined,
        scaleY: drawScaleY !== 1 ? drawScaleY : undefined,
        alpha: drawAlphaVal !== 1 ? drawAlphaVal : undefined,
        hitbox,
      });
      checkProjectileHit(v, hitbox, x, y, facing);
      if (v.get('destroyed')) {
        v.set('destroyed', 1);
        bullets.delete(v);
        continue;
      }
      const postVx = num(v, 'hsp'), postVy = num(v, 'vsp');
      let nextX = x + postVx;
      let nextY = y + postVy;
      let nextHsp = postVx;
      let nextVsp = postVy + gravity;
      let nextFree = 1;
      const walls = Math.trunc(toNum(v.get('walls'), p.wallBehavior ?? 0));
      if (ctx.wall && walls !== 1 && ctx.inWall(nextX, nextY)) {
        if (walls === 0) {
          v.set('destroyed', 1);
          bullets.delete(v);
          continue;
        }
        if (walls === 2) {
          const wLeft = ctx.wall.x - ctx.wall.w / 2;
          const wRight = ctx.wall.x + ctx.wall.w / 2;
          if (x < wLeft || x > wRight) {
            nextHsp = -postVx;
            nextX = x < wLeft ? wLeft - 1 : wRight + 1;
          } else {
            nextVsp = -postVy;
            nextY = y;
          }
        }
      }
      const grounds = num(v, 'grounds');
      const hitOrOnFloor = grounds !== 1 && floor && nextX >= simFloorLeft && nextX <= simFloorRight
        && y <= simFloorY && nextY >= simFloorY && (postVy > 0 || (wasGrounded && postVy >= 0));
      if (hitOrOnFloor) {
        nextY = simFloorY;
        const bounce = grounds === 2 && postVy > 0;
        nextVsp = bounce ? -postVy : 0;
        nextFree = bounce ? 1 : 0;
      }
      const fric = nextFree ? p.airFriction : p.groundFriction;
      assign(v, {
        x: nextX,
        y: nextY,
        hsp: Math.sign(nextHsp) * Math.max(0, Math.abs(nextHsp) - fric),
        old_vsp: postVy,
        vsp: nextVsp,
        free: nextFree,
      });
    }
    return visibleShot;
  }

  function restoreBullets(initial: SerializedBullet[]) {
    const mainId = main.get('id');
    const mainPlayer = main.get('player');
    for (const snap of initial) {
      const x = toNum(snap.vars.x) + originX;
      const y = toNum(snap.vars.y) + originY;
      const v = entity('pHitBox', x, y, main);
      const freshId = v.get('id');
      for (const [k, val] of Object.entries(snap.vars)) {
        if (k === 'id' || k === 'self' || k === 'destroyed') continue;
        v.set(k, cloneGmlValue(val));
      }
      assign(v, {
        id: freshId,
        self: freshId,
        x,
        y,
        owner: mainId,
        player_id: mainId,
        orig_player_id: mainId,
        player: mainPlayer,
        orig_player: mainPlayer,
      });
      const hbCopy: HitboxData = {
        ...snap.hitbox,
        projectile: snap.hitbox.projectile ? { ...snap.hitbox.projectile } : null,
      };
      const shot = { start: 0, ageOffset: snap.ageOffset, hitbox: hbCopy, points: [] };
      scene.shots.push(shot);
      bullets.set(v, shot);
    }
  }

  function snapshotBullets(): SerializedBullet[] {
    if (!bullets.size) return [];
    const { frame } = ctx.clock;
    const out: SerializedBullet[] = [];
    for (const [v, shot] of bullets) {
      if (v.get('destroyed')) continue;
      const nextAge = frame - shot.start + (shot.ageOffset ?? 0) + 1;
      if (nextAge >= num(v, 'length')) continue;
      const vars: Record<string, GmlValue> = {};
      for (const [k, val] of v.entries()) {
        if (k === 'id' || k === 'self' || k === 'destroyed') continue;
        vars[k] = cloneGmlValue(val);
      }
      vars.x = num(v, 'x') - originX;
      vars.y = num(v, 'y') - originY;
      const latestHb = shot.points.at(-1)?.hitbox ?? shot.hitbox;
      out.push({
        vars,
        hitbox: {
          ...latestHb,
          projectile: latestHb.projectile ? { ...latestHb.projectile } : null,
        },
        ageOffset: nextAge,
      });
    }
    return out;
  }

  function clearAllBullets() {
    for (const [v] of [...bullets]) {
      v.set('destroyed', 1);
      bullets.delete(v);
    }
  }

  return { spawnProjectile, updateProjectiles, restoreBullets, snapshotBullets, clearAllBullets };
}

export type SpawnProjectile = ReturnType<typeof createProjectiles>['spawnProjectile'];
