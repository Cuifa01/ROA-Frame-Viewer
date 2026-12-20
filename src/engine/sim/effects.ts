import { toNum, type GmlValue } from '../gml/evaluator';
import { HG_CONSTANTS as HG } from '../roaConstants';
import type { HitboxData, MoveData, SpriteAsset } from '../types';
import { getBaseVfxLayers } from '../../assets/base-vfx/manifest';
import { type SimContext, type Vars, type Layer, MAX_INSTANCES, num, assign, spriteKey, spriteInBounds } from './context';

export function createEffects(ctx: SimContext) {
  const { mod, vm, entities, overrides, leftBound, rightBound, originX, originY, entity, ownerOf } = ctx;
  const hitFxDefs = new Map<number, { sprite?: SpriteAsset; length: number }>();
  const hitFxIdBySprite = new Map<string, number>();
  let nextHitFxDefId = 1000;
  const activeEffects: Array<{
    vars: Vars;
    sprite?: SpriteAsset;
    start: number;
    length: number;
    lengthKey: 'hit_length' | 'dust_length';
    offset?: [number, number];
    noTail?: boolean;
  }> = [];
  const DIRECTIONAL_BASE_VFX = new Set([4, 8, 9, 10, 22, 303]);
  const spawnCustomFxInstance = (x: number, y: number, fxId: number, sprite: SpriteAsset | undefined, length: number, owner: Vars, sprDir: number) => {
    if (activeEffects.length >= MAX_INSTANCES || entities.size >= MAX_INSTANCES) return 0;
    const v = entity('hit_fx_obj', x, y, owner);
    assign(v, {
      hit_fx: fxId,
      step_timer: 0,
      spr_dir: sprDir || 1,
      draw_angle: 0,
      depth: 0,
      hit_length: length,
      image_xscale: 1,
      image_yscale: 1,
      xscale: 1,
      yscale: 1,
      hsp: 0,
      vsp: 0,
      uses_shader: 0,
      alpha: 1,
    });
    activeEffects.push({ vars: v, sprite, start: ctx.clock.frame, length, lengthKey: 'hit_length' });
    return v.get('id');
  };
  const spawnDustFxInstance = (x: number, y: number, sprRef: GmlValue, length: number, owner: Vars, sprDir: number) => {
    if (activeEffects.length >= MAX_INSTANCES || entities.size >= MAX_INSTANCES) return 0;
    const key = spriteKey(sprRef);
    const sprite = key ? mod.sprites[key] : undefined;
    const len = Math.max(1, Math.round(toNum(length, sprite ? sprite.frames * 3 : 1)));
    const v = entity('dust_fx_obj', x, y, owner);
    assign(v, {
      sprite_index: sprRef ?? 0,
      step_timer: 0,
      spr_dir: sprDir || 1,
      draw_angle: 0,
      depth: 0,
      dust_depth: 0,
      fg_dust: 0,
      dust_length: len,
      image_xscale: 1,
      image_yscale: 1,
      xscale: 1,
      yscale: 1,
      hsp: 0,
      vsp: 0,
      uses_shader: 0,
      alpha: 1,
      dust_color: 0,
    });
    activeEffects.push({ vars: v, sprite, start: ctx.clock.frame, length: len, lengthKey: 'dust_length' });
    return v.get('id');
  };
  const spawnBaseVfxInstances = (x: number, y: number, fxId: number, owner: Vars, sprDir: number, angle = 0, noTail = false) => {
    if (fxId === 1) return 0;
    const specs = getBaseVfxLayers(fxId);
    if (!specs || specs.length === 0) return 0;
    let primaryId: GmlValue = 0;
    const rot = DIRECTIONAL_BASE_VFX.has(fxId) ? angle : 0;
    for (const spec of specs) {
      if (activeEffects.length >= MAX_INSTANCES || entities.size >= MAX_INSTANCES) break;
      const v = entity('hit_fx_obj', x, y, owner);
      const len = Math.max(8, spec.sprite.frames * 2);
      assign(v, {
        hit_fx: fxId,
        step_timer: 0,
        spr_dir: sprDir || 1,
        draw_angle: rot,
        depth: 0,
        hit_length: len,
        image_xscale: 1,
        image_yscale: 1,
        xscale: 1,
        yscale: 1,
        hsp: 0,
        vsp: 0,
        uses_shader: 0,
        alpha: 1,
      });
      activeEffects.push({ vars: v, sprite: spec.sprite, start: ctx.clock.frame, length: len, lengthKey: 'hit_length', offset: spec.offset, noTail });
      primaryId = v.get('id');
    }
    return primaryId;
  };
  vm.setBuiltin('hit_fx_create', ([spr, len]) => {
    const key = spriteKey(spr);
    const sprite = key ? mod.sprites[key] : undefined;
    const id = nextHitFxDefId++;
    hitFxDefs.set(id, { sprite, length: Math.max(1, Math.round(toNum(len, sprite ? sprite.frames * 3 : 1))) });
    if (sprite && !hitFxIdBySprite.has(sprite.key)) hitFxIdBySprite.set(sprite.key, id);
    return id;
  });
  vm.setBuiltin('spawn_hit_fx', ([x, y, fxId]) => {
    const numId = Math.trunc(toNum(fxId));
    const owner = ownerOf(vm.instanceVars);
    const sprDir = num(vm.instanceVars, 'spr_dir') || 1;
    const def = hitFxDefs.get(numId);
    if (def) return spawnCustomFxInstance(toNum(x), toNum(y), numId, def.sprite, def.length, owner, sprDir);
    return spawnBaseVfxInstances(toNum(x), toNum(y), numId, owner, sprDir);
  });
  vm.setBuiltin('spawn_dust_fx', ([x, y, spr, len]) => {
    const owner = ownerOf(vm.instanceVars);
    const sprDir = num(vm.instanceVars, 'spr_dir') || 1;
    return spawnDustFxInstance(toNum(x), toNum(y), spr, toNum(len), owner, sprDir);
  });

  function emitHitboxVisualEffect(attacker: Vars, m: MoveData, h: HitboxData, hx: number, hy: number, dir: number, dummy?: { x: number; y: number; w: number; h: number }) {
    const keyPrefix = [attacker.get('id'), m.atkId, h.index].join(':');
    const effXOff = toNum(overrides.get(keyPrefix + ':' + HG.HG_VISUAL_EFFECT_X_OFFSET), h.visualEffectXOffset ?? 0);
    const effYOff = toNum(overrides.get(keyPrefix + ':' + HG.HG_VISUAL_EFFECT_Y_OFFSET), h.visualEffectYOffset ?? 0);
    // RoA base-game formula: midpoint between (hitbox center + HG_VISUAL_EFFECT_X/Y_OFFSET) and opponent center.
    const rawX = hx + effXOff * dir;
    const rawY = hy + effYOff;
    const vfxX = dummy ? (rawX + dummy.x) / 2 : rawX;
    const vfxY = dummy ? (rawY + (dummy.y - dummy.h / 2)) / 2 : rawY;
    const vfxOverride = overrides.get(keyPrefix + ':' + HG.HG_VISUAL_EFFECT);
    if (vfxOverride !== undefined) {
      const ovId = Math.trunc(toNum(vfxOverride));
      const ovDef = hitFxDefs.get(ovId);
      if (ovDef) spawnCustomFxInstance(vfxX, vfxY, ovId, ovDef.sprite, ovDef.length, attacker, dir);
      else if (ovId !== 1) spawnBaseVfxInstances(vfxX, vfxY, ovId, attacker, dir, h.angle ?? 0, true);
    } else if (h.visualEffectSprite) {
      const sp = mod.sprites[h.visualEffectSprite];
      const resolvedId = h.visualEffect ?? hitFxIdBySprite.get(h.visualEffectSprite) ?? -1;
      if (sp) spawnCustomFxInstance(vfxX, vfxY, resolvedId, sp, h.visualEffectLength ?? sp.frames * 3, attacker, dir);
    } else if (h.visualEffect !== undefined && h.visualEffect !== 1) {
      spawnBaseVfxInstances(vfxX, vfxY, h.visualEffect, attacker, dir, h.angle ?? 0, true);
    }
  }

  function updateEffects(layers: Layer[]) {
    const { frame } = ctx.clock;
    let hasRunningFx = false;
    for (let i = activeEffects.length - 1; i >= 0; i--) {
      const fx = activeEffects[i];
      if (frame < fx.start) continue;
      let stepTimer = num(fx.vars, 'step_timer');
      const fxLen = Math.max(1, Math.round(toNum(fx.vars.get(fx.lengthKey), fx.length)));
      if (fx.vars.get('destroyed') || stepTimer >= fxLen) {
        fx.vars.set('destroyed', 1);
        activeEffects.splice(i, 1);
        continue;
      }
      if (frame > fx.start) {
        stepTimer += 1;
        fx.vars.set('step_timer', stepTimer);
        if (stepTimer >= fxLen) {
          fx.vars.set('destroyed', 1);
          activeEffects.splice(i, 1);
          continue;
        }
        const fhsp = num(fx.vars, 'hsp'), fvsp = num(fx.vars, 'vsp');
        if (fhsp || fvsp) assign(fx.vars, { x: num(fx.vars, 'x') + fhsp, y: num(fx.vars, 'y') + fvsp });
      }
      const liveSprKey = fx.lengthKey === 'dust_length' ? spriteKey(fx.vars.get('sprite_index')) : undefined;
      const sprite = (liveSprKey ? mod.sprites[liveSprKey] : undefined) ?? fx.sprite;
      if (!sprite) continue;
      const idx = Math.min(sprite.frames - 1, Math.floor((Math.max(0, stepTimer) / fxLen) * sprite.frames));
      const dir = num(fx.vars, 'spr_dir') || 1;
      const sx = toNum(fx.vars.get('image_xscale'), 1) * toNum(fx.vars.get('xscale'), 1) * dir;
      const sy = toNum(fx.vars.get('image_yscale'), 1) * toNum(fx.vars.get('yscale'), 1);
      const x = num(fx.vars, 'x') - originX, y = num(fx.vars, 'y') - originY, angle = num(fx.vars, 'draw_angle') || num(fx.vars, 'image_angle');
      const offset = fx.offset ?? mod.offsets[sprite.key];
      // Trails spawned by offstage scripts must not prolong the preview.
      if (!spriteInBounds(sprite, offset, x, y, angle, sx, sy, leftBound, rightBound)) continue;
      if (!fx.noTail) hasRunningFx = true;
      const behind = fx.lengthKey === 'dust_length'
        ? !fx.vars.get('fg_dust') && (toNum(fx.vars.get('dust_depth'), 0) > 0 || num(fx.vars, 'depth') > 0)
        : num(fx.vars, 'depth') > 0;
      layers.push({
        sprite,
        index: idx,
        x, y, angle,
        offset: offset ?? [sprite.frameW / 2, sprite.frameH / 2],
        scaleX: sx,
        scaleY: sy,
        alpha: toNum(fx.vars.get('alpha'), 1),
        behind,
        applyPalette: Boolean(fx.vars.get('uses_shader')),
        kind: 'fx',
      });
    }
    return hasRunningFx;
  }

  return { updateEffects, emitHitboxVisualEffect };
}

export type Effects = ReturnType<typeof createEffects>;
