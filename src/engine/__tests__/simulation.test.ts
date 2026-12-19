import { describe, expect, it } from 'vitest';
import { parseRoAMod } from '../modParser';
import { simulate, focusScene } from '../simulation';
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
        if window_timer == 1 create_hitbox(attack,1,10,-8);
        if window_timer == 3 && special_down {
          set_hitbox_value(attack,1,HG_PROJECTILE_HSPEED,9);
          create_hitbox(attack,1,30,-5);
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
          create_hitbox(attack,1,0,-5);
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
        if window_timer==1 item=instance_create(0,0,"obj_article2");
        hsp=ground_at_pos(0,1); vsp=3;`,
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
      'scripts/attack_update.gml': 'hsp=10; vsp=3; if window_timer==4 && !ground_at_pos(x,1) create_hitbox(attack,1,x,y);',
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
        var fx = spawn_hit_fx(random_func(4, 100, false), random_func(4, 100, true), spark);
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
      'scripts/attack_update.gml': 'if window_timer == 1 { var b = create_hitbox(attack, 1, 10, -4); b.vsp = 2; b.grav = 1; }',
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
      'scripts/attack_update.gml': 'if window_timer == 2 { var fx = spawn_hit_fx(30, -20, my_fx); fx.spr_dir = -1; }',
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
        var b = create_hitbox(attack, 1, 0, -100); b.hsp = 0; b.vsp = 18;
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
      'scripts/attack_update.gml': 'if window_timer == 1 { var b = create_hitbox(attack,1,0,0); b.hsp=0; b.vsp=100; b.length=25; }',
      'scripts/hitbox_update.gml': 'spawn_hit_fx(x,y,player_id.trail_fx);',
    });
    const result = simulate(mod, move, { floor: false });
    expect(getActiveProjectiles(result, 2)[0].spriteAngle).toBe(0);
    expect(result.scene!.shots[0].points).toHaveLength(5);
    expect(result.scene!.duration).toBe(6);
  });

  it('slides, passes through or reflects at the floor according to grounds', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': 'if window_timer == 1 { var b = create_hitbox(attack, 1, 0, -4); b.hsp = 10; b.vsp = 2; b.grav = 0.5; b.length = 20; }',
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
          var b = create_hitbox(attack, 1, 0, -2); b.vsp = 2;
        }`,
      'scripts/hitbox_update.gml': 'if hitbox_timer == 2 { grounds = 1; vsp = 4; }',
    });
    expect(simulate(mod, move).scene!.shots[0].points.slice(0, 4).map(p => p.y)).toEqual([-2, 0, -2, 2]);
  });

  it('loops the default pose and hurtbox from the frame after recovery while the shot continues', async () => {
    const { mod, move } = await fixture({
      'scripts/init.gml': 'idle_anim_speed = 0.5;',
      'scripts/attack_update.gml': 'if window_timer == 2 { var b = create_hitbox(attack, 1, 0, -4); b.length = 24; }',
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
    [20, 0, 600, 0], [-20, 0, -600, 0], [0, -20, 0, -500], [0, 20, 0, 400],
  ])('ends a long shot at the world boundary with speed (%i, %i)', async (vx, vy, x, y) => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': `if window_timer == 1 {
        var b = create_hitbox(attack, 1, 0, 0); b.hsp = ${vx}; b.vsp = ${vy}; b.length = 9999;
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
    expect(scene.shots[0].points).toHaveLength(7);
    expect(scene.duration).toBe(20);
    expect(scene.action).toBe(20);
  });

  it('follows the moved ledge, allowing the whole sprite and hitbox to leave', async () => {
    const { mod, move } = await fixture({
      'scripts/attack_update.gml': `if window_timer == 1 {
        var b = create_hitbox(attack, 1, get_stage_data(SD_WIDTH), -1); b.hsp = 10; b.length = 500;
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
      'scripts/attack_update.gml': 'if window_timer==1 { var b=create_hitbox(attack,1,0,-5); b.hsp=100; b.length=9999; }',
      'scripts/hitbox_update.gml': 'if hitbox_timer == 10 hsp = -100;',
    });
    const result = simulate(mod, move);
    expect(getActiveProjectiles(result, 20)[0].x).toBe(0);
    expect(result.scene!.shots[0].points.at(-1)?.x).toBe(-600);
    expect(result.scene!.duration).toBe(27);
    expect(result.scene!.limited).toBe(false);
    const trap = await fixture({
      'scripts/attack_update.gml': 'if window_timer==1 { var b=create_hitbox(attack,1,0,0); b.hsp=0; b.length=9999; }',
    });
    expect(simulate(trap.mod, trap.move).scene).toMatchObject({ duration: 480, limited: true });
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
});
