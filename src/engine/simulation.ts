import { InputTrace, type InputTrial } from './followUp';
import type { HitboxData, MoveData, RoAMod } from './types';
import {
  type PreviewOptions, type Layer, MAX_FRAMES, MAX_PROJECTILE_FRAMES, createContext,
} from './sim/context';
import { createDraw } from './sim/draw';
import { createEffects } from './sim/effects';
import { createArticles } from './sim/articles';
import { createGrid } from './sim/grid';
import { createProjectiles } from './sim/projectiles';
import { createCombat } from './sim/combat';
import { createInput } from './sim/input';
import { createActors } from './sim/actors';

export { DEFAULT_FLOOR_LEFT, DEFAULT_FLOOR_RIGHT } from './motion';
export type { Layer, PrimitiveShape, Shot, Scene, PreviewOptions, SerializedBullet } from './sim/context';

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
  let bestBranch: MoveData | undefined;
  let bestBranchAction = s.action;
  for (const trial of trace.trials()) {
    if (--remaining < 0) break;
    const candidate = runScene(mod, move, opts, trial);
    const result = candidate.scene;
    if (result?.partnerAttacks.length && result.partnerActive && !result.limited) {
      result.automatic = true;
      result.canHold = !!result.canHold || !!s.canHold || trial.kind === 'hold';
      return candidate;
    }
    if (
      move.branchWindowCount > 0 &&
      trial.kind !== 'hold' &&
      result &&
      !result.limited &&
      result.action > bestBranchAction
    ) {
      result.automatic = true;
      result.canHold = !!result.canHold || !!s.canHold;
      bestBranch = candidate;
      bestBranchAction = result.action;
    }
  }
  return bestBranch ?? baseline;
}

function runScene(mod: RoAMod, move: MoveData, opts: PreviewOptions, trial?: InputTrial, trace?: InputTrace): MoveData {
  const ctx = createContext(mod, move, opts, trial, trace);
  if (!ctx) return move;
  const {
    scripts, clock, scene, main, entities, players, attacks, articles, bullets,
    outsideSince, cards, linked,
  } = ctx;
  const runDraw = createDraw(ctx);
  const effects = createEffects(ctx);
  const grid = createGrid(ctx);
  const updateArticles = createArticles(ctx, runDraw);
  const projectiles = createProjectiles(ctx);
  const combat = createCombat(ctx, grid, effects, projectiles.spawnProjectile);
  const input = createInput(ctx);
  const actors = createActors(ctx, grid, input, combat, runDraw);

  // Frame zero applies input before update and set_attack during startup.
  actors.startAttack();
  if (opts.initialBullets?.length) projectiles.restoreBullets(opts.initialBullets);
  if (opts.captureLiveBullets) scene.liveBullets = [];
  for (; clock.frame < MAX_PROJECTILE_FRAMES; clock.frame++) {
    const { frame } = clock;
    if (frame >= MAX_FRAMES && !bullets.size) {
      scene.limited = true;
      break;
    }
    // The input timeline keeps advancing even after the owner's recovery.
    if (frame > 0) input.applyInput();
    const layers = scene.layers[frame] = [] as Layer[];
    actors.updateActors(layers);
    updateArticles(layers);
    if (opts.clearBulletsAt !== undefined && frame >= opts.clearBulletsAt && bullets.size) {
      projectiles.clearAllBullets();
    }
    const visibleShot = projectiles.updateProjectiles(combat.checkProjectileHit);
    if (opts.captureLiveBullets) scene.liveBullets![frame] = projectiles.snapshotBullets();
    const hasRunningFx = effects.updateEffects(layers);
    for (const [id, v] of entities) {
      if (v.get('destroyed') && !combat.isVirtual(v) && !players.has(v)) entities.delete(id);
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
  if (scene.liveBullets) scene.liveBullets.length = scene.duration;
  if (scene.primitives) scene.primitives.length = scene.duration;
  if (scene.strongFlashing) scene.strongFlashing.length = scene.duration;
  if (scene.strongCharge) scene.strongCharge.length = scene.duration;
  if (scene.armorState) scene.armorState.length = scene.duration;
  if (scene.softArmorValue) scene.softArmorValue.length = scene.duration;
  if (scene.invincibilityState) scene.invincibilityState.length = scene.duration;
  if (scene.duration === MAX_PROJECTILE_FRAMES || (scene.duration === MAX_FRAMES && !bullets.size)) scene.limited = true;
  scene.hasPartner = players.size > 1;
  scene.canFollowUp = scene.hasPartner || move.branchWindowCount > 0 || Object.values(scripts).some(code => code.includes('oPlayer'));
  scene.canHold = ctx.readHoldInput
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
