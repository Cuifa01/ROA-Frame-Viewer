import { gmlBool, toNum, type GmlValue } from '../gml/evaluator';
import { AG_CONSTANTS as AG } from '../roaConstants';
import type { AttackWindow, MoveData } from '../types';
import type { SimContext, Vars } from './context';

export function createGrid(ctx: SimContext) {
  const { opts, vm, ownerOf, lookup } = ctx;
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
  const customWindowEdits = new Map<string, number>();
  const customWinKey = (v: Vars, atk: GmlValue, i: GmlValue, k: number) => [v.get('id'), atk, i, k].join(':');
  const liveWindow = (v: Vars, w: AttackWindow) => editedWindows.get(v)?.get(w) ?? w;
  function editWindow([atk, i, key, value]: GmlValue[], reset: boolean) {
    const v = ownerOf(vm.instanceVars);
    const base = lookup(atk)?.windows.find(w => w.index === i);
    const k = toNum(key);
    const field = windowFields[k];
    if (!base || opts.linear) return 0;
    if (!field) {
      const ck = customWinKey(v, atk, i, k);
      if (reset) customWindowEdits.delete(ck);
      else customWindowEdits.set(ck, toNum(value));
      return 0;
    }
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
    const v = ownerOf(vm.instanceVars);
    const base = lookup(atk)?.windows.find(w => w.index === i);
    const k = toNum(key);
    if (!base) return 0;
    const field = windowFields[k];
    if (!field) {
      const ck = customWinKey(v, atk, i, k);
      const edit = customWindowEdits.get(ck);
      return edit !== undefined ? edit : (base.customValues?.[k] ?? 0);
    }
    const w = liveWindow(v, base);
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

  const windowLimit = (v: Vars, m: MoveData) => attackEdits.get(attackKey(v, m.atkId, AG.AG_NUM_WINDOWS));
  return { liveWindow, attackValue, windowLimit };
}

export type AttackGrid = ReturnType<typeof createGrid>;
