import { buttons, isDown } from '../followUp';
import { ALL_ROA_CONSTANTS as C } from '../roaConstants';
import type { AttackWindow } from '../types';
import { type SimContext, type Command, num } from './context';

export function createInput(ctx: SimContext) {
  const { move, opts, trial, main } = ctx;
  const hold = trial?.kind === 'hold' && (trial.button === 'special' || trial.button === 'attack') ? trial.duration : opts.hold ?? 0;
  // An up-special preview has upward stick input, including steerable recoveries.
  const up = move.atkId === C.AT_USPECIAL || move.atkId === C.AT_USPECIAL_GROUND || move.atkId === C.AT_USPECIAL_2;
  const strongChargeTarget = !opts.linear && move.chargeWindow !== null ? Math.max(0, Math.round(opts.strongCharge ?? 0)) : 0;
  let strongChargeHeld = 0;
  let strongChargeHolding = false;
  let strongChargeReleased = false;

  function applyInput() {
    const { frame } = ctx.clock;
    const holdingStrong = strongChargeTarget > 0 && !strongChargeReleased;
    const wasStrongDown = !!num(main, 'strong_down');
    main.set('strong_pressed', Number(holdingStrong && frame === 0));
    main.set('strong_released', Number(wasStrongDown && !holdingStrong));
    main.set('strong_down', Number(holdingStrong));
    const curWin = move.windows.find(w => w.index === num(main, 'window'));
    const loopConfirm = curWin?.windowType === 9 && (opts.hold ?? 0) > 0 && frame === (opts.hold ?? 0);
    for (const button of buttons) {
      const wasDown = !!num(main, button + '_down');
      const held = button === 'shield' ? opts.shield :
        (button === 'attack' || button === 'special') && frame < (opts.hold ?? 0)
        || (button === 'attack' && holdingStrong);
      const down = isDown(trial, button, frame);
      const pressed = (down && !isDown(trial, button, frame - 1))
        || (button === 'shield' && !!opts.shield && frame === 0)
        || (button === 'special' && loopConfirm);
      main.set(button + '_pressed', Number(pressed));
      main.set(button + '_released', Number(wasDown && !held && !down));
      main.set(button + '_down', Number(!!held || down));
    }
  }

  function updateChargeFlash() {
    main.set('smash_charging', Number(strongChargeHolding));
    if (strongChargeHolding && strongChargeHeld > 0) {
      const fast = num(main, 'strong_charge') >= 60 || strongChargeHeld > 60;
      const period = fast ? 2 : 4;
      main.set('strong_flashing', Number(Math.floor((strongChargeHeld - 1) / period) % 2 === 0));
    } else {
      main.set('strong_flashing', 0);
    }
  }

  function holdStrong(command: Command, w: AttackWindow, duration: number, chargeWin: number, canHold: boolean) {
    const chargeHoldElapsed = Math.max(0, duration - 2);
    const shouldStrongHold = canHold && chargeWin > 0 && w.index === chargeWin
      && strongChargeTarget > 0 && command.elapsed === chargeHoldElapsed && strongChargeHeld < strongChargeTarget;
    if (shouldStrongHold) {
      strongChargeHolding = true;
      strongChargeHeld++;
      main.set('strong_charge', Math.min(60, num(main, 'strong_charge') + 1));
      command.elapsed = chargeHoldElapsed;
    } else if (strongChargeHolding) {
      strongChargeHolding = false;
      strongChargeReleased = true;
    }
    return shouldStrongHold;
  }

  return { up, hold, applyInput, updateChargeFlash, holdStrong };
}

export type SceneInput = ReturnType<typeof createInput>;
