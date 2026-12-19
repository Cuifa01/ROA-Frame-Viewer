/** Input trials use gameplay frames (zero based), never character or attack IDs. */
export const buttons = ['attack', 'shield', 'special', 'jump'] as const;
export type Button = typeof buttons[number];
export type FollowUp = 'auto' | 'off' | Button;
export type InputTrial =
  | { kind: 'press' | 'repeat'; button: Button; frame: number }
  | { kind: 'hold'; button: Button; frame: number; duration: number };

export function isDown(trial: InputTrial | undefined, button: Button, frame: number) {
  if (!trial || trial.button !== button || frame < trial.frame) return false;
  const age = frame - trial.frame;
  if (trial.kind === 'hold') return age < trial.duration;
  return trial.kind === 'repeat' ? age % 3 === 0 : age === 0;
}

/**
 * Record the input queries actually reached in a baseline run, including
 * short-circuit conditions and reads through player references. A single
 * frame gate can be missed by an arbitrary rapid-fire cadence.
 */
export class InputTrace {
  private reads = new Map<string, Set<number>>();

  record(name: string, frame: number) {
    if (!name.endsWith('_pressed') && !name.endsWith('_down')) return;
    let frames = this.reads.get(name);
    if (!frames) this.reads.set(name, frames = new Set());
    frames.add(frame);
  }

  *trials(): Generator<InputTrial> {
    for (const button of buttons) {
      const frames = this.reads.get(button + '_pressed');
      if (!frames) continue;
      const first = frames.values().next().value!;
      if (button === 'attack' && frames.size > 1)
        yield { button, kind: 'repeat', frame: 0 };
      yield { button, kind: 'press', frame: first };
    }
    // Some actions have no edge trigger; the button must remain held or
    // be released after accumulating charge. Keep the search bounded.
    for (const button of ['shield', 'special', 'attack', 'jump'] as const) {
      const frames = this.reads.get(button + '_down');
      if (!frames) continue;
      for (const duration of [45, 90, 180]) yield { button, kind: 'hold', frame: 0, duration };
    }
    for (const button of buttons) {
      const frames = this.reads.get(button + '_pressed');
      if (!frames) continue;
      const phases = new Set([...frames].map(f => f % 3));
      for (const frame of phases) {
        if (button !== 'attack' || frame !== 0) yield { button, kind: 'repeat', frame };
      }
    }
  }
}
