import { gmlBool, toNum } from '../gml/evaluator';
import { AG_CONSTANTS as AG, ALL_ROA_CONSTANTS as C } from '../roaConstants';
import { windowSpriteFrame } from '../frameMath';
import { moveFeet, windowVelocity } from '../motion';
import { type SimContext, type Layer, MAX_INSTANCES, MATCH_START_FRAME, num, assign } from './context';
import type { Combat } from './combat';
import type { RunDraw } from './draw';
import type { AttackGrid } from './grid';
import type { SceneInput } from './input';

export function createActors(ctx: SimContext, grid: AttackGrid, input: SceneInput, combat: Combat, runDraw: RunDraw) {
  const {
    mod, move, opts, trial, scene, vm, main, players, attacks, cards, air, floor, floorLeft,
    floorRight, originX, originY, run, initialize, resolveMoves,
  } = ctx;
  const { liveWindow, attackValue, windowLimit } = grid;
  const { up, hold } = input;
  let dx = 0, dy = 0;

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
    const { frame } = ctx.clock;
    scene.partnerAttacks.push({ player: [...players.keys()].indexOf(v) + 1, move: child.atkConst, frame });
    attacks.set(v, { move: child, start: frame, step: 0, elapsed: 0, hitGroups: new Set(), hitBoxes: new Set(), liveMelee: new Map() });
    initialize(v, 'set_attack');
    return 0;
  });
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

  function startAttack() {
    run(main, 'init');
    const activeForm = mod.forms?.find(f => f.moves === mod.moves);
    const trigger = activeForm?.trigger;
    if (trigger?.kind === 'var') main.set(trigger.varName, trigger.value);
    scene.repeat = trial?.kind === 'repeat' && trial.button === 'attack';
    scene.cards = cards;
    assign(main, {
      state: air ? C.PS_ATTACK_AIR : C.PS_ATTACK_GROUND, is_attacking: 1, free: Number(air), ground_type: air ? 0 : 2, attack: move.atkId,
      old_hsp: 0, old_vsp: 0,
      window: 1, window_timer: 0, joy_pad_idle: Number(!up), joy_dir: up ? 90 : 0, up_down: Number(up),
      strong_charge: 0, strong_flashing: 0, smash_charging: 0, strong_down: 0, strong_pressed: 0, strong_released: 0,
    });
    vm.setBuiltin('window_goto', ([target]) => {
      assign(vm.instanceVars, { window: toNum(target), window_timer: 0 });
      return 0;
    });
    input.applyInput();
    run(main, 'update');
    run(main, 'set_attack');
    attacks.set(main, { move, start: 0, step: 0, elapsed: 0, hitGroups: new Set(), hitBoxes: new Set(), liveMelee: new Map() });
  }

  function updateActors(layers: Layer[]) {
    const { frame } = ctx.clock;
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
        const limit = windowLimit(v, m);
        return limit === undefined ? !candidate.isBranch : candidate.index <= limit;
      };
      if (!opts.linear && frame === start && num(v, 'window') > 1) {
        const entry = m.windows.findIndex(w => w.index === num(v, 'window'));
        if (entry >= 0) command.step = command.explicitStep = entry;
      }
      if (!canEnter(command.step) || v.get('destroyed')) {
        attacks.delete(v);
        const airborne = !!num(v, 'free');
        assign(v, { state: airborne ? C.PS_IDLE_AIR : C.PS_IDLE, is_attacking: 0 });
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
      const vx = num(v, 'hsp'), vy = num(v, 'vsp');
      assign(v, {
        attack: m.atkId, is_attacking: 1, old_hsp: vx, old_vsp: vy,
        window: base.index, window_timer: timer, window_end: whiff ? entryWindow.whiffLength : entryWindow.length,
        window_last: attackValue(v, m, AG.AG_NUM_WINDOWS),
        state_timer: frame - start + 1, game_time: MATCH_START_FRAME + frame,
      });
      const stats = m.movementStats ?? mod.stats;
      const airborne = !!num(v, 'free');
      const speed = windowVelocity(entryWindow, first, airborne, frame > start, vx, vy, {
        gravitySpeed: toNum(v.get('gravity_speed'), stats.gravitySpeed ?? 0.5),
        maxFall: toNum(v.get('max_fall'), stats.maxFall ?? Infinity),
        airFriction: toNum(v.get('air_friction'), stats.airFriction ?? 0),
        groundFriction: toNum(v.get('ground_friction'), stats.groundFriction ?? 0),
      }, !!attackValue(v, m, AG.AG_USES_CUSTOM_GRAVITY), num(v, 'spr_dir') || 1);
      assign(v, speed);
      // In RoA, a grounded window launch with negative vertical speed lifts the
      // actor off the floor before attack_update.gml runs.
      if (!airborne && speed.vsp < 0) {
        v.set('free', 1);
        v.set('ground_type', 0);
      }
      if (v === main) input.updateChargeFlash();
      if (frame > start) {
        const invTime = Math.max(0, Math.trunc(num(v, 'invincible_time')) - 1);
        v.set('invincible_time', invTime);
        v.set('invincible', invTime > 0 ? 1 : 0);
      }
      if (!idle && (frame || v !== main)) {
        // In RoA, update.gml sees window_timer starting at 0 on the first frame
        // of a window before attack_update.gml runs with 1-based window_timer.
        v.set('window_timer', command.elapsed);
        const preWin = num(v, 'window');
        run(v, 'update');
        if (num(v, 'window') === preWin && num(v, 'window_timer') === command.elapsed) {
          v.set('window_timer', timer);
        }
      }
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
      }
      const x = num(v, 'x'), y = num(v, 'y');
      combat.updateHitboxes(v, command, { w, age, timer, baseLength, whiff, x, y });
      if (v === main) {
        const sprKey = m.sprite?.key ?? '';
        assign(v, {
          image_index: curSprIdx,
          image_number: m.sprite?.frames ?? 1,
          sprite_index: sprKey ? { __roaRef: 'sprite', name: sprKey } : 0,
        });
        run(v, 'animation');
        const animIdx = Math.floor(num(v, 'image_index'));
        const finalSprIdx = Number.isFinite(animIdx) && animIdx >= 0 && (!m.sprite || animIdx < m.sprite.frames)
          ? animIdx
          : curSprIdx;
        scene.spriteFrames.push(finalSprIdx);
        runDraw(v, 'pre_draw', layers, sprKey);
        runDraw(v, 'post_draw', layers, sprKey);
      } else if (m.sprite && v.get('visible')) {
        layers.push({ x: x - originX, y: y - originY, sprite: m.sprite, index: curSprIdx, offset: m.spriteOffset, kind: 'partner' });
      }
      const stationary = v === main && !opts.movement;
      // Even with displacement hidden, landing and loop decisions need the
      // accumulated position. Keep script draw coordinates anchored in this mode.
      const px = stationary ? dx + (x - originX) : (x - originX);
      const py = stationary ? dy + (y - originY) : (y - originY);
      const step = moveFeet(px, py, num(v, 'hsp'), num(v, 'vsp'), !!num(v, 'free'),
        !!attackValue(v, m, AG.AG_OFF_LEDGE), floor, floorLeft, floorRight);
      if (v === main) {
        scene.distance += Math.hypot(step.x - dx, step.y - dy);
        dx = step.x;
        dy = step.y;
      }
      assign(v, { ...step, x: step.x + originX, y: step.y + originY });
      v.set('ground_type', step.free ? 0 : 2);
      if (stationary) assign(v, { x: originX, y: originY });

      const target = num(v, 'window');
      const jump = !opts.linear && target !== w.index ? m.windows.findIndex(n => n.index === target) : -1;
      const elapsed = opts.linear ? timer : Math.max(0, Math.trunc(num(v, 'window_timer')));
      const landAdvance = !opts.linear && !step.free && (w.windowType === 8 || w.windowType === 10);
      const chargeWin = v === main ? (attackValue(v, m, AG.AG_STRONG_CHARGE_WINDOW) || (m.chargeWindow ?? 0)) : 0;
      const charging = v === main && input.holdStrong(command, w, duration, chargeWin, !opts.linear && jump < 0 && !landAdvance);
      if (!charging) {
        if (jump >= 0) {
          // Explicit script jumps may target extra windows even with the
          // optional linear branch preview disabled.
          command.step = command.explicitStep = jump;
          command.elapsed = 0;
        } else if (!opts.linear && target !== w.index) {
          // Jumping to a nonexistent window index (e.g. window = 0 or window = 10
          // past AG_NUM_WINDOWS) ends the attack in RoA and returns to idle.
          command.end = true;
          command.elapsed = 0;
        } else if (landAdvance || elapsed >= duration) {
          const loop = !opts.linear && !landAdvance &&
            ((w.windowType === 9 && frame + 1 < hold) || (w.windowType === 10 && !!step.free));
          if (!loop) {
            if (!opts.linear && w.gotoWindow) {
              const goto = m.windows.findIndex(n => n.index === w.gotoWindow);
              if (goto >= 0) command.step = command.explicitStep = goto;
              else command.end = true;
            } else {
              command.step++;
            }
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
  }

  return { startAttack, updateActors };
}
