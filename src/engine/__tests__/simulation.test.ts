import { describe, expect, it } from 'vitest';
import { parseRoAMod } from '../modParser';
import { simulate, focusScene } from '../simulation';
import { probeHoldOptions } from '../holdProbe';
import { getActiveHitboxes, getActiveProjectiles, getEffectiveTotalFrames, getPoseAtFrame, getSimulatedOffset, getSpriteFrameIndex } from '../frameMath';

async function fixture(extra: Record<string, string> = {}, sprites: string[] = []) {
  const files: Record<string, string> = {
    'scripts/attacks/nspecial.gml': `
      set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
      set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
      set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 5);
      set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
      set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 8);
      set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_HSPEED, 2);
      set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_SPRITE, sprite_get("test"));
    `,
    ...extra,
  };
  const png = new Uint8Array(24);
  png.set([137, 80, 78, 71, 13, 10, 26, 10]);
  new DataView(png.buffer).setUint32(16, 128);
  new DataView(png.buffer).setUint32(20, 32);
  const mod = await parseRoAMod({
    id: 'fixture', sourceKind: 'demo', canReload: false,
    listPaths: () => [...Object.keys(files), 'sprites/test_strip4.png', ...sprites],
    readText: async path => files[path] ?? null,
    readBytes: async () => png,
  });
  return { mod, move: mod.moves.find(m => m.id === 'nspecial')! };
}

describe('Recovery movement and window clocks', () => {
  async function recovery(grid: string, scripts: Record<string, string> = {}) {
    const { mod } = await fixture({
      'scripts/init.gml': 'gravity_speed=1; max_fall=2; air_friction=0.5; ground_friction=1;',
      'scripts/attacks/uspecial.gml': `
        set_attack_value(AT_USPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_USPECIAL, 1, AG_WINDOW_LENGTH, 5);
        ${grid}`,
      ...scripts,
    });
    return { mod, move: mod.moves.find(m => m.id === 'uspecial')! };
  }

  it('carries launch momentum, adds a boost only once, and can lock speed every frame', async () => {
    const { mod, move } = await recovery(`
      set_attack_value(AT_USPECIAL, AG_NUM_WINDOWS, 3);
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_LENGTH, 2);
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_VSPEED_TYPE, 2);
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_VSPEED, -4);
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_HSPEED_TYPE, 2);
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_HSPEED, 4);
      set_window_value(AT_USPECIAL, 2, AG_WINDOW_LENGTH, 2);
      set_window_value(AT_USPECIAL, 2, AG_WINDOW_VSPEED, -1);
      set_window_value(AT_USPECIAL, 3, AG_WINDOW_LENGTH, 2);
      set_window_value(AT_USPECIAL, 3, AG_WINDOW_VSPEED_TYPE, 1);
      set_window_value(AT_USPECIAL, 3, AG_WINDOW_VSPEED, -1);`);
    const scene = simulate(mod, move, { movement: true }).scene!;
    expect(scene.positions.map(p => p.dy)).toEqual([-4, -7, -10, -12, -13, -14]);
    expect(scene.positions.map(p => p.dx)).toEqual([4, 7.5, 10.5, 13, 15, 16.5]);
    scene.positions.forEach((p, i) => expect(getSimulatedOffset(move, i, true)).toEqual(p));
  });

  it('uses ground friction, fall limits and only enabled custom physics', async () => {
    const { mod, move } = await recovery(`
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_HSPEED, 4);
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_CUSTOM_GRAVITY, 0);
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_CUSTOM_AIR_FRICTION, 2);`);
    const play = (floor: boolean) => simulate(mod, move, { movement: true, floor }).scene!.positions;
    expect(play(true).map(p => p.dx)).toEqual([4, 7, 9, 10, 10]);
    expect(play(false).map(p => p.dy)).toEqual([0, 1, 3, 5, 7]);
    expect(getSimulatedOffset(move, 4, true, false, { floor: false })).toEqual(play(false)[4]);
    move.usesCustomGravity = move.windows[0].hasCustomFriction = true;
    expect(play(false).map(p => p.dy)).toEqual([0, 0, 0, 0, 0]);
    expect(play(false).map(p => p.dx)).toEqual([4, 6, 6, 6, 6]);
  });

  it('replays charge delays and resets the launch grid without cancelling momentum', async () => {
    const { mod, move } = await recovery(`
      set_attack_value(AT_USPECIAL, AG_NUM_WINDOWS, 2);
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_LENGTH, 3);
      set_window_value(AT_USPECIAL, 2, AG_WINDOW_LENGTH, 2);
      set_window_value(AT_USPECIAL, 2, AG_WINDOW_VSPEED_TYPE, 2);
      set_window_value(AT_USPECIAL, 2, AG_WINDOW_VSPEED, -4);`, {
      'scripts/attack_update.gml': `
        if window==1 && window_timer==2 && special_down && up_down && joy_dir==90 {
          window_timer -= 1;
          set_window_value(attack,2,AG_WINDOW_VSPEED,get_window_value(attack,2,AG_WINDOW_VSPEED)-1);
        }
        if window==2 && window_time_is(1) reset_window_value(attack,2,AG_WINDOW_VSPEED);`,
    });
    const held = simulate(mod, move, { movement: true, hold: 3 }).scene!;
    expect(held.sourceFrames).toEqual([0, 1, 1, 1, 2, 3, 4]);
    expect(held.positions.slice(-2).map(p => p.dy)).toEqual([-6, -11]);
    expect(simulate(mod, move, { movement: true }).scene!.positions.at(-1)?.dy).toBe(-7);
    expect(move.windows[1].vspeed).toBe(-4);
  });

  it('keeps spawns and melee lifetimes tied to the executed window when resized', async () => {
    const { mod, move } = await recovery(`
      set_attack_value(AT_USPECIAL, AG_NUM_WINDOWS, 2);
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_LENGTH, 2);
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_HAS_WHIFFLAG, 1);
      set_window_value(AT_USPECIAL, 2, AG_WINDOW_LENGTH, 2);
      set_hitbox_value(AT_USPECIAL,1,HG_WINDOW,1);
      set_hitbox_value(AT_USPECIAL,1,HG_WINDOW_CREATION_FRAME,1);
      set_hitbox_value(AT_USPECIAL,1,HG_LIFETIME,1);
      set_hitbox_value(AT_USPECIAL,2,HG_WINDOW,2);
      set_hitbox_value(AT_USPECIAL,2,HG_HITBOX_TYPE,2);
      set_hitbox_value(AT_USPECIAL,2,HG_LIFETIME,2);`, {
      'scripts/set_attack.gml': 'set_window_value(attack,1,AG_WINDOW_LENGTH,5);',
    });
    const result = simulate(mod, move);
    expect(result.scene!.sourceFrames).toEqual([0, 1, 1, 1, 1, 2, 3]);
    expect(result.scene!.shots.map(s => s.start)).toEqual([5]);
    expect(getActiveHitboxes(result, 1)).toHaveLength(1);
    expect(getActiveHitboxes(result, 2)).toHaveLength(0);
    expect(simulate(mod, move, { whiff: true }).scene!.shots.map(s => s.start)).toEqual([8]);
    expect(move.windows[0].length).toBe(2);
  });

  it('keeps the attack clock separate from intros, follows an explicit branch, then exits on a state change', async () => {
    const { mod, move } = await recovery(`
      set_window_value(AT_USPECIAL, 2, AG_WINDOW_LENGTH, 12);`, {
      'scripts/update.gml': 'if get_gameplay_time() < 5 || game_time < 5 set_state(PS_IDLE);',
      'scripts/attack_update.gml': `
        if window==1 && state_timer==2 window_goto(2);
        if window==2 {
          vsp=ease_quadIn(0,-12,window_timer,2);
          if window_timer==2 set_state(PS_PRATFALL);
        }`,
    });
    const scene = simulate(mod, move, { movement: true }).scene!;
    expect(scene.sourceFrames).toEqual([0, 1, 5, 6]);
    expect(scene.positions.map(p => p.dy)).toEqual([0, 0, -3, -15]);
  });

  it('reuses expired instances during long charges without dropping the release shot', async () => {
    const { mod, move } = await fixture({
      'scripts/set_attack.gml': 'set_window_value(attack,1,AG_WINDOW_LENGTH,110);',
      'scripts/attack_update.gml': 'if special_down || special_released create_hitbox(attack,1,x,y);',
    });
    const scene = simulate(mod, move, { hold: 105 }).scene!;
    expect(scene.shots).toHaveLength(106);
    expect(scene.shots.at(-1)?.start).toBe(105);
    expect(scene.limited).toBe(false);
  });

  it.each([8, 10])('ends a long type %i window on landing even when displacement is hidden', async type => {
    const { mod, move } = await recovery(`
      set_attack_value(AT_USPECIAL, AG_NUM_WINDOWS, 2);
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_LENGTH, 600);
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_TYPE, ${type});
      set_window_value(AT_USPECIAL, 1, AG_WINDOW_VSPEED, -2);
      set_window_value(AT_USPECIAL, 2, AG_WINDOW_LENGTH, 1);`);
    const scene = simulate(mod, move, { movement: true }).scene!;
    expect(scene.positions.map(p => p.dy)).toEqual([-2, -3, -3, -2, 0, 0]);
    expect(scene.sourceFrames).toEqual([0, 1, 2, 3, 4, 600]);
    expect(simulate(mod, move).scene!.sourceFrames).toEqual(scene.sourceFrames);
    expect(scene.limited).toBe(false);
  });
});

describe('Scripted scene playback', () => {
  it('snapshots repeated shots, advances after recovery and scrubs deterministically', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': `
        if window_timer == 1 create_hitbox(attack,1,x+10,y-8);
        if window_timer == 3 && special_down {
          set_hitbox_value(attack,1,HG_PROJECTILE_HSPEED,9);
          create_hitbox(attack,1,x+30,y-5);
        }`,
    });
    const result = simulate(mod, move, { hold: 5 });
    expect(result.scene!.shots.map(s => s.start)).toEqual([0, 2]);
    expect(getEffectiveTotalFrames(result)).toBe(10);
    expect(getActiveProjectiles(result, 3).map(p => p.x)).toEqual([16, 39]);
    expect(getActiveProjectiles(result, 9)[0].x).toBe(93);
    expect(getActiveProjectiles(result, 3).map(p => p.x)).toEqual([16, 39]);
    expect(simulate(mod, move).scene!.shots).toHaveLength(1);
    expect(move.totalFrames).toBe(5);
    expect(move.hitboxes[0].projectile?.hspeed).toBe(2);
  });

  it('runs nested events, records movement and leaves launched shots in world space', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': 'user_event(2);',
      'scripts/user_event2.gml': 'hsp=3; if window_timer==1 create_hitbox(attack,1,x,y);',
    });
    const result = simulate(mod, move, { movement: true });
    expect(getSimulatedOffset(result, 6, true).dx).toBe(15);
    expect(result.scene!.distance).toBe(15);
    expect(getActiveProjectiles(result, 6)[0].x + 15).toBe(12);
  });

  it('initializes an article, updates its sprite and removes it', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': 'if window_timer==2 item=instance_create(x+20,y,"obj_article2");',
      'scripts/article2_init.gml': 'sprite_index=sprite_get("test"); image_index=0;',
      'scripts/article2_update.gml': 'image_index++; if image_index==3 instance_destroy();',
    });
    const scene = simulate(mod, move).scene!;
    expect(scene.layers[1][0]).toMatchObject({ x: 20, index: 1 });
    expect(scene.layers[2][0].index).toBe(2);
    expect(scene.layers[3]).toHaveLength(0);
  });

  it('dispatches a second player attack in its own scope', async () => {
    const { mod, move } = await fixture({
      'scripts/update.gml': 'if !partner && !secondary { partner=instance_create(40,0,"oPlayer"); partner.secondary=1; }',
      'scripts/set_attack.gml': 'with partner { x=other.x+50; set_attack(other.attack); }',
      'scripts/attack_update.gml': 'if secondary && window_timer==2 create_hitbox(attack,1,x,y);',
    });
    const scene = simulate(mod, move).scene!;
    expect(scene.layers[0][0].x).toBe(50);
    expect(scene.shots[0].points[0].x).toBe(50);
    expect(scene.shots).toHaveLength(1);
  });

  it('applies runtime launch velocity, gravity and scripted floor bounces', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': `
        if window_timer==1 {
          set_hitbox_value(attack,1,HG_PROJECTILE_VSPEED,2);
          set_hitbox_value(attack,1,HG_PROJECTILE_GRAVITY,1);
          create_hitbox(attack,1,x,y-5);
        }`,
      'scripts/hitbox_update.gml': 'if place_meeting(x,y,solids) vsp=-3;',
    });
    const scene = simulate(mod, move).scene!;
    expect(scene.shots[0].points.slice(0, 4).map(p => p.y)).toEqual([-5, -3, 0, -3]);
    expect(scene.action).toBe(5);
    expect(scene.duration).toBe(8);
    const dropped = simulate(mod, move, { floor: false }).scene!;
    expect(dropped.shots[0].points.slice(0, 4).map(p => p.y)).toEqual([-5, -3, 0, 4]);
  });

  it('keeps a linear preview available when a script skips a window', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': 'if window==1 && !special_down window=2; else if window==2 && window_timer==1 create_hitbox(attack,1,x,y);',
    });
    const w = move.windows[0];
    move.windows.push({ ...w, index: 2, startFrame: 5, endFrame: 9 });
    move.totalFrames = 10;
    expect(simulate(mod, move).scene!.shots[0].start).toBe(1);
    expect(simulate(mod, move, { linear: true }).scene!.shots[0].start).toBe(5);
    expect(simulate(mod, move, { hold: 2 }).scene!.shots[0].start).toBe(3);
  });

  it('stops downward motion at the stage without clipping upward motion', async () => {
    const { mod, move } = await fixture({ 'scripts/attack_update.gml': 'vsp = window_timer==1 ? -3 : 2;' });
    const result = simulate(mod, move, { movement: true });
    expect(result.scene!.positions.map(p => p.dy)).toEqual([-3, -1, 0, 0, 0]);
    expect(result.scene!.distance).toBe(6);
    expect(simulate(mod, move, { movement: true, floor: false }).scene!.positions.at(-1)?.dy).toBe(5);
  });

  it('finds an input-gated partner and filters its hits without changing playback time', async () => {
    const { mod, move } = await fixture({
      'scripts/update.gml': 'if !partner && !secondary { partner=instance_create(30,0,"oPlayer"); partner.secondary=1; }',
      'scripts/attack_update.gml': `
        if !secondary && window_timer>1 && attack_pressed with partner set_attack(other.attack);
        if secondary vsp=5;
      `,
    });
    const base = { ...move.hitboxes[0], type: 1, projectile: null, index: 3 };
    move.hitboxes = [base];
    const partner = { ...move, hitboxes: [{ ...base, index: 1, dynamicOnly: false, startFrame: 0, endFrame: 1 }] };
    mod.forms = [{ id: 'secondary', trigger: { kind: 'var', varName: 'secondary', value: 1, key: 'secondary', label: 'secondary', triggerDesc: 'secondary = 1', isBool: true }, label: 'secondary', isDefault: false, triggerDesc: 'secondary = 1', affectedAttacks: 1, stats: mod.stats, moves: [partner] }];
    // The creator assigns the role after instance_create returns.
    const result = simulate(mod, move);
    expect(result.scene!.repeat).toBe(true);
    expect(result.scene!.cards![0]).toMatchObject({ sourceIndex: 1, index: 3, sourcePlayer: 2 });
    expect(result.scene!.melee[3][0].index).toBe(3);
    expect(result.scene!.layers.flat().every(l => l.y <= 0)).toBe(true);
    expect(focusScene(result, 'main').scene!.melee.flat()).toHaveLength(0);
    expect(focusScene(result, 'extra').scene!.melee.flat()).toHaveLength(2);
    expect(focusScene(result, 'extra').scene!.duration).toBe(result.scene!.duration);
    expect(simulate(mod, move, { repeat: false }).scene!.melee.flat()).toHaveLength(0);
  });

  it('toggles the same plane for ground queries, players and grounded articles', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': `
        if window_timer==1 item=instance_create(x,y,"obj_article2");
        hsp=ground_at_pos(x,y+1); vsp=3;`,
      'scripts/article2_init.gml': 'sprite_index=sprite_get("test"); can_be_grounded=1; vsp=3;',
    });
    const atFrameTwo = (floor: boolean) => {
      const scene = simulate(mod, move, { movement: true, floor }).scene!;
      return [scene.positions[1], scene.layers[1][0].y];
    };
    expect(atFrameTwo(true)).toEqual([{ dx: 2, dy: 0 }, 0]);
    expect(atFrameTwo(false)).toEqual([{ dx: 0, dy: 6 }, 3]);
    expect(atFrameTwo(true)).toEqual([{ dx: 2, dy: 0 }, 0]);
  });

  it('detects an exact-frame shield follow-up to a different attack without unbound cards', async () => {
    const { mod, move } = await fixture({
      'scripts/update.gml': 'if !partner && !secondary { partner=instance_create(30,0,"oPlayer"); partner.secondary=1; }',
      'scripts/attack_update.gml': 'if !secondary && window_timer==3 user_event(1);',
      'scripts/user_event1.gml': 'if shield_pressed with partner set_attack(AT_FTILT);',
    });
    const hit = { ...move.hitboxes[0], type: 1, projectile: null, dynamicOnly: false, startFrame: 0, endFrame: 0 };
    mod.moves.push({ ...move, id: 'ftilt', atkId: 4, atkConst: 'AT_FTILT', hitboxes: [hit] });
    move.hitboxes = [];
    const s = simulate(mod, move).scene!;
    expect(s.automatic).toBe(true);
    expect(s.input).toEqual({ button: 'shield', kind: 'press', frame: 2 });
    expect(s.partnerAttacks).toEqual([{ player: 2, move: 'AT_FTILT', frame: 2 }]);
    expect(s.melee[2][0]).toMatchObject({ sourcePlayer: 2, sourceIndex: 1 });
    expect(simulate(mod, move, { followUp: 'off' }).scene!.partnerAttacks).toEqual([]);
    expect(simulate(mod, move, { hold: 15 }).scene!.partnerAttacks).toEqual([]);
  });

  it('lets an idle partner read the owner input and start on release', async () => {
    const { mod, move } = await fixture({
      'scripts/update.gml': `
        if !partner && !secondary {
          partner=instance_create(0,0,"oPlayer"); partner.secondary=1; partner.boss=id;
        }
        if secondary {
          if boss.special_down charge++;
          else if charge>=40 && !started {started=1;set_attack(AT_NSPECIAL);}
        }`,
    });
    move.totalFrames = 55;
    Object.assign(move.windows[0], { length: 55, endFrame: 54 });
    const result = simulate(mod, move).scene!;
    expect(result.input).toMatchObject({ kind: 'hold', button: 'special', duration: 45 });
    expect(result.partnerAttacks).toEqual([{ player: 2, move: 'AT_NSPECIAL', frame: 45 }]);
    expect(simulate(mod, move, { followUp: 'off' }).scene!.partnerAttacks).toEqual([]);
  });

  it('keeps the projectile schedule and count local to each player', async () => {
    const { mod, move } = await fixture({
      'scripts/update.gml': 'if !partner && !secondary { partner=instance_create(20,0,"oPlayer"); partner.secondary=1; }',
      'scripts/set_attack.gml': `
        set_num_hitboxes(attack,1+secondary);
        set_hitbox_value(attack,1,HG_WINDOW,1);
        set_hitbox_value(attack,1,HG_WINDOW_CREATION_FRAME,1+secondary);
        set_hitbox_value(attack,2,HG_WINDOW,1);
        if !secondary with partner set_attack(other.attack);`,
    });
    move.hitboxes.push({ ...move.hitboxes[0], index: 2 });
    const scene = simulate(mod, move).scene!;
    expect(scene.shots.map(s => [s.hitbox.sourcePlayer ?? 1, s.start])).toEqual([[2, 0], [1, 1], [2, 2]]);
    expect(scene.input).toBeUndefined();
  });

  it('tracks a scripted entry window and forward jump on the partner only', async () => {
    const { mod, move } = await fixture({
      'scripts/update.gml': 'if !partner && !secondary { partner=instance_create(30,0,"oPlayer"); partner.secondary=1; }',
      'scripts/set_attack.gml': 'if !secondary with partner {set_attack(other.attack); window=2;}',
      'scripts/attack_update.gml': `
        if secondary && window==2 window_goto(3);
        if secondary && window==3 && window_timer==1 create_hitbox(attack,1,x,y);`,
    });
    const w = move.windows[0];
    move.windows.push({ ...w, index: 2, startFrame: 5, endFrame: 9 }, { ...w, index: 3, startFrame: 10, endFrame: 14 });
    move.totalFrames = 15;
    const playback = simulate(mod, move).scene!;
    expect(playback.shots[0].start).toBe(1);
    expect(playback.sourceFrames).toEqual(Array.from({ length: 15 }, (_, i) => i));
    expect(simulate(mod, move, { linear: true }).scene!.shots[0].start).toBe(10);
  });

  it('discards speculative input when only an article appears', async () => {
    const { mod, move } = await fixture({
      'scripts/update.gml': 'if !partner && !secondary { partner=instance_create(30,0,"oPlayer"); partner.secondary=1; }',
      'scripts/attack_update.gml': 'if jump_pressed item=instance_create(0,0,"obj_article2");',
      'scripts/article2_init.gml': 'sprite_index=sprite_get("test");',
    });
    const scene = simulate(mod, move).scene!;
    expect(scene.hasPartner).toBe(true);
    expect(scene.input).toBeUndefined();
    expect(scene.layers.flat()).toHaveLength(0);
    expect(simulate(mod, move, { followUp: 'jump' }).scene!.layers[0]).toHaveLength(1);
  });

  it('releases inputs after recovery and lets a long partner animation finish normally', async () => {
    const { mod, move } = await fixture({
      'scripts/update.gml': 'if !partner && !secondary { partner=instance_create(0,0,"oPlayer"); partner.secondary=1; partner.boss=id; }',
      'scripts/set_attack.gml': 'if !secondary with partner set_attack(other.attack);',
      'scripts/attack_update.gml': `
        if secondary && window_timer==2 && state_timer<130 window_timer=1;
        if secondary && state_timer==16 && !boss.special_down create_hitbox(attack,1,x,y);`,
    });
    const scene = simulate(mod, move, { hold: 15 }).scene!;
    expect(scene.action).toBe(5);
    expect(scene.shots[0].start).toBe(15);
    expect(scene.duration).toBe(133);
    expect(scene.limited).toBe(false);
  });

  it('treats floor=false as airborne start and exposes canHold only when hold input is read', async () => {
    const { mod, move } = await fixture({
      'scripts/set_attack.gml': 'if free create_hitbox(attack,1,12,-10);',
      'scripts/attack_update.gml': 'if special_down hsp=2;',
    });
    const grounded = simulate(mod, move, { floor: true }).scene!;
    const airborne = simulate(mod, move, { floor: false }).scene!;
    expect(grounded.shots).toHaveLength(0);
    expect(airborne.shots).toHaveLength(1);
    expect(grounded.canHold).toBe(true);

    const plain = await fixture({ 'scripts/attack_update.gml': 'hsp=1;' });
    expect(simulate(plain.mod, plain.move).scene!.canHold).toBe(false);
  });

  it('enforces finite floor bounds for ground_at_pos and ledge movement', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': 'hsp=10; vsp=3; if window_timer==4 && !ground_at_pos(x,y+1) create_hitbox(attack,1,x,y);',
    });
    // Cannot go off ledge: stops at floorRight = 20 and stays grounded
    move.offLedge = false;
    const clamped = simulate(mod, move, { movement: true, floor: true, floorLeft: -20, floorRight: 20 }).scene!;
    expect(clamped.positions.at(-1)).toEqual({ dx: 20, dy: 0 });
    expect(clamped.shots).toHaveLength(0);

    // Allowed off ledge: passes floorRight = 20, drops below Y=0, and ground_at_pos returns 0
    move.offLedge = true;
    const dropped = simulate(mod, move, { movement: true, floor: true, floorLeft: -20, floorRight: 20 }).scene!;
    expect(dropped.positions.at(-1)!.dx).toBeGreaterThan(20);
    expect(dropped.positions.at(-1)!.dy).toBeGreaterThan(0);
    expect(dropped.shots).toHaveLength(1);
  });

  it('runs hit_player.gml on melee hits in hit mode to unlock follow-up projectiles, and skips it in whiff mode', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'confirmed = 0;',
      'scripts/hit_player.gml': 'if my_hitboxID.attack == AT_NSPECIAL && my_hitboxID.hbox_num == 2 confirmed = 1;',
      'scripts/attack_update.gml': 'if confirmed && window_timer == 4 create_hitbox(AT_NSPECIAL, 1, 40, -20);',
    });
    // Make hitbox #1 dynamic-only projectile, add melee hitbox #2 active on frame 1
    move.hitboxes[0].window = 0;
    move.hitboxes[0].dynamicOnly = true;
    move.hitboxes[0].startFrame = null;
    move.hitboxes[0].endFrame = null;
    move.hitboxes.push({
      ...move.hitboxes[0],
      index: 2, name: 'Hitbox #2', type: 1, projectile: null,
      window: 1, dynamicOnly: false, startFrame: 1, endFrame: 2, whiffStartFrame: 1, whiffEndFrame: 2,
    });
    const onHit = simulate(mod, move, { whiff: false }).scene!;
    expect(onHit.shots).toHaveLength(1);
    expect(onHit.shots[0].start).toBe(3);
    const onWhiff = simulate(mod, move, { whiff: true }).scene!;
    expect(onWhiff.shots).toHaveLength(0);
  });

  it('draws all melee boxes but fires one hit effect per group at the selected contact', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'spark = hit_fx_create(sprite_get("test"), 1);',
      'scripts/hit_player.gml': `
        var fx = spawn_hit_fx(hit_player_obj.x, hit_player_obj.y - 35, spark);
        fx.draw_angle = random_func(4, 720, true);`,
      'scripts/attack_update.gml': 'if window_timer == 4 attack_end();',
    });
    const melee = { ...move.hitboxes[0], type: 1, projectile: null, dynamicOnly: false,
      group: 0, startFrame: 0, endFrame: 0, priority: 7, x: 100, y: -145 };
    move.hitboxes = [
      { ...melee, index: 3, priority: 5, x: 35, y: -65 },
      { ...melee, index: 4, x: 115, y: -160 },
      { ...melee, index: 1 },
      { ...melee, index: 2, priority: 6, x: 75, y: -110 },
      { ...melee, index: 5, startFrame: 1, endFrame: 1 },
      { ...melee, index: 6, startFrame: 2, endFrame: 2, group: 1, y: -5 },
      { ...melee, index: 7, startFrame: 3, endFrame: 3 },
      { ...melee, index: 8, startFrame: 4, endFrame: 4, group: -1 },
      { ...melee, index: 9, startFrame: 4, endFrame: 4, group: -1 },
    ];
    const result = simulate(mod, move);
    const layers = result.scene!.layers;
    expect(getActiveHitboxes(result, 0)).toHaveLength(4);
    expect(layers.map(row => row.length)).toEqual([1, 0, 1, 1, 2]);
    expect(layers[0][0]).toMatchObject({ x: 100, y: -145, scaleX: 1, scaleY: 1 });
    expect(layers[2][0].y).toBe(-35);
    expect(simulate(mod, move, { whiff: true }).scene!.layers.flat()).toHaveLength(0);
  });

  it('replays random_func by player, frame and index, with optional flooring', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'spark = hit_fx_create(sprite_get("test"), 1);',
      'scripts/attack_update.gml': `
        var fx = spawn_hit_fx(x + random_func(4, 100, false), y + random_func(4, 100, true), spark);
        fx.draw_angle = random_func(0, 360, true);`,
    });
    const sample = () => simulate(mod, move).scene!.layers.map(row => {
      const { x, y, angle } = row[0];
      expect(y).toBe(Math.floor(x));
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(100);
      expect(Number.isInteger(angle)).toBe(true);
      expect(angle).toBeGreaterThanOrEqual(0);
      expect(angle).toBeLessThan(360);
      return [x, y, angle];
    });
    const frames = sample();
    expect(sample()).toEqual(frames);
    expect(new Set(frames.map(f => f[2])).size).toBeGreaterThan(1);
    expect(frames[0][2]).not.toBe(Math.floor(frames[0][0]! * 3.6));
  });

  it('sets free=0 when a falling projectile lands on the floor so hitbox_update can spawn articles and follow-up hitboxes', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': 'if window_timer == 1 { var b = create_hitbox(attack, 1, x + 10, y - 4); b.vsp = 2; b.grav = 1; }',
      'scripts/hitbox_update.gml': 'if !free { destroyed = 1; instance_create(x, y, "obj_article1"); }',
      'scripts/article1_init.gml': 'sprite_index = sprite_get("test"); image_index = 0;',
      'scripts/article1_update.gml': 'image_index = (image_index + 1) % image_number;',
    });
    move.hitboxes[0].projectile!.groundBehavior = -1;
    const grounded = simulate(mod, move, { floor: true }).scene!;
    expect(grounded.shots[0].points.length).toBeLessThan(8);
    expect(grounded.layers.some(row => row.some(l => l.kind === 'article'))).toBe(true);
    const airborne = simulate(mod, move, { floor: false }).scene!;
    expect(airborne.layers.some(row => row.some(l => l.kind === 'article'))).toBe(false);
  });

  it('plays custom hit_fx_create/spawn_hit_fx VFX and pre_draw/post_draw sprite layers', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'my_fx = hit_fx_create(sprite_get("test"), 4);',
      'scripts/attack_update.gml': 'if window_timer == 2 { var fx = spawn_hit_fx(x + 30, y - 20, my_fx); fx.spr_dir = -1; }',
      'scripts/pre_draw.gml': 'shader_start(); draw_sprite_ext(sprite_get("test"), image_index, x, y - 10, 2, 2, 0, c_white, 1); shader_end();',
      'scripts/post_draw.gml': 'gpu_set_fog(true, c_white, 0, 0); draw_sprite_ext(sprite_get("test"), 0, x, y, 2, 2, 0, c_black, 1); gpu_set_fog(false, c_white, 0, 0); draw_sprite_ext(sprite_get("test"), image_index, x, y - 12, 2, 2, 15, c_white, 1);',
    });
    const scene = simulate(mod, move).scene!;
    // Frame 0 has pre_draw (behind) and post_draw (front, skipping fogged call)
    expect(scene.layers[0].filter(l => l.kind === 'draw')).toHaveLength(2);
    expect(scene.layers[0].find(l => l.behind)?.y).toBe(-10);
    expect(scene.layers[0].find(l => !l.behind && l.kind === 'draw')?.angle).toBe(15);
    // Frame 1 spawns hit_fx with spr_dir = -1
    const fxLayer = scene.layers[1].find(l => l.kind === 'fx');
    expect(fxLayer).toMatchObject({ x: 30, y: -20, scaleX: -1, scaleY: 1 });
    expect(scene.hasExtras).toBe(false);
  });

  it('records owner-gated projectile rotation, trail and collision data separately from knockback', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'trail_fx = hit_fx_create(sprite_get("test"), 2);',
      'scripts/attack_update.gml': `if window_timer == 1 {
        var b = create_hitbox(attack, 1, x, y - 100); b.hsp = 0; b.vsp = 18;
      }`,
      'scripts/hitbox_update.gml': `if player_id.player == orig_player {
        if hitbox_timer == 2 { hsp = -10; vsp = 10; spr_dir = -1; }
        proj_angle = darctan2(-vsp * spr_dir, hsp * spr_dir);
        image_xscale = 0.4; image_yscale = 0.25; kb_angle = 90;
        var trail = spawn_hit_fx(x, y, player_id.trail_fx);
        trail.draw_angle = proj_angle;
      }`,
    });
    const result = simulate(mod, move);
    expect(result.scene!.shots[0].hitbox.projectile).toMatchObject({ hspeed: 0, vspeed: 18 });
    expect(move.hitboxes[0].projectile?.hspeed).toBe(2);
    expect(getActiveProjectiles(result, 2)[0]).toMatchObject({ spriteAngle: 45, facing: -1 });
    expect(getActiveProjectiles(result, 1)[0]).toMatchObject({
      x: 0, y: -82, spriteAngle: -90, facing: 1, hitbox: { w: 80, h: 50, angle: 90 },
    });
    expect(result.scene!.layers[1][0]).toMatchObject({ kind: 'fx', angle: -90 });
  });

  it('leaves unrotated artwork upright and excludes trails beyond the blast zone', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'trail_fx = hit_fx_create(sprite_get("test"), 2);',
      'scripts/attack_update.gml': 'if window_timer == 1 { var b = create_hitbox(attack,1,x,y); b.hsp=0; b.vsp=100; b.length=25; }',
      'scripts/hitbox_update.gml': 'spawn_hit_fx(x,y,player_id.trail_fx);',
    });
    const result = simulate(mod, move, { floor: false });
    expect(getActiveProjectiles(result, 2)[0].spriteAngle).toBe(0);
    expect(result.scene!.shots[0].points).toHaveLength(5);
    expect(result.scene!.duration).toBe(6);
  });

  it('slides, passes through or reflects at the floor according to grounds', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': 'if window_timer == 1 { var b = create_hitbox(attack, 1, x, y - 4); b.hsp = 10; b.vsp = 2; b.grav = 0.5; b.length = 20; }',
    });
    // groundBehavior = 0: lands at y=0, slides to x=30, then drops past floorRight=30
    move.hitboxes[0].projectile!.groundBehavior = 0;
    const sliding = simulate(mod, move, { floor: true, floorLeft: -30, floorRight: 30 }).scene!;
    const pts = sliding.shots[0].points;
    expect(pts.length).toBe(20);
    expect(pts[3]).toMatchObject({ x: 30, y: 0 });
    expect(pts[6].y).toBeGreaterThan(0);

    move.hitboxes[0].projectile!.groundBehavior = 1;
    expect(simulate(mod, move).scene!.shots[0].points[2].y).toBe(0.5);

    move.hitboxes[0].projectile!.groundBehavior = 2;
    const bounced = simulate(mod, move, { floor: true }).scene!.shots[0].points;
    expect(bounced).toHaveLength(20);
    expect(bounced.slice(0, 5).map(p => p.y)).toEqual([-4, -2, 0, -2.5, -4.5]);
    expect(bounced[3].x).toBe(30);
    expect(simulate(mod, move, { floor: false }).scene!.shots[0].points[2].y).toBe(0.5);
  });

  it('respects runtime changes to the bounce setting', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': `
        if window_timer == 1 {
          set_hitbox_value(attack, 1, HG_PROJECTILE_GROUND_BEHAVIOR, 2);
          var b = create_hitbox(attack, 1, x, y - 2); b.vsp = 2;
        }`,
      'scripts/hitbox_update.gml': 'if hitbox_timer == 2 { grounds = 1; vsp = 4; }',
    });
    expect(simulate(mod, move).scene!.shots[0].points.slice(0, 4).map(p => p.y)).toEqual([-2, 0, -2, 2]);
  });

  it('loops the default pose and hurtbox from the frame after recovery while the shot continues', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'idle_anim_speed = 0.5;',
      'scripts/attack_update.gml': 'if window_timer == 2 { var b = create_hitbox(attack, 1, x, y - 4); b.length = 24; }',
      'scripts/post_draw.gml': 'draw_sprite(sprite_get("idle"), 0, x, y);',
    }, ['sprites/idle_strip4.png', 'sprites/idle_hurt.png', 'sprites/pratfall_strip4.png']);
    move.hurtboxSprite = move.sprite;
    const result = simulate(mod, move);
    expect(result.scene!.action).toBe(5);
    expect(getPoseAtFrame(result, 4)).toBe(result);
    expect(result.scene!.layers[4].some(l => l.kind === 'draw')).toBe(true);
    expect(result.scene!.layers[5]).toHaveLength(0);
    expect(getPoseAtFrame(result, 5).sprite?.key).toBe('idle');
    expect(getPoseAtFrame(result, 5).hurtboxSprite?.key).toBe('idle_hurt');
    expect([5, 6, 7, 12, 13].map(f => getSpriteFrameIndex(result, f))).toEqual([0, 0, 1, 3, 0]);
    expect(getActiveProjectiles(result, 13)[0].x).toBe(24);
    expect(getPoseAtFrame(simulate(mod, move, { floor: false }), 5).sprite?.key).toBe('pratfall');
    move.totalFramesWhiff = move.windows[0].whiffLength = 7;
    move.windows[0].whiffEndFrame = 6;
    const whiff = simulate(mod, move, { whiff: true });
    expect(getPoseAtFrame(whiff, 6)).toBe(whiff);
    expect(getPoseAtFrame(whiff, 7).sprite?.key).toBe('idle');
  });

  it.each([
    [20, 0, 700, 0], [-20, 0, -700, 0], [0, -20, 0, -500], [0, 20, 0, 400],
  ])('ends a long shot at the world boundary with speed (%i, %i)', async (vx, vy, x, y) => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': `if window_timer == 1 {
        var b = create_hitbox(attack, 1, x, y); b.hsp = ${vx}; b.vsp = ${vy}; b.length = 9999;
      }`,
    });
    const scene = simulate(mod, move, { floor: false }).scene!;
    expect(scene.shots[0].points.at(-1)).toMatchObject({ x, y });
    expect(scene.duration).toBe(scene.shots[0].points.length);
    expect(scene.limited).toBe(false);
  });

  it('keeps the original projectile length and never truncates the owner recovery', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 9999);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_HSPEED, 100);`,
    });
    const scene = simulate(mod, move).scene!;
    expect(scene.shots[0].hitbox.lifetime).toBe(9999);
    expect(scene.shots[0].points).toHaveLength(8);
    expect(scene.duration).toBe(20);
    expect(scene.action).toBe(20);
  });

  it('follows the moved ledge, allowing the whole sprite and hitbox to leave', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': `if window_timer == 1 {
        var b = create_hitbox(attack, 1, x + get_stage_data(SD_WIDTH), y - 1); b.hsp = 10; b.length = 500;
      }`,
    });
    const opts = { floorLeft: -50, floorRight: 100 };
    move.hitboxes[0].projectile!.spriteOffset = [23, 16];
    const shot = simulate(mod, move, opts).scene!.shots[0];
    expect(shot.points[0].x).toBe(150);
    expect(shot.points.at(-1)?.x).toBe(420);
    move.hitboxes[0].w = 70;
    expect(simulate(mod, move, opts).scene!.shots[0].points.at(-1)?.x).toBe(430);
  });

  it('keeps scripted returns, trims the final exit and preserves the cap for stationary traps', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': 'if window_timer==1 { var b=create_hitbox(attack,1,x,y-5); b.hsp=100; b.length=9999; }',
      'scripts/hitbox_update.gml': 'if hitbox_timer == 10 hsp = -100;',
    });
    const result = simulate(mod, move);
    expect(getActiveProjectiles(result, 20)[0].x).toBe(0);
    expect(result.scene!.shots[0].points.at(-1)?.x).toBe(-700);
    expect(result.scene!.duration).toBe(28);
    expect(result.scene!.limited).toBe(false);
    const trap = await fixture({
      'scripts/attack_update.gml': 'if window_timer==1 { var b=create_hitbox(attack,1,x,y); b.hsp=0; b.length=9999; }',
    });
    expect(simulate(trap.mod, trap.move).scene).toMatchObject({ duration: 1200, limited: true });
  });

  it('bounds looping scripts', async () => {
    const { mod, move } = await fixture({ 'scripts/attack_update.gml': 'while true { x++; }' });
    expect(simulate(mod, move).scene!.limited).toBe(true);
  });

  it('draws articles at 1x by default even when small_sprites is enabled and respects article scale/facing', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'small_sprites = true;',
      'scripts/attack_update.gml': 'if window_timer == 1 { instance_create(x - 20, y, asset_get("obj_article1")); }',
      'scripts/article1_init.gml': 'sprite_index = sprite_get("test"); spr_dir = -1; uses_shader = true;',
      'scripts/article1_update.gml': 'if state_timer == 1 { image_xscale = 1.5; image_yscale = 2; } state_timer++;',
    });
    expect(mod.drawScale).toBe(2);
    const layers = simulate(mod, move).scene!.layers;
    const f0 = layers[0].find(l => l.kind === 'article');
    const f1 = layers[1].find(l => l.kind === 'article');
    expect(f0).toMatchObject({ scaleX: -1, scaleY: 1, applyPalette: true });
    expect(f1).toMatchObject({ scaleX: -1.5, scaleY: 2, applyPalette: true });
  });

  it('returns -1 from array_find_index when absent so unmatched attack branches stay inactive', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': `
        if array_find_index([AT_FSTRONG, AT_USTRONG], attack) != -1 && window == 1 { y += 5; }
        if array_find_index([AT_FSTRONG, AT_NSPECIAL], attack) == 1 && window == 1 && window_timer == 1 { hsp = 4; }
      `,
    });
    const scene = simulate(mod, move, { movement: true, floor: true }).scene!;
    expect(scene.positions.every(p => p.dy === 0)).toBe(true);
    expect(scene.positions.at(-1)!.dx).toBeGreaterThan(0);
  });

  it('holds AG_STRONG_CHARGE_WINDOW, ramps strong_charge, flashes strong_flashing, and supports script resets', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 2);
        set_attack_value(AT_NSPECIAL, AG_STRONG_CHARGE_WINDOW, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LENGTH, 5);
        set_num_hitboxes(AT_NSPECIAL, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 6);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 16);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 16);
      `,
      'scripts/init.gml': 'charge_level = 0;',
      'scripts/attack_update.gml': `
        if window == 1 && strong_charge > 30 && charge_level < 2 {
          strong_charge = 0;
          charge_level += 1;
        }
        if window == 2 && window_timer == 1 {
          set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LENGTH, 5 + charge_level * 5);
        }
      `,
    });
    const tap = simulate(mod, move, { strongCharge: 0 }).scene!;
    const half = simulate(mod, move, { strongCharge: 35 }).scene!;
    const full = simulate(mod, move, { strongCharge: 70 }).scene!;
    expect(tap.action).toBe(11);
    expect(tap.strongFlashing!.some(Boolean)).toBe(false);
    // 35f hold reaches charge_level 1 (+5f window 2)
    expect(half.action).toBe(11 + 35 + 5);
    expect(half.strongFlashing!.some(Boolean)).toBe(true);
    expect(half.strongFlashing!.at(-1)).toBe(false);
    // 70f hold resets strong_charge twice -> charge_level 2 (+10f window 2)
    expect(full.action).toBe(11 + 70 + 10);
  });

  it('scales strong attack damage/knockback by strong_charge and applies runtime set_hitbox_value overrides', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 2);
        set_attack_value(AT_NSPECIAL, AG_STRONG_CHARGE_WINDOW, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 5);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LENGTH, 6);
        set_num_hitboxes(AT_NSPECIAL, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 3);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_X, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_Y, -20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_DAMAGE, 10);
        set_hitbox_value(AT_NSPECIAL, 1, HG_BASE_KNOCKBACK, 8);
        set_hitbox_value(AT_NSPECIAL, 1, HG_KNOCKBACK_SCALING, 1);
      `,
      'scripts/attack_update.gml': `
        if window == 2 && window_timer == 1 && strong_charge >= 60 {
          set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 90);
        }
      `,
    });
    const tap = simulate(mod, move, { strongCharge: 0 });
    const full = simulate(mod, move, { strongCharge: 60 });
    expect(tap.maxDamage).toBe(10);
    expect(full.maxDamage).toBe(16);
    const fullBox = full.scene!.cards![0];
    expect(fullBox.damage).toBe(16);
    expect(fullBox.bkb).toBe(10);
    expect(fullBox.kbs).toBe(1.25);
    expect(fullBox.w).toBe(90);
  });

  it('gives update.gml 0-based window_timer on the first frame while attack_update.gml stays 1-based', async () => {
    const { mod, move } = await fixture({
      'scripts/update.gml': 'if attack == AT_NSPECIAL && window == 1 && window_timer == 0 { create_hitbox(attack, 1, x + 10, y - 20); }',
      'scripts/attack_update.gml': 'if window == 1 && window_timer == 1 { create_hitbox(attack, 1, x + 30, y - 20); }',
    });
    const scene = simulate(mod, move).scene!;
    expect(scene.shots).toHaveLength(2);
    expect(scene.shots[0].start).toBe(0);
    expect(scene.shots[0].points[0]).toMatchObject({ x: 10, y: -20 });
    expect(scene.shots[1].start).toBe(0);
    expect(scene.shots[1].points[0]).toMatchObject({ x: 30, y: -20 });
  });

  it('executes article pre_draw and post_draw scripts even when sprite_index is unset', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': 'if window_timer == 1 { instance_create(x + 25, y - 15, "obj_article1"); }',
      'scripts/article1_init.gml': 'visible = true;',
      'scripts/article1_pre_draw.gml': 'draw_sprite(sprite_get("bomb"), 0, x, y);',
      'scripts/article1_post_draw.gml': 'draw_sprite_ext(sprite_get("glow"), 0, x, y - 5, 1, 1, 0, c_white, 0.5);',
    }, ['sprites/bomb_strip2.png', 'sprites/glow_strip1.png']);
    const scene = simulate(mod, move).scene!;
    const frameLayers = scene.layers[1] ?? [];
    const artLayers = frameLayers.filter(l => l.kind === 'article');
    expect(artLayers.map(l => l.sprite.name)).toEqual(['bomb', 'glow']);
    expect(artLayers[0]).toMatchObject({ x: 25, y: -15 });
    expect(artLayers[1]).toMatchObject({ x: 25, y: -20, alpha: 0.5 });
  });

  it('renders bm_add layers as additive instead of dropping them', async () => {
    const { mod, move } = await fixture({
      'scripts/post_draw.gml': `
        gpu_set_blendmode(bm_add);
        draw_sprite(sprite_get("flash"), 0, x + 5, y - 10);
        gpu_set_blendmode(bm_normal);
        draw_sprite(sprite_get("flash"), 0, x + 15, y - 10);
      `,
    }, ['sprites/flash_strip1.png']);
    const scene = simulate(mod, move).scene!;
    const layers = scene.layers[0] ?? [];
    expect(layers).toHaveLength(2);
    expect(layers[0].additive).toBe(true);
    expect(layers[1].additive).toBeFalsy();
  });

  it('tracks dynamic projectile sprite/scale/angle/alpha and hit_fx motion/scale/shader', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'my_fx = hit_fx_create(sprite_get("spark"), 6);',
      'scripts/attack_update.gml': `
        if window_timer == 1 {
          var b = create_hitbox(attack, 1, x + 10, y - 10);
          b.length = 4;
          var fx = spawn_hit_fx(x + 12, y - 20, my_fx);
          fx.xscale = 2;
          fx.yscale = 1.5;
          fx.hsp = 4;
          fx.vsp = -2;
          fx.uses_shader = true;
        }
      `,
      'scripts/hitbox_update.gml': `
        if hitbox_timer == 1 {
          sprite_index = sprite_get("alt_proj");
          draw_xscale = 1.5;
          draw_yscale = 0.75;
          image_angle = 45;
          image_alpha = 0.6;
        }
      `,
    }, ['sprites/spark_strip3.png', 'sprites/alt_proj_strip2.png']);
    const result = simulate(mod, move);
    const scene = result.scene!;
    const pt1 = scene.shots[0].points[1];
    expect(pt1.hitbox.projectile?.spriteName).toBe('alt_proj');
    expect(pt1.scaleX).toBe(1.5);
    expect(pt1.scaleY).toBe(0.75);
    expect(pt1.spriteAngle).toBe(45);
    expect(pt1.alpha).toBe(0.6);

    const active = getActiveProjectiles(result, 2);
    expect(active[0]).toMatchObject({ scaleX: 1.5, scaleY: 0.75, alpha: 0.6 });

    const fx0 = (scene.layers[0] ?? []).find(l => l.kind === 'fx');
    const fx1 = (scene.layers[1] ?? []).find(l => l.kind === 'fx');
    expect(fx0).toMatchObject({ x: 12, y: -20, scaleX: 2, scaleY: 1.5, applyPalette: true });
    expect(fx1).toMatchObject({ x: 16, y: -22, scaleX: 2, scaleY: 1.5, applyPalette: true });
  });

  it('supports variable_instance_exists/get/set on GML structs so particle helpers preserve fields', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'fx_part = [];',
      'scripts/attack_update.gml': `
        if window_timer == 1 {
          var p = { spr: sprite_get("spark"), xpos: x + 18, ypos: y - 24 };
          if (!variable_instance_exists(p, "spr")) p.spr = 0;
          if (!variable_instance_exists(p, "alpha")) p.alpha = 0.75;
          array_push(fx_part, p);
        }
      `,
      'scripts/post_draw.gml': `
        for (var i = 0; i < array_length(fx_part); i++) {
          var c = fx_part[i];
          draw_sprite_ext(c.spr, 0, c.xpos, c.ypos, 1, 1, 0, c_white, c.alpha);
        }
      `,
    }, ['sprites/spark_strip2.png']);
    const scene = simulate(mod, move).scene!;
    const layer = (scene.layers[0] ?? []).find(l => l.sprite.name === 'spark');
    expect(layer).toMatchObject({ x: 18, y: -24, alpha: 0.75 });
  });

  it('records crop regions for draw_sprite_part_ext and draw_sprite_stretched_ext', async () => {
    const { mod, move } = await fixture({
      'scripts/post_draw.gml': `
        draw_sprite_part_ext(sprite_get("beam"), 0, 2, 1, 6, 4, x + 10, y - 12, 2, 1, c_white, 0.8);
        draw_sprite_stretched_ext(sprite_get("beam"), 0, x + 20, y - 10, 32, 16, c_white, 0.5);
      `,
    }, ['sprites/beam_strip1.png']);
    const scene = simulate(mod, move).scene!;
    const layers = scene.layers[0] ?? [];
    expect(layers).toHaveLength(2);
    expect(layers[0]).toMatchObject({
      x: 10, y: -12, offset: [0, 0], scaleX: 2, scaleY: 1, alpha: 0.8,
      crop: { left: 2, top: 1, width: 6, height: 4 },
    });
    expect(layers[1]).toMatchObject({
      x: 20, y: -10, offset: [0, 0], alpha: 0.5,
      crop: { left: 0, top: 0, width: layers[1].sprite.frameW, height: layers[1].sprite.frameH },
    });
  });

  it('plays custom HG_VISUAL_EFFECT sprites only on actual dummy contact at the RoA midpoint', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'custom_hit_fx = hit_fx_create(sprite_get("spark"), 6);',
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 6);
        set_num_hitboxes(AT_NSPECIAL, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW_CREATION_FRAME, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_X, 24);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_Y, -30);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_VISUAL_EFFECT, custom_hit_fx);
        set_hitbox_value(AT_NSPECIAL, 1, HG_VISUAL_EFFECT_X_OFFSET, 6);
      `,
    }, ['sprites/spark_strip2.png']);
    // No dummy enabled -> no hitbox HG_VISUAL_EFFECT emitted
    const noDummyScene = simulate(mod, move).scene!;
    expect(noDummyScene.layers[1]?.some(l => l.kind === 'fx')).toBeFalsy();

    // Dummy out of reach -> no hitbox HG_VISUAL_EFFECT emitted
    const farDummyScene = simulate(mod, move, { dummy: { x: 200, y: 0, w: 40, h: 60 } }).scene!;
    expect(farDummyScene.layers[1]?.some(l => l.kind === 'fx')).toBeFalsy();

    // Dummy overlapping hitbox: center = (40, -30), hitbox+offset = (24+6, -30) = (30, -30) -> midpoint = (35, -30)
    const hitScene = simulate(mod, move, { dummy: { x: 40, y: 0, w: 40, h: 60 } }).scene!;
    expect(hitScene.layers[1]?.some(l => l.kind === 'fx' && l.sprite.name === 'spark' && l.x === 35 && l.y === -30)).toBe(true);

    const whiffScene = simulate(mod, move, { whiff: true, dummy: { x: 40, y: 0, w: 40, h: 60 } }).scene!;
    expect(whiffScene.layers[1]?.some(l => l.kind === 'fx')).toBeFalsy();
  });

  it('plays authentic base-game HG_VISUAL_EFFECT on dummy contact and spawn_hit_fx unconditionally while respecting ID 1 (none)', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 6);
        set_num_hitboxes(AT_NSPECIAL, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW_CREATION_FRAME, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_X, 24);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_Y, -30);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_VISUAL_EFFECT, 304);
      `,
      'scripts/attack_update.gml': `
        if (window == 1 && window_timer == 2) {
          spawn_hit_fx(x + 12, y - 18, 148);
        }
      `,
    });
    // Without dummy: spawn_hit_fx still plays at (12, -18), but hitbox 304 does NOT fire
    const noDummyScene = simulate(mod, move).scene!;
    expect(noDummyScene.layers[1]?.some(l => l.kind === 'fx' && l.sprite.name.startsWith('hfx_large'))).toBeFalsy();
    expect(noDummyScene.layers[2]?.some(l => l.kind === 'fx' && l.sprite.name === 'hfx_big_flame' && l.x === 12 && l.y === -18)).toBe(true);

    // With overlapping dummy: hitbox 304 fires both bg & fg layers at midpoint ((24+44)/2=34, (-30-30)/2=-30)
    const hitScene = simulate(mod, move, { dummy: { x: 44, y: 0, w: 40, h: 60 } }).scene!;
    const hitLayers = (hitScene.layers[1] ?? []).filter(l => l.kind === 'fx');
    expect(hitLayers.map(l => l.sprite.name)).toContain('hfx_large_bg');
    expect(hitLayers.map(l => l.sprite.name)).toContain('hfx_large_fg');
    expect(hitLayers[0]).toMatchObject({ x: 34, y: -30 });

    const whiffScene = simulate(mod, move, { whiff: true, dummy: { x: 44, y: 0, w: 40, h: 60 } }).scene!;
    expect(whiffScene.layers[1]?.some(l => l.kind === 'fx' && l.sprite.name.startsWith('hfx_large'))).toBeFalsy();

    // HG_VISUAL_EFFECT = 1 means no visual effect even on dummy contact
    const { mod: noneMod, move: noneMove } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 6);
        set_num_hitboxes(AT_NSPECIAL, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW_CREATION_FRAME, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_X, 24);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_Y, -30);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_VISUAL_EFFECT, 1);
      `,
    });
    const noneScene = simulate(noneMod, noneMove, { dummy: { x: 44, y: 0, w: 40, h: 60 } }).scene!;
    expect(noneScene.layers[1]?.some(l => l.kind === 'fx')).toBeFalsy();
  });

  it('preserves draw_sprite_ext tint colors, gpu_set_fog silhouettes, and color math builtins', async () => {
    const { mod, move } = await fixture({
      'scripts/post_draw.gml': `
        var blended = merge_color(c_red, c_blue, 0.5);
        draw_sprite_ext(sprite_get("glow"), 0, 10, -20, 1, 1, 0, blended, 0.9);
        gpu_set_fog(true, c_yellow, 0, 1);
        draw_sprite_ext(sprite_get("glow"), 0, 25, -20, 1, 1, 0, c_white, 0.7);
        gpu_set_fog(false, c_white, 0, 0);
      `,
    }, ['sprites/glow_strip1.png']);
    const scene = simulate(mod, move).scene!;
    const layers = scene.layers[0] ?? [];
    expect(layers).toHaveLength(2);
    expect(layers[0].tint).toBe(0x800080);
    expect(layers[0].fogColor).toBeUndefined();
    expect(layers[1].fogColor).toBe(0x00ffff);
  });

  it('captures 2D stage primitive shapes (line, circle, rect, triangle) in pre_draw/post_draw', async () => {
    const { mod, move } = await fixture({
      'scripts/pre_draw.gml': `
        draw_set_color(c_aqua);
        draw_set_alpha(0.6);
        draw_circle(x + 10, y - 20, 15, true);
      `,
      'scripts/post_draw.gml': `
        gpu_set_blendmode(bm_add);
        draw_line_width_color(x, y - 10, x + 40, y - 10, 4, c_red, c_yellow);
        draw_rectangle(x + 5, y - 30, x + 25, y - 10, false);
        draw_triangle_color(x, y, x + 10, y - 10, x + 20, y, c_lime, c_lime, c_lime, false);
      `,
    });
    const scene = simulate(mod, move).scene!;
    const prims = scene.primitives?.[0] ?? [];
    expect(prims).toHaveLength(4);
    expect(prims[0]).toMatchObject({ kind: 'circle', x: 10, y: -20, r: 15, outline: true, color: 0xffff00, alpha: 0.6, behind: true });
    expect(prims[1]).toMatchObject({ kind: 'line', x1: 0, y1: -10, x2: 40, y2: -10, width: 4, color: 0x0000ff, additive: true });
    expect(prims[2]).toMatchObject({ kind: 'rect', x1: 5, y1: -30, x2: 25, y2: -10, outline: false, additive: true });
    expect(prims[3]).toMatchObject({ kind: 'triangle', color: 0x00ff00, outline: false, additive: true });
  });

  it('exposes hit_fx_obj instances (hit_fx, step_timer, hit_length, hsp) and player is_attacking to with (hit_fx_obj)', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'fx_dash = hit_fx_create(sprite_get("aura"), 12);',
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 2);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 2);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_HSPEED_TYPE, 2);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_HSPEED, 10);
      `,
      'scripts/attack_update.gml': `
        if (window == 1 && window_timer == 2) {
          spawn_hit_fx(x + 20 * spr_dir, y - 10, fx_dash);
        }
      `,
      'scripts/update.gml': `
        with (hit_fx_obj) if (player == other.player && hit_fx == other.fx_dash) {
          if (step_timer == 0) depth = other.depth - 2;
          with (other) {
            if (abs(hsp) > 0.5) other.hsp = hsp;
          }
          if (!other.is_attacking || other.window_timer >= 5) {
            step_timer = hit_length;
          }
        }
      `,
    }, ['sprites/aura_strip4.png']);

    const scene = simulate(mod, move, { movement: true }).scene!;
    // Frame 1 (W1F2): spawned at x=20, y=-10
    const fxF1 = scene.layers[1]?.find(l => l.kind === 'fx' && l.sprite.key === 'aura');
    expect(fxF1).toMatchObject({ x: 20, y: -10, behind: false });
    // Frame 2 (W2F1): player moves to dx=10, fx moves with hsp=10 to x=30
    const fxF2 = scene.layers[2]?.find(l => l.kind === 'fx' && l.sprite.key === 'aura');
    expect(scene.positions[2]?.dx).toBe(10);
    expect(fxF2).toMatchObject({ x: 30, y: -10 });
    // Frame 4 (W2F3): player at dx=30, fx at x=50
    const fxF4 = scene.layers[4]?.find(l => l.kind === 'fx' && l.sprite.key === 'aura');
    expect(scene.positions[4]?.dx).toBe(30);
    expect(fxF4).toMatchObject({ x: 50, y: -10 });
    // Frame 7 (W2F6, update sees window_timer==5): script sets step_timer = hit_length -> terminates immediately
    expect(scene.layers[7]?.some(l => l.kind === 'fx' && l.sprite.key === 'aura')).toBeFalsy();
  });

  it('does not render HG_PROJECTILE_MASK when HG_PROJECTILE_SPRITE is empty_sprite and runs hitbox_update at hitbox_timer == length', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'HG_CUSTOM_MELEE = 99;',
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 8);
        set_num_hitboxes(AT_NSPECIAL, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_CUSTOM_MELEE, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 3);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_X, 60);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_Y, -30);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 120);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 38);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_SPRITE, asset_get("empty_sprite"));
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_MASK, sprite_get("mask_box"));
      `,
      'scripts/hitbox_init.gml': `
        with (player_id) {
          other.is_pseudo = get_hitbox_value(other.attack, other.hbox_num, HG_CUSTOM_MELEE);
          other.hbox_height = get_hitbox_value(other.attack, other.hbox_num, HG_HEIGHT);
        }
        if (is_pseudo == 1) {
          x = owner.x + x_pos * owner.spr_dir;
          y = owner.y + y_pos;
        }
      `,
      'scripts/hitbox_update.gml': `
        image_yscale = hbox_height / 200;
        if (hitbox_timer == length) {
          with (player_id) { instance_create(other.x, other.y, "obj_article1"); }
        }
      `,
      'scripts/article1_init.gml': 'sprite_index = sprite_get("rail");',
    }, ['sprites/mask_box_strip1.png', 'sprites/rail_strip1.png']);

    const scene = simulate(mod, move).scene!;
    expect(move.hitboxes[0].projectile?.sprite).toBeNull();
    expect(scene.shots[0].points[0]).toMatchObject({ x: 60, y: -30 });
    expect(scene.shots[0].points[0].hitbox.h).toBe(38);
    // At frame 3 (age == length == 3), hitbox_update spawns obj_article1 at (60, -30)
    expect(scene.layers[4]?.some(l => l.kind === 'article' && l.sprite.key === 'rail' && l.x === 60 && l.y === -30)).toBe(true);
  });

  it('loads and executes official articlesolid_init/update scripts for obj_article_solid', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': 'if (window_timer == 2) { instance_create(x + 50, y, "obj_article_solid"); }',
      'scripts/articlesolid_init.gml': 'sprite_index = sprite_get("palm"); state_timer = 0;',
      'scripts/articlesolid_update.gml': 'state_timer++;',
    }, ['sprites/palm_strip2.png']);

    const scene = simulate(mod, move, { floor: true }).scene!;
    const layer = scene.layers[2]?.find(l => l.kind === 'article' && l.sprite.key === 'palm');
    expect(layer).toMatchObject({ x: 50, y: 0 });
  });

  it('supports GML "in" / "not in" member checks against numeric instance IDs (self / other)', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 6);
        set_num_hitboxes(AT_NSPECIAL, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 10);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_HSPEED, 4);
      `,
      'scripts/attack_update.gml': `
        if (window_timer == 1) {
          var p = create_hitbox(AT_NSPECIAL, 1, x + 20, y - 20);
          p.preview_only = 1;
        }
      `,
      'scripts/hitbox_update.gml': `
        if ("preview_only" in self && "missing_flag" not in self) {
          destroyed = true;
        }
      `,
    });

    const scene = simulate(mod, move).scene!;
    // Because "preview_only" in self evaluates true on frame 0, the preview projectile destroys itself immediately
    expect(scene.shots[0].points.length).toBe(0);
  });

  it('destroys non-piercing projectiles on dummy contact, triggers hit_player, and respects piercing / dynamic enemies overrides', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 10);
        set_num_hitboxes(AT_NSPECIAL, 3);

        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_X, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_Y, -25);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_HSPEED, 10);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_ENEMY_BEHAVIOR, 0);

        set_hitbox_value(AT_NSPECIAL, 2, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 2, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 2, HG_LIFETIME, 10);
        set_hitbox_value(AT_NSPECIAL, 2, HG_HITBOX_X, 20);
        set_hitbox_value(AT_NSPECIAL, 2, HG_HITBOX_Y, -25);
        set_hitbox_value(AT_NSPECIAL, 2, HG_WIDTH, 20);
        set_hitbox_value(AT_NSPECIAL, 2, HG_HEIGHT, 20);
        set_hitbox_value(AT_NSPECIAL, 2, HG_PROJECTILE_HSPEED, 10);
        set_hitbox_value(AT_NSPECIAL, 2, HG_PROJECTILE_ENEMY_BEHAVIOR, 1);

        set_hitbox_value(AT_NSPECIAL, 3, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 3, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 3, HG_LIFETIME, 10);
        set_hitbox_value(AT_NSPECIAL, 3, HG_HITBOX_X, 20);
        set_hitbox_value(AT_NSPECIAL, 3, HG_HITBOX_Y, -25);
        set_hitbox_value(AT_NSPECIAL, 3, HG_WIDTH, 20);
        set_hitbox_value(AT_NSPECIAL, 3, HG_HEIGHT, 20);
        set_hitbox_value(AT_NSPECIAL, 3, HG_PROJECTILE_HSPEED, 10);
        set_hitbox_value(AT_NSPECIAL, 3, HG_PROJECTILE_ENEMY_BEHAVIOR, 0);
      `,
      'scripts/hitbox_update.gml': `
        if (hbox_num == 3) { enemies = 1; }
      `,
      'scripts/hit_player.gml': `
        if (my_hitboxID.hbox_num == 1 && my_hitboxID.type == 2) {
          instance_create(x + 90, y, "obj_article1");
        }
      `,
      'scripts/article1_init.gml': 'sprite_index = sprite_get("marker");',
    }, ['sprites/marker_strip1.png']);

    const scene = simulate(mod, move, { dummy: { x: 50, y: 0, w: 42, h: 59 } }).scene!;
    const shot1 = scene.shots.find(s => s.hitbox.index === 1)!;
    const shot2 = scene.shots.find(s => s.hitbox.index === 2)!;
    const shot3 = scene.shots.find(s => s.hitbox.index === 3)!;
    // Shot #1 (enemies=0) spawns at x=20 and touches dummy (x in [29, 71]) on its 1st frame (x=20, w=20 -> xMax=30 >= 29), so it stops right on contact
    expect(shot1.points.length).toBe(1);
    // hit_player.gml fired for shot #1 and spawned the marker article
    expect(scene.layers.some(f => f?.some(l => l.kind === 'article' && l.sprite.key === 'marker'))).toBe(true);
    // Shot #2 (enemies=1) and shot #3 (dynamically set enemies=1 in hitbox_update) pierce through the dummy
    expect(shot2.points.length).toBe(10);
    expect(shot3.points.length).toBe(10);
  });

  it('provides stage viewport bounds via view_get_*view() so in-view articles skip offscreen indicators while out-of-view articles still draw them', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': `
        if (window_timer == 1) {
          instance_create(60, -40, "obj_article1");
          instance_create(900, -40, "obj_article2");
        }
      `,
      'scripts/article1_init.gml': 'sprite_index = sprite_get("prop");',
      'scripts/article1_post_draw.gml': `
        var xv = view_get_xview(), yv = view_get_yview(), wv = view_get_wview(), hv = view_get_hview();
        if (x < xv || x > xv + wv || y < yv || y > yv + hv) {
          draw_sprite(sprite_get("offscreen_icon"), 0, xv + wv - 38, y);
        }
      `,
      'scripts/article2_init.gml': 'sprite_index = sprite_get("prop");',
      'scripts/article2_post_draw.gml': `
        var xv = view_get_xview(), yv = view_get_yview(), wv = view_get_wview(), hv = view_get_hview();
        if (x < xv || x > xv + wv || y < yv || y > yv + hv) {
          draw_sprite(sprite_get("offscreen_icon"), 0, xv + wv - 38, y);
        }
      `,
    }, ['sprites/prop_strip1.png', 'sprites/offscreen_icon_strip1.png']);

    const scene = simulate(mod, move).scene!;
    const offscreenDraws = (scene.layers[1] ?? []).filter(l => l.sprite.key === 'offscreen_icon');
    // Only the out-of-view article (x=900 > rightBound=700) draws the offscreen indicator; in-view (x=60) does not
    expect(offscreenDraws.length).toBe(1);
    expect(offscreenDraws[0].x).toBe(662);
  });

  it('supports ds_grid_set/get/add/clear/width/height/resize/destroy for article trail coordinates', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': `
        if (window_timer == 1) instance_create(x - 64, y - 60, "obj_article1");
      `,
      'scripts/article1_init.gml': `
        sprite_index = sprite_get("prop");
        trail = ds_grid_create(2, 4);
        ds_grid_clear(trail, -999);
        for (var i = 0; i < ds_grid_height(trail); i++) {
          ds_grid_set(trail, 0, i, x);
          ds_grid_set(trail, 1, i, y);
        }
        ds_grid_resize(trail, 2, 6);
        ds_grid_add(trail, 0, 0, 4);
      `,
      'scripts/article1_post_draw.gml': `
        var tx = ds_grid_get(trail, 0, 0);
        var ty = ds_grid_get(trail, 1, 0);
        if (ds_grid_width(trail) == 2 && ds_grid_height(trail) == 6) {
          draw_sprite(sprite_get("trail_dot"), 0, tx, ty);
        }
      `,
    }, ['sprites/prop_strip1.png', 'sprites/trail_dot_strip1.png']);

    const scene = simulate(mod, move).scene!;
    const dots = (scene.layers[1] ?? []).filter(l => l.sprite.key === 'trail_dot');
    expect(dots.length).toBe(1);
    expect(dots[0].x).toBe(-60);
    expect(dots[0].y).toBe(-60);
  });

  it('supports spawn_dust_fx returning a dust_fx_obj instance with step_timer, dust_length, and custom fields', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("nspecial"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 12);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_ANIM_FRAMES, 2);
        set_num_hitboxes(AT_NSPECIAL, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 30);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 30);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_SPRITE, sprite_get("orb"));
      `,
      'scripts/init.gml': 'checker = noone;',
      'scripts/attack_update.gml': `
        if (instance_exists(checker) && checker.ready && checker.step_timer == checker.dust_length - 1) {
          create_hitbox(AT_NSPECIAL, 1, x + 75, y - 48);
        }
        if (window == 1 && window_timer == 2) {
          checker = spawn_dust_fx(x + 75, y - 48, sprite_get("orb_spawn"), 5);
          checker.ready = true;
        }
      `,
    }, ['sprites/orb_spawn_strip3.png', 'sprites/orb_strip2.png']);

    const scene = simulate(mod, move).scene!;
    // Dust FX draws on frames 2..6 (5 frames)
    expect(scene.layers.some(f => f?.some(l => l.kind === 'fx' && l.sprite.key === 'orb_spawn'))).toBe(true);
    // On frame 6 (window_timer == 2 spawns dust on frame 1 -> step_timer reaches 4 == dust_length - 1 on frame 6), the projectile spawns
    expect(scene.shots.length).toBe(1);
    expect(scene.shots[0].start).toBe(6);
    expect(scene.shots[0].hitbox.projectile?.sprite?.key).toBe('orb');
  });

  it('triggers special_pressed at frame === hold inside AG_WINDOW_TYPE 9 loop windows so hold selects every cycle option', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("nspecial"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 3);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_ANIM_FRAMES, 1);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_TYPE, 9);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LENGTH, 20);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_ANIM_FRAMES, 1);
        set_window_value(AT_NSPECIAL, 3, AG_WINDOW_LENGTH, 10);
        set_window_value(AT_NSPECIAL, 3, AG_WINDOW_ANIM_FRAMES, 1);
        set_num_hitboxes(AT_NSPECIAL, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_SPRITE, sprite_get("opt1"));
        set_hitbox_value(AT_NSPECIAL, 2, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 2, HG_LIFETIME, 20);
        set_hitbox_value(AT_NSPECIAL, 2, HG_WIDTH, 20);
        set_hitbox_value(AT_NSPECIAL, 2, HG_HEIGHT, 20);
        set_hitbox_value(AT_NSPECIAL, 2, HG_PROJECTILE_SPRITE, sprite_get("opt2"));
      `,
      'scripts/init.gml': 'choice = 0;',
      'scripts/attack_update.gml': `
        if (window == 2) {
          if (window_timer == 20) choice++;
          if (special_pressed) { window = 3; window_timer = 0; }
        }
        if (window == 3 && window_timer == 1) {
          create_hitbox(AT_NSPECIAL, choice + 1, x + 20, y - 20);
        }
      `,
    }, ['sprites/opt1_strip1.png', 'sprites/opt2_strip1.png']);

    const early = simulate(mod, move, { hold: 15 }).scene!;
    expect(early.shots.length).toBe(1);
    expect(early.shots[0].hitbox.index).toBe(1);
    const second = simulate(mod, move, { hold: 30 }).scene!;
    expect(second.shots.length).toBe(1);
    expect(second.shots[0].hitbox.index).toBe(2);

    const probed = probeHoldOptions(mod, move);
    expect(probed.presets[0]).toBe(0);
    expect(probed.presets).toContain(7);
    expect(probed.presets).toContain(25);
    expect(simulate(mod, move, { hold: 7 }).scene!.shots[0].hitbox.index).toBe(1);
    expect(simulate(mod, move, { hold: 25 }).scene!.shots[0].hitbox.index).toBe(2);
    expect(probed.maxHold).toBeGreaterThanOrEqual(60);
    expect(probed.maxHold).toBeLessThan(180);
  });

  it('lets long-lived projectiles finish naturally past 480f and supports clearBulletsAt', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("nspecial"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 10);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_ANIM_FRAMES, 1);
        set_num_hitboxes(AT_NSPECIAL, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW_CREATION_FRAME, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 600);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_HSPEED, 0);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_SPRITE, sprite_get("orb"));
      `,
    }, ['sprites/orb_strip1.png']);

    const full = simulate(mod, move).scene!;
    expect(full.shots.length).toBe(1);
    expect(full.shots[0].points.length).toBe(600);
    expect(full.duration).toBeGreaterThanOrEqual(602);
    expect(full.limited).toBe(false);

    const cleared = simulate(mod, move, { clearBulletsAt: 30 }).scene!;
    expect(cleared.shots[0].points.length).toBeLessThan(30);
    expect(cleared.duration).toBeLessThanOrEqual(30);
  });

  it('carries live projectiles across move switches with preserved velocity and remaining lifetime', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("nspecial"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 10);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_ANIM_FRAMES, 1);
        set_num_hitboxes(AT_NSPECIAL, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW_CREATION_FRAME, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 100);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_HSPEED, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_SPRITE, sprite_get("orb"));
      `,
      'scripts/attacks/jab.gml': `
        set_attack_value(AT_JAB, AG_SPRITE, sprite_get("jab"));
        set_attack_value(AT_JAB, AG_NUM_WINDOWS, 1);
        set_window_value(AT_JAB, 1, AG_WINDOW_LENGTH, 12);
        set_window_value(AT_JAB, 1, AG_WINDOW_ANIM_FRAMES, 1);
      `,
    }, ['sprites/orb_strip1.png', 'sprites/jab_strip1.png']);

    const first = simulate(mod, move, { captureLiveBullets: true }).scene!;
    const carried = first.liveBullets?.[20] ?? [];
    expect(carried.length).toBe(1);

    const jab = mod.moves.find(m => m.id === 'jab')!;
    const second = simulate(mod, jab, { initialBullets: carried, captureLiveBullets: true }).scene!;
    expect(second.shots.length).toBe(1);
    expect(second.shots[0].start).toBe(0);
    // Spawned at frame 2, captured after frame 20 (19 ticks lived) -> 81 remaining ticks
    expect(second.shots[0].points.length).toBe(81);
    expect(second.shots[0].points[1].x - second.shots[0].points[0].x).toBe(2);
  });

  it('ends the attack on out-of-range AG_WINDOW_GOTO and preserves custom get_window_value indices', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': `
        AG_WINDOW_LOOP_TIMES = 37;
        window_loops = 0;
      `,
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("nspecial"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 6);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_ANIM_FRAMES, 1);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_TYPE, 9);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LOOP_TIMES, 4);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_ANIM_FRAMES, 1);
        // Full charge branch (W3 -> W4 goto 99 end)
        set_window_value(AT_NSPECIAL, 3, AG_WINDOW_LENGTH, 4);
        set_window_value(AT_NSPECIAL, 3, AG_WINDOW_ANIM_FRAMES, 1);
        set_window_value(AT_NSPECIAL, 4, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 4, AG_WINDOW_ANIM_FRAMES, 1);
        set_window_value(AT_NSPECIAL, 4, AG_WINDOW_GOTO, 99);
        // Tap / low charge branch (W5 -> W6 goto 99 end)
        set_window_value(AT_NSPECIAL, 5, AG_WINDOW_LENGTH, 4);
        set_window_value(AT_NSPECIAL, 5, AG_WINDOW_ANIM_FRAMES, 1);
        set_window_value(AT_NSPECIAL, 6, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 6, AG_WINDOW_ANIM_FRAMES, 1);
        set_window_value(AT_NSPECIAL, 6, AG_WINDOW_GOTO, 99);
        set_num_hitboxes(AT_NSPECIAL, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 5);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 15);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_HSPEED, 3);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_SPRITE, sprite_get("small"));
        set_hitbox_value(AT_NSPECIAL, 2, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 2, HG_WINDOW, 3);
        set_hitbox_value(AT_NSPECIAL, 2, HG_LIFETIME, 20);
        set_hitbox_value(AT_NSPECIAL, 2, HG_PROJECTILE_HSPEED, 2);
        set_hitbox_value(AT_NSPECIAL, 2, HG_PROJECTILE_SPRITE, sprite_get("large"));
      `,
      'scripts/update.gml': `
        if (is_attacking && get_window_value(attack, window, AG_WINDOW_TYPE) == 9) {
          var max_loops = get_window_value(attack, window, AG_WINDOW_LOOP_TIMES);
          if (max_loops > 0 && window_timer == 0) {
            window_loops++;
            if (window_loops > max_loops) { window = 3; window_timer = 0; window_loops = 0; }
          }
        }
      `,
      'scripts/attack_update.gml': `
        if (window == 1 && window_timer == window_end && !special_down) { window = 5; window_timer = 0; }
        if (window == 2 && !special_down) { window = 5; window_timer = 0; }
      `,
    }, ['sprites/small_strip1.png', 'sprites/large_strip1.png']);

    // Tap (hold=0) should ONLY fire #1 (W5 -> W6 -> goto 99 ends attack)
    const tap = simulate(mod, move, { hold: 0 }).scene!;
    expect(tap.shots.length).toBe(1);
    expect(tap.shots[0].hitbox.index).toBe(1);

    // Full hold should auto-exit W2 after 4 loops via custom AG_WINDOW_LOOP_TIMES,
    // fire ONLY #2 (W3 -> W4 -> goto 99 ends attack without falling into W5!)
    const full = simulate(mod, move, { hold: 60 }).scene!;
    expect(full.shots.length).toBe(1);
    expect(full.shots[0].hitbox.index).toBe(2);
  });

  it('probeHoldOptions handles sparse ownerMelee arrays without crashing', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 4);
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_ANIM_FRAMES, 1);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_TYPE, 9);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LENGTH, 10);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_ANIM_FRAMES, 1);
        set_window_value(AT_NSPECIAL, 3, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 3, AG_WINDOW_ANIM_FRAMES, 1);
        set_window_value(AT_NSPECIAL, 3, AG_WINDOW_GOTO, 99);
        set_window_value(AT_NSPECIAL, 4, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 4, AG_WINDOW_ANIM_FRAMES, 1);
        set_num_hitboxes(AT_NSPECIAL, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 3);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 3);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_DAMAGE, 5);
        set_hitbox_value(AT_NSPECIAL, 2, HG_HITBOX_TYPE, 1);
        set_hitbox_value(AT_NSPECIAL, 2, HG_WINDOW, 4);
        set_hitbox_value(AT_NSPECIAL, 2, HG_LIFETIME, 3);
        set_hitbox_value(AT_NSPECIAL, 2, HG_WIDTH, 60);
        set_hitbox_value(AT_NSPECIAL, 2, HG_HEIGHT, 60);
        set_hitbox_value(AT_NSPECIAL, 2, HG_DAMAGE, 12);
      `,
      'scripts/attack_update.gml': `
        if (window == 1 && window_timer == 1) charge_t = 0;
        if (window == 2) {
          charge_t++;
          if (!special_down) {
            window = charge_t >= 12 ? 4 : 3;
            window_timer = 0;
          }
        }
      `,
    });
    const probe = probeHoldOptions(mod, move, { floor: true });
    expect(probe.presets.length).toBeGreaterThanOrEqual(2);
    expect(probe.presets[0]).toBe(0);
  });

  it('supports grapple hooks via collision_point against wall block and projectile has_hit against dummy', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 3);
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 4);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_ANIM_FRAMES, 1);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LENGTH, 10);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_ANIM_FRAMES, 1);
        set_window_value(AT_NSPECIAL, 3, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 3, AG_WINDOW_ANIM_FRAMES, 1);
        set_window_value(AT_NSPECIAL, 4, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 4, AG_WINDOW_ANIM_FRAMES, 1);
        set_num_hitboxes(AT_NSPECIAL, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 30);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_WALL_BEHAVIOR, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_ENEMY_BEHAVIOR, 1);
        set_hitbox_value(AT_NSPECIAL, 2, HG_HITBOX_TYPE, 1);
        set_hitbox_value(AT_NSPECIAL, 2, HG_LIFETIME, 2);
        set_hitbox_value(AT_NSPECIAL, 2, HG_WIDTH, 40);
        set_hitbox_value(AT_NSPECIAL, 2, HG_HEIGHT, 40);
        set_hitbox_value(AT_NSPECIAL, 2, HG_DAMAGE, 8);
      `,
      'scripts/attack_update.gml': `
        if (window == 1 && window_timer == 4) {
          hook = create_hitbox(AT_NSPECIAL, 1, x + 10, y - 20);
          hook.hsp = 10;
          hook.vsp = -10;
          latched_enemy = false;
        }
        if (window == 2 && instance_exists(hook) && instance_exists(hook.latched)) {
          if (hook.latched == true) {
            window = 4;
            window_timer = 0;
          }
        }
        if (window == 4) {
          x = hook.x;
          y = hook.y;
          if (window_timer == 1 && latched_enemy) {
            create_hitbox(AT_NSPECIAL, 2, x, y);
          }
        }
      `,
      'scripts/hitbox_update.gml': `
        if (hbox_num == 1) {
          if (collision_point(x, y, asset_get("par_block"), false, true) != noone || has_hit) {
            hsp = 0;
            vsp = 0;
            latched = true;
            if (has_hit_player) {
              player_id.latched_enemy = true;
              x = player_id.hit_player_obj.x;
              y = player_id.hit_player_obj.y - player_id.hit_player_obj.char_height / 2;
            }
          } else {
            latched = false;
          }
        }
      `,
    });

    // 1. Whiff: collision_point returns noone (-4), so hook flies freely without latching
    const whiff = simulate(mod, move, { floor: true, movement: true }).scene!;
    expect(whiff.positions.at(-1)?.dx ?? 0).toBe(0);
    expect(whiff.melee.flatMap(r => r ?? []).length).toBe(0);

    // 2. Wall latch: hook hits wall block -> pulls player to wall without spawning enemy-only Hitbox #2
    const wallHit = simulate(mod, move, {
      floor: true,
      movement: true,
      wall: { x: 60, y: -70, w: 30, h: 60 },
    }).scene!;
    expect(wallHit.positions.at(-1)?.dx ?? 0).toBeGreaterThan(30);
    expect(wallHit.melee.flatMap(r => r ?? []).length).toBe(0);

    // 3. Dummy latch: hook hits dummy -> pulls player to dummy and spawns Hitbox #2
    const enemyHit = simulate(mod, move, {
      floor: true,
      movement: true,
      dummy: { x: 60, y: -40, w: 48, h: 66 },
    }).scene!;
    expect(enemyHit.positions.at(-1)?.dx ?? 0).toBeGreaterThan(40);
    expect(enemyHit.melee.flatMap(r => r ?? []).some(b => b.index === 2)).toBe(true);
  });

  it('allocates separate hitbox cards when main player spawns a hitbox from another attack via create_hitbox', async () => {
    const { mod } = await fixture({
      'scripts/attacks/fstrong.gml': `
        set_attack_value(AT_FSTRONG, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_FSTRONG, AG_NUM_WINDOWS, 2);
        set_window_value(AT_FSTRONG, 1, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_FSTRONG, 2, AG_WINDOW_LENGTH, 6);
        set_num_hitboxes(AT_FSTRONG, 1);
        set_hitbox_value(AT_FSTRONG, 1, HG_HITBOX_TYPE, 1);
        set_hitbox_value(AT_FSTRONG, 1, HG_WINDOW, 2);
        set_hitbox_value(AT_FSTRONG, 1, HG_LIFETIME, 3);
        set_hitbox_value(AT_FSTRONG, 1, HG_WIDTH, 60);
        set_hitbox_value(AT_FSTRONG, 1, HG_HEIGHT, 60);
        set_hitbox_value(AT_FSTRONG, 1, HG_DAMAGE, 14);
        set_hitbox_value(AT_FSTRONG, 1, HG_ANGLE, 45);
      `,
      'scripts/attacks/fspecial.gml': `
        set_attack_value(AT_FSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_FSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_FSPECIAL, 1, AG_WINDOW_LENGTH, 6);
        set_num_hitboxes(AT_FSPECIAL, 1);
        set_hitbox_value(AT_FSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_FSPECIAL, 1, HG_LIFETIME, 10);
        set_hitbox_value(AT_FSPECIAL, 1, HG_WIDTH, 10);
        set_hitbox_value(AT_FSPECIAL, 1, HG_HEIGHT, 10);
        set_hitbox_value(AT_FSPECIAL, 1, HG_DAMAGE, 1);
        set_hitbox_value(AT_FSPECIAL, 1, HG_ANGLE, 40);
        set_hitbox_value(AT_FSPECIAL, 1, HG_PROJECTILE_HSPEED, 8);
        set_hitbox_value(AT_FSPECIAL, 1, HG_PROJECTILE_SPRITE, sprite_get("test"));
      `,
      'scripts/attack_update.gml': `
        if (attack == AT_FSTRONG && window == 1 && window_timer == 2) {
          create_hitbox(AT_FSPECIAL, 1, x + 20, y - 20);
        }
      `,
    });
    const move = mod.moves.find(m => m.id === 'fstrong')!;

    const res = simulate(mod, move, { floor: true });
    const cards = res.scene!.cards!;
    expect(cards.length).toBe(2);
    expect(cards[0]).toMatchObject({ index: 1, type: 1, damage: 14 });
    expect(cards[1]).toMatchObject({ index: 2, type: 2, damage: 1, sourceIndex: 1 });
    expect(cards[1].sourceAttack).toBeTruthy();
    expect(cards[1].sourcePlayer).toBeUndefined();
    expect(res.scene!.shots[0].hitbox.index).toBe(2);
    expect(res.maxDamage).toBe(14);
  });

  it('defaults draw_sprite_ext offset to [0, 0] when sprite_change_offset is absent and honors explicit offsets', async () => {
    const { mod, move } = await fixture({
      'scripts/load.gml': 'sprite_change_offset("centered_fx", 12, 16);',
      'scripts/post_draw.gml': `
        draw_sprite_ext(sprite_get("raw_fx"), 0, x - 6, y - 86, spr_dir, 1, 0, c_white, 1);
        draw_sprite_ext(sprite_get("centered_fx"), 0, x, y - 40, spr_dir, 1, 0, c_white, 1);
      `,
    }, ['sprites/raw_fx_strip1.png', 'sprites/centered_fx_strip1.png']);
    const layers = simulate(mod, move).scene!.layers[0] ?? [];
    const raw = layers.find(l => l.sprite.key === 'raw_fx');
    const centered = layers.find(l => l.sprite.key === 'centered_fx');
    expect(raw).toMatchObject({ x: -6, y: -86, offset: [0, 0] });
    expect(centered).toMatchObject({ x: 0, y: -40, offset: [12, 16] });
  });

  it('runs GML in authentic RoA room coordinates so room_height fractions target above the floor and default floor spans [-400, 400]', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': `
        if (window_timer == 1) {
          var rock = instance_create(x < room_width / 2 ? 0 : room_width, 0, "obj_article_platform");
          rock.goal_y = floor(room_height * 0.33);
          rock.goal_x = x;
        }
      `,
      'scripts/articleplatform_init.gml': 'sprite_index = sprite_get("test"); goal_x = x; goal_y = y;',
      'scripts/articleplatform_update.gml': `
        x = goal_x;
        y = goal_y;
        if (y > room_height) instance_destroy(self);
      `,
    });
    const scene = simulate(mod, move, { floor: true }).scene!;
    expect(scene.floorLeft).toBe(-400);
    expect(scene.floorRight).toBe(400);
    const rockLayer = (scene.layers[1] ?? []).find(l => l.kind === 'article');
    expect(rockLayer).toBeDefined();
    expect(rockLayer!.x).toBe(0);
    // floor(900 * 0.33) - 500 = 297 - 500 = -203 (above the stage floor)
    expect(rockLayer!.y).toBe(-203);
  });

  it('supports ease_linear and ease_quintOut/cubeOut for script-driven velocity curves', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 2);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 4);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_HSPEED_TYPE, 2);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_VSPEED_TYPE, 2);
      `,
      'scripts/attack_update.gml': `
        if (window == 1 && window_timer == 4) {
          var ang = ease_linear(90, 30, 50, 100);
          var spd = ease_quintOut(10, 20, 30, 60);
          set_window_value(attack, 2, AG_WINDOW_HSPEED, lengthdir_x(spd, ang));
          set_window_value(attack, 2, AG_WINDOW_VSPEED, lengthdir_y(spd, ang));
        }
        if (window == 2 && !free) {
          window = 99;
        }
      `,
    });
    const scene = simulate(mod, move, { floor: true, movement: true }).scene!;
    // Grounded upward takeoff sets free=1 before attack_update runs, so window 2 completes all 6 frames
    expect(scene.duration).toBe(10);
    expect(scene.positions[scene.positions.length - 1].dy).toBeLessThan(-20);
  });

  it('respects set_num_hitboxes(atk, 0) and marks stale hitbox definitions dynamic-only', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 10);
        set_num_hitboxes(AT_NSPECIAL, 0);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 30);
        set_hitbox_value(AT_NSPECIAL, 1, HG_DAMAGE, 9);
      `,
    });
    expect(move.hitboxes[0].dynamicOnly).toBe(true);
    expect(simulate(mod, move).scene!.shots.length).toBe(0);
  });

  it('falls back to HG_PROJECTILE_MASK sprite dimensions when projectile HG_WIDTH/HG_HEIGHT are omitted', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 10);
        set_num_hitboxes(AT_NSPECIAL, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_DAMAGE, 6);
        set_hitbox_value(AT_NSPECIAL, 1, HG_PROJECTILE_MASK, sprite_get("proj_mask"));
      `,
    }, ['sprites/proj_mask_strip1.png']);
    expect(move.hitboxes[0].w).toBeGreaterThan(0);
    expect(move.hitboxes[0].h).toBeGreaterThan(0);
    expect(move.maxDamage).toBe(6);
  });

  it('runs animation.gml to reflect script-adjusted image_index offsets', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 4);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_ANIM_FRAMES, 2);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_ANIM_FRAME_START, 0);
      `,
      'scripts/animation.gml': `
        if (state == PS_ATTACK_GROUND && attack == AT_NSPECIAL) {
          image_index += 2;
        }
      `,
    });
    const frames = simulate(mod, move, { floor: true }).scene!.spriteFrames;
    expect(frames[0]).toBe(2);
    expect(frames[3]).toBe(3);
  });

  it('ends the attack cleanly when attack_update jumps to an out-of-range window', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 2);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 4);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LENGTH, 4);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_TYPE, 9);
      `,
      'scripts/attack_update.gml': `
        if (window == 2 && window_timer == 2) {
          window = 10;
        }
      `,
    });
    const scene = simulate(mod, move, { floor: true }).scene!;
    expect(scene.limited).toBe(false);
    expect(scene.action).toBe(6);
  });

  it('auto-chains multi-hit branch rekka windows via input trials', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 2);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 4);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LENGTH, 4);
        set_window_value(AT_NSPECIAL, 3, AG_WINDOW_LENGTH, 4);
        set_window_value(AT_NSPECIAL, 4, AG_WINDOW_LENGTH, 4);
      `,
      'scripts/attack_update.gml': `
        if (window == 2 && window_timer == 2 && special_pressed) {
          window = 3;
          window_timer = 0;
        }
      `,
    });
    const scene = simulate(mod, move, { floor: true }).scene!;
    // Base W1(4)+W2(4)=8f; auto-chained via special_pressed at W2 f2 -> W3(4) = 10f
    expect(scene.duration).toBe(10);
    expect(scene.canFollowUp).toBe(true);
  });

  it('tracks dynamic melee create_hitbox with HG_HITBOX_X/Y offset, follows owner, and detects dummy hits', async () => {
    const { mod, move } = await fixture({
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 2);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_HSPEED, 10);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_HSPEED_TYPE, 2);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LENGTH, 4);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 99);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 4);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_X, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_Y, -30);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_DAMAGE, 5);
      `,
      'scripts/attack_update.gml': `
        if (window == 1 && window_timer == 2) {
          create_hitbox(AT_NSPECIAL, 1, floor(x), floor(y));
        }
        if (has_hit && window == 1) {
          window = 2;
          window_timer = 0;
        }
      `,
    });
    const whiffScene = simulate(mod, move, { floor: true, whiff: true, movement: true }).scene!;
    // Spawned at frame 1 (window_timer == 2), active for 4 frames (f1..f4), following owner x (+10/frame) at y=-30.
    expect(whiffScene.melee[1]?.[0]?.y).toBe(-30);
    expect(whiffScene.melee[2]?.[0]?.x).toBeGreaterThan(whiffScene.melee[1]?.[0]?.x ?? 0);
    expect(whiffScene.melee[4]?.length).toBe(1);

    const dummyScene = simulate(mod, move, {
      floor: true, whiff: false, movement: true,
      dummy: { x: 40, y: 0, w: 40, h: 64 },
    }).scene!;
    // Contacts dummy on frame 1 or 2 -> transitions early to window 2 (4f) instead of finishing full 10f.
    expect(dummyScene.duration).toBeLessThan(10);
  });

  it('sets last_player_hit_me on virtualTarget so grab follow-up scripts persist', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': `grabbed = noone;`,
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 2);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 4);
        set_window_value(AT_NSPECIAL, 2, AG_WINDOW_LENGTH, 4);
        set_window_value(AT_NSPECIAL, 3, AG_WINDOW_LENGTH, 10);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW_CREATION_FRAME, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_X, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_Y, -20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 40);
      `,
      'scripts/hit_player.gml': `grabbed = hit_player_obj;`,
      'scripts/update.gml': `
        if (grabbed != noone) {
          with (grabbed) {
            if (last_player_hit_me != other.player) {
              with (other) { grabbed = noone; set_state(PS_IDLE); }
            }
          }
        }
      `,
      'scripts/attack_update.gml': `
        if (grabbed != noone && window == 1 && window_timer == 4) {
          window = 3;
          window_timer = 0;
        }
      `,
    });
    const scene = simulate(mod, move, { floor: true, whiff: false }).scene!;
    // Window 1 (4f) -> jumps to Window 3 (10f) = 14f total (would abort at 2f if last_player_hit_me were unset).
    expect(scene.duration).toBe(14);
  });

  it('allocates unique non-zero hit_fx_create IDs for empty_sprite so hit_fx checks do not falsely trigger', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': `
        fx_empty_a = hit_fx_create(asset_get("empty_sprite"), 1);
        fx_empty_b = hit_fx_create(asset_get("empty_sprite"), 1);
        fx_real = hit_fx_create(sprite_get("test"), 4);
        fx_extra = hit_fx_create(sprite_get("extra"), 4);
      `,
      'scripts/attacks/nspecial.gml': `
        set_attack_value(AT_NSPECIAL, AG_SPRITE, sprite_get("test"));
        set_attack_value(AT_NSPECIAL, AG_NUM_WINDOWS, 1);
        set_window_value(AT_NSPECIAL, 1, AG_WINDOW_LENGTH, 6);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_TYPE, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW, 1);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WINDOW_CREATION_FRAME, 0);
        set_hitbox_value(AT_NSPECIAL, 1, HG_LIFETIME, 2);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_X, 20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HITBOX_Y, -20);
        set_hitbox_value(AT_NSPECIAL, 1, HG_WIDTH, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_HEIGHT, 40);
        set_hitbox_value(AT_NSPECIAL, 1, HG_VISUAL_EFFECT, fx_real);
      `,
      'scripts/update.gml': `
        with (hit_fx_obj) if (player == other.player) {
          if (hit_fx == other.fx_empty_a || hit_fx == other.fx_empty_b) {
            with (other) spawn_hit_fx(other.x, other.y, fx_extra);
          }
        }
      `,
    }, ['sprites/extra_strip2.png']);
    const scene = simulate(mod, move, {
      floor: true, whiff: false,
      dummy: { x: 20, y: 0, w: 40, h: 64 },
    }).scene!;
    const fxKeys = new Set(scene.layers.flat().filter(l => l.kind === 'fx').map(l => l.sprite?.key));
    expect(fxKeys.has('test')).toBe(true);
    expect(fxKeys.has('extra')).toBe(false);
  });
});
