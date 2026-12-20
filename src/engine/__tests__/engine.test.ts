import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { scoreCharacterMatch } from '../charSearch';
import { parseGml } from '../gml/parser';
import { GmlVM } from '../gml/evaluator';
import {
  applyPaletteToRgba,
  compilePaletteSwaps,
  parseColorsAndShader,
} from '../colorsParser';
import {
  computeActiveSpans,
  getActiveProjectiles,
  getEffectiveTotalFrames,
} from '../frameMath';
import { parseRoAMod, type ModFileSource } from '../modParser';
import { computeAtlasGrid } from '../pngSlicer';
import { getDummyDimensions } from '../roaConstants';
import {
  getHitboxesHittingDummy,
  hitTestReferenceDummy,
  resolveActiveMoveVisuals,
  type StageRenderOptions,
} from '../../render/stageRenderer';

function makeNodeSource(rootDir: string, id = 'demo'): ModFileSource {
  const rels: string[] = [];
  const walk = (dir: string, base: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const rel = base ? `${base}/${e.name}` : e.name;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, rel);
      else rels.push(rel);
    }
  };
  walk(rootDir, '');
  return {
    id,
    sourceKind: 'demo',
    canReload: false,
    listPaths: () => rels,
    readText: async (r) => fs.readFileSync(path.join(rootDir, r), 'utf-8'),
    readBytes: async (r) => new Uint8Array(fs.readFileSync(path.join(rootDir, r))),
  };
}

describe('GML subset interpreter', () => {
  it('executes #define helpers with argument[], macros, loops, ternary, in/not in, and hex', () => {
    const code = `
      #macro BASE_DMG 4
      var total = 0;
      for (var i = 0; i < 4; i++) {
        total += add_scaled(BASE_DMG, i);
      }
      var has_flag = ("my_flag" not in self) ? 1 : 0;
      var hex_val = $00ff00;
      var lead_zero = 08 + .5;
      var tpl = \`Result: \${total}\`;
      out_total = total;
      out_flag = has_flag;
      out_hex = hex_val;
      out_lz = lead_zero;
      out_tpl = tpl;

      #define add_scaled
      return argument[0] + argument[1] * 2;
    `;
    const prog = parseGml(code);
    expect(prog.errors).toEqual([]);
    const vm = new GmlVM();
    vm.run(prog);
    // (4+0) + (4+2) + (4+4) + (4+6) = 4+6+8+10 = 28
    expect(vm.getVar('out_total')).toBe(28);
    expect(vm.getVar('out_flag')).toBe(1);
    expect(vm.getVar('out_hex')).toBe(0x00ff00);
    expect(vm.getVar('out_lz')).toBe(8.5);
    expect(typeof vm.getVar('out_tpl')).toBe('string');
  });

  it('guards against infinite loops without freezing', () => {
    const prog = parseGml(`while (1) { x += 1; }`);
    const vm = new GmlVM();
    const res = vm.run(prog, { maxSteps: 500 });
    expect(res.hitStepLimit).toBe(true);
  });
});

describe('colors.gml & init_shader.gml HSV recoloring', () => {
  it('parses palettes, ranges, and init_shader overrides and recolors RGBA pixels', () => {
    const colorsGml = `
      set_num_palettes(3);
      set_color_profile_slot(0, 0, 240, 112, 160);
      set_color_profile_slot_range(0, 24, 31, 58);
      // Blue Alt
      set_color_profile_slot(1, 0, 60, 140, 240);
      // Green Alt
      set_color_profile_slot(2, 0, 60, 220, 100);
    `;
    const initShaderGml = `
      if (get_player_color(player) == 0) {
        set_character_color_slot(0, 200, 50, 50);
      }
    `;
    const cd = parseColorsAndShader(colorsGml, initShaderGml);
    expect(cd).not.toBeNull();
    expect(cd!.numPalettes).toBe(3);
    expect(cd!.hasInitShaderOverrides).toBe(true);
    expect(cd!.palettes[0].effectiveSlots[0]).toEqual({ r: 200, g: 50, b: 50 });
    expect(cd!.palettes[1].name).toBe('Blue Alt');

    // Recolor a single pixel matching base (240, 112, 160) into Alt 1 (60, 140, 240)
    const swaps = compilePaletteSwaps(cd!, 1);
    const px = new Uint8ClampedArray([240, 112, 160, 255, 0, 0, 0, 255]);
    const changed = applyPaletteToRgba(px, swaps);
    expect(changed).toBe(true);
    expect(Math.abs(px[0] - 60)).toBeLessThanOrEqual(2);
    expect(Math.abs(px[1] - 140)).toBeLessThanOrEqual(2);
    expect(Math.abs(px[2] - 240)).toBeLessThanOrEqual(2);
    // Pure black outline untouched
    expect([px[4], px[5], px[6]]).toEqual([0, 0, 0]);
  });
});

describe('PNG oversized strip slicer & frame math', () => {
  it('repacks strips wider than 8192px into GPU-safe 2D grid', () => {
    const grid = computeAtlasGrid(47214, 180, 159);
    expect(grid.oversized).toBe(true);
    expect(grid.cols * grid.frameW).toBeLessThanOrEqual(4096);
    expect(grid.cols * grid.rows).toBeGreaterThanOrEqual(159);
  });

  it('merges active spans cleanly even with extreme intervals', () => {
    const res = computeActiveSpans([], 30);
    expect(res.startup).toBeNull();
    expect(res.activeSpans).toEqual([]);
  });
});

describe('Full parse of bundled demo/ROA_Character_Template', () => {
  it('extracts all 18 attacks, HG_PARENT_HITBOX inheritance, whifflag, projectiles, and palettes', async () => {
    const demoDir = path.resolve(process.cwd(), 'demo', 'ROA_Character_Template');
    const mod = await parseRoAMod(makeNodeSource(demoDir, 'ROA_Character_Template'));

    expect(mod.name).toBe('Template');
    expect(mod.parseStats.attackFilesTotal).toBe(18);
    expect(mod.parseStats.attacksExtracted).toBe(18);
    expect(mod.diagnostics).toEqual([]);

    // Verify NAir HG_PARENT_HITBOX inheritance: Hitbox #2 inherits 65x65, dmg=2, angle=45 from Hitbox #1!
    const nair = mod.moves.find((m) => m.id === 'nair');
    expect(nair).toBeDefined();
    expect(nair!.hitboxes.length).toBe(3);
    const hb2 = nair!.hitboxes[1];
    expect(hb2.inheritedFrom).toBe(1);
    expect(hb2.w).toBe(65);
    expect(hb2.h).toBe(65);
    expect(hb2.damage).toBe(2);
    expect(hb2.angle).toBe(45);
    expect(hb2.group).toBe(1);
    expect(nair!.landingLag).toBe(4);
    expect(nair!.landingLagWhiff).toBe(6);

    // Verify FStrong whifflag: W7 is 21f hit -> 32f whiff (+11f)
    const fstrong = mod.moves.find((m) => m.id === 'fstrong');
    expect(fstrong).toBeDefined();
    expect(fstrong!.chargeWindow).toBe(1);
    expect(fstrong!.totalFrames).toBe(45);
    expect(fstrong!.totalFramesWhiff).toBe(56);

    // Verify NSpecial projectile physics
    const nspecial = mod.moves.find((m) => m.id === 'nspecial');
    expect(nspecial).toBeDefined();
    expect(nspecial!.hasProjectile).toBe(true);
    const projHb = nspecial!.hitboxes[0];
    expect(projHb.type).toBe(2);
    expect(projHb.projectile?.hspeed).toBe(18);
    const projsAtSpawn = getActiveProjectiles(nspecial!, projHb.startFrame!, false);
    expect(projsAtSpawn.length).toBe(1);
    expect(projsAtSpawn[0].x).toBe(32);

    // Verify colors.gml 6 palettes
    expect(mod.colorData).not.toBeNull();
    expect(mod.colorData!.numPalettes).toBe(6);

    // Verify built-in hurtbox (ex_guy_hurt_box / ex_guy_crouch_box) and custom *_hurt sprite
    const idleMove = mod.moves.find((m) => m.id === 'move_idle');
    expect(idleMove?.builtinHurtbox).toEqual({ w: 42, h: 59, assetName: 'ex_guy_hurt_box' });
    const crouchMove = mod.moves.find((m) => m.id === 'move_crouch');
    expect(crouchMove?.builtinHurtbox).toEqual({ w: 42, h: 36, assetName: 'ex_guy_crouch_box' });
    const ftiltMove = mod.moves.find((m) => m.id === 'ftilt');
    expect(ftiltMove?.hurtboxSprite?.key).toBe('ftilt_hurt');
  });

  it('gracefully loads an unfinished WIP mod missing config.ini, load.gml, colors.gml, sprites, or windows', async () => {
    // Minimal 24-byte PNG header (128x64)
    const makePngHeader = (w: number, h: number) => {
      const b = new Uint8Array(24);
      b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
      const dv = new DataView(b.buffer);
      dv.setUint32(16, w, false);
      dv.setUint32(20, h, false);
      return b;
    };

    const textFiles: Record<string, string> = {
      // Attack 1: hitboxes & windows written, sprite NOT drawn yet
      'scripts/attacks/ftilt.gml': `
        set_attack_value(AT_FTILT, AG_NUM_WINDOWS, 2);
        set_window_value(AT_FTILT, 1, AG_WINDOW_LENGTH, 6);
        set_window_value(AT_FTILT, 2, AG_WINDOW_LENGTH, 10);
        set_num_hitboxes(AT_FTILT, 1);
        set_hitbox_value(AT_FTILT, 1, HG_WINDOW, 2);
        set_hitbox_value(AT_FTILT, 1, HG_LIFETIME, 3);
        set_hitbox_value(AT_FTILT, 1, HG_WIDTH, 60);
        set_hitbox_value(AT_FTILT, 1, HG_HEIGHT, 40);
        set_hitbox_value(AT_FTILT, 1, HG_DAMAGE, 7);
      `,
      // Attack 2: sprite assigned, 0 windows written yet
      'scripts/attacks/jab.gml': `
        set_attack_value(AT_JAB, AG_SPRITE, sprite_get("jab"));
      `,
      // Attack 3: half-finished file with syntax error
      'scripts/attacks/utilt.gml': `
        set_attack_value(AT_UTILT, AG_NUM_WINDOWS, 1);
        set_window_value(AT_UTILT, 1, AG_WINDOW_LENGTH, 8);
        if (broken_expr ==
      `,
    };
    const binFiles: Record<string, Uint8Array> = {
      'sprites/jab_strip4.png': makePngHeader(256, 64),
      'sprites/fstrong_strip6.png': makePngHeader(384, 64), // Unbound WIP sprite!
    };

    const wipSource: ModFileSource = {
      id: 'My_WIP_Char',
      sourceKind: 'folder',
      canReload: true,
      listPaths: () => [...Object.keys(textFiles), ...Object.keys(binFiles)],
      readText: async (p) => textFiles[p] ?? null,
      readBytes: async (p) => binFiles[p] ?? null,
      readHeaderBytes: async (p) => binFiles[p] ?? null,
    };

    const mod = await parseRoAMod(wipSource);
    expect(mod.name).toBe('My_WIP_Char');
    expect(mod.colorData).toBeNull();

    // FTilt works without sprite
    const ftilt = mod.moves.find((m) => m.id === 'ftilt');
    expect(ftilt).toBeDefined();
    expect(ftilt!.sprite).toBeNull();
    expect(ftilt!.totalFrames).toBe(16);
    expect(ftilt!.hitboxes.length).toBe(1);
    expect(ftilt!.warnings.length).toBeGreaterThan(0);

    // Jab gets synthesized preview frames even with 0 windows
    const jab = mod.moves.find((m) => m.id === 'jab');
    expect(jab).toBeDefined();
    expect(jab!.totalFrames).toBe(20);
    expect(jab!.spriteOffsetIsFallback).toBe(true);

    // UTilt recovers past syntax error and still extracts its valid window
    const utilt = mod.moves.find((m) => m.id === 'utilt');
    expect(utilt).toBeDefined();
    expect(utilt!.totalFrames).toBe(8);

    // Unbound fstrong sprite shows up in 'sprites' category
    const unboundFstrong = mod.moves.find((m) => m.id === 'spr_fstrong');
    expect(unboundFstrong).toBeDefined();
    expect(unboundFstrong!.category).toBe('sprites');
    expect(unboundFstrong!.totalFrames).toBe(30);
  });
});

describe('Smart character search (name, multi-word, compact, author, ID, description)', () => {
  const sample = [
    { id: '1866016173', numericId: '1866016173', name: 'Guadua', author: 'Danieru', description: 'The biggest baddest panda' },
    { id: '1878447286', numericId: '1878447286', name: 'Dio  Brando', author: 'JoJoModder', description: 'Stardust Crusaders vampire' },
    { id: '1874888096', numericId: '1874888096', name: 'Sakuya Izayoi(Balanced)', author: 'TouhouDev', description: 'Scarlet Devil Mansion maid' },
  ];

  it('matches by character name, collapsed spaces, multi-word, ID, author, and description', () => {
    expect(scoreCharacterMatch(sample[0], 'guadua')).toBeGreaterThan(80);
    expect(scoreCharacterMatch(sample[0], '1866016173')).toBeGreaterThan(50);
    expect(scoreCharacterMatch(sample[1], 'dio brando')).toBeGreaterThan(80);
    expect(scoreCharacterMatch(sample[1], 'diobrando')).toBeGreaterThan(80);
    expect(scoreCharacterMatch(sample[2], 'sakuya balanced')).toBeGreaterThan(50);
    expect(scoreCharacterMatch(sample[2], 'scarlet devil')).toBeGreaterThan(0);
    expect(scoreCharacterMatch(sample[0], 'nonexistent')).toBe(0);
  });
});

describe('Scale reference dummy dimensions & hitbox intersection', () => {
  it('exposes exact official RoA hurtbox sizes and detects active hitbox hits', async () => {
    const zIdle = getDummyDimensions('zetterburn', 'idle');
    expect(zIdle.w).toBe(42);
    expect(zIdle.h).toBe(59);
    const zCrouch = getDummyDimensions('zetterburn', 'crouch');
    expect(zCrouch.w).toBe(42);
    expect(zCrouch.h).toBe(36);
    const eIdle = getDummyDimensions('etalus', 'idle');
    expect(eIdle.w).toBe(80);
    expect(eIdle.h).toBe(64);

    const demoDir = path.resolve(process.cwd(), 'demo', 'ROA_Character_Template');
    const mod = await parseRoAMod(makeNodeSource(demoDir, 'ROA_Character_Template'));
    const ftilt = mod.moves.find((m) => m.id === 'ftilt')!;
    const activeFrame = (ftilt.startup ?? 1) - 1;

    const baseOpts: StageRenderOptions = {
      zoom: 2.5,
      panX: 0,
      panY: 56,
      showSprite: true,
      showHitbox: true,
      showHurtbox: true,
      showAngle: true,
      showProjectile: true,
      showGrid: true,
      simMove: false,
      flip: false,
      whiffMode: false,
      useAirSprite: false,
      showDummy: true,
      dummyPreset: 'zetterburn',
      dummyPose: 'idle',
      dummyX: 40,
      dummyY: 0,
      showWall: false,
      wallX: 90,
      wallY: -150,
      wallW: 48,
      wallH: 120,
      paletteIndex: 0,
      rawMask: false,
      hoveredHitboxIndex: null,
      selectedHitboxIndex: null,
    };

    // Dummy close in front gets hit on active frame
    expect(getHitboxesHittingDummy(ftilt, activeFrame, baseOpts).length).toBeGreaterThan(0);
    // Dummy far away does not get hit
    expect(getHitboxesHittingDummy(ftilt, activeFrame, { ...baseOpts, dummyX: 300 })).toEqual([]);
    // Dummy off returns no hits
    expect(getHitboxesHittingDummy(ftilt, activeFrame, { ...baseOpts, showDummy: false })).toEqual([]);
    // Drag hit-test hits inside Zetterburn box [19..61] x [-59..0]
    expect(hitTestReferenceDummy(baseOpts, 40, -30)).toBe(true);
    expect(hitTestReferenceDummy(baseOpts, 200, -30)).toBe(false);
  });
});

describe('v1.2.0: Branch windows, Air sprite/hurtbox, and Dynamic hitbox preview', () => {
  it('parses hidden branch windows past AG_NUM_WINDOWS, air sprite/hurtbox, and previews dynamic hitboxes', async () => {
    const makePngHeader = (w: number, h: number) => {
      const b = new Uint8Array(24);
      b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
      const dv = new DataView(b.buffer);
      dv.setUint32(16, w, false);
      dv.setUint32(20, h, false);
      return b;
    };

    const textFiles: Record<string, string> = {
      'config.ini': `[general]\nname="BranchTester"\n`,
      'scripts/attacks/uspecial.gml': `
        set_attack_value(AT_USPECIAL, AG_SPRITE, sprite_get("uspecial_ground"));
        set_attack_value(AT_USPECIAL, AG_AIR_SPRITE, sprite_get("uspecial"));
        set_attack_value(AT_USPECIAL, AG_HURTBOX_SPRITE, sprite_get("uspecial_groundhurt"));
        set_attack_value(AT_USPECIAL, AG_HURTBOX_AIR_SPRITE, sprite_get("uspecial_hurt"));
        set_attack_value(AT_USPECIAL, AG_NUM_WINDOWS, 3);

        set_window_value(AT_USPECIAL, 1, AG_WINDOW_LENGTH, 12);
        set_window_value(AT_USPECIAL, 2, AG_WINDOW_LENGTH, 16);
        set_window_value(AT_USPECIAL, 3, AG_WINDOW_LENGTH, 20);

        // Hidden follow-up branch windows (jumped to from attack_update.gml on grapple hit)
        set_window_value(AT_USPECIAL, 4, AG_WINDOW_LENGTH, 16);
        set_window_value(AT_USPECIAL, 4, AG_WINDOW_ANIM_FRAMES, 4);
        set_window_value(AT_USPECIAL, 4, AG_WINDOW_ANIM_FRAME_START, 15);
        set_window_value(AT_USPECIAL, 5, AG_WINDOW_LENGTH, 16);
        set_window_value(AT_USPECIAL, 5, AG_WINDOW_ANIM_FRAMES, 3);
        set_window_value(AT_USPECIAL, 5, AG_WINDOW_ANIM_FRAME_START, 19);

        set_num_hitboxes(AT_USPECIAL, 1);
        set_hitbox_value(AT_USPECIAL, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_USPECIAL, 1, HG_WINDOW, 0);
        set_hitbox_value(AT_USPECIAL, 1, HG_WIDTH, 24);
        set_hitbox_value(AT_USPECIAL, 1, HG_HEIGHT, 24);

        // Dynamic follow-up hitbox spawned via create_hitbox(AT_USPECIAL, 2, ...)
        set_hitbox_value(AT_USPECIAL, 2, HG_HITBOX_TYPE, 1);
        set_hitbox_value(AT_USPECIAL, 2, HG_WINDOW, 0);
        set_hitbox_value(AT_USPECIAL, 2, HG_LIFETIME, 3);
        set_hitbox_value(AT_USPECIAL, 2, HG_HITBOX_X, 30);
        set_hitbox_value(AT_USPECIAL, 2, HG_HITBOX_Y, -30);
        set_hitbox_value(AT_USPECIAL, 2, HG_WIDTH, 60);
        set_hitbox_value(AT_USPECIAL, 2, HG_HEIGHT, 60);
        set_hitbox_value(AT_USPECIAL, 2, HG_DAMAGE, 6);
        set_hitbox_value(AT_USPECIAL, 2, HG_ANGLE, 260);
      `,
    };
    const binFiles: Record<string, Uint8Array> = {
      'sprites/uspecial_ground_strip22.png': makePngHeader(22 * 64, 64),
      'sprites/uspecial_strip22.png': makePngHeader(22 * 64, 64),
      'sprites/uspecial_groundhurt_strip22.png': makePngHeader(22 * 64, 64),
      'sprites/uspecial_hurt_strip22.png': makePngHeader(22 * 64, 64),
    };
    const src: ModFileSource = {
      id: 'branch_test',
      sourceKind: 'folder',
      canReload: false,
      listPaths: () => [...Object.keys(textFiles), ...Object.keys(binFiles)],
      readText: async (p) => textFiles[p] ?? null,
      readBytes: async (p) => binFiles[p] ?? null,
      readHeaderBytes: async (p) => binFiles[p] ?? null,
    };

    const mod = await parseRoAMod(src);
    const uspecial = mod.moves.find((m) => m.id === 'uspecial')!;
    expect(uspecial).toBeDefined();

    // Base stats stay strictly on main path (W1..W3 = 48f)
    expect(uspecial.totalFrames).toBe(48);
    expect(uspecial.branchWindowCount).toBe(2);
    expect(uspecial.totalFramesWithBranch).toBe(80);
    expect(getEffectiveTotalFrames(uspecial, false)).toBe(48);

    // Branch flags and startFrames
    expect(uspecial.windows.length).toBe(5);
    expect(uspecial.windows[2].isBranch).toBe(false);
    expect(uspecial.windows[3].isBranch).toBe(true);
    expect(uspecial.windows[3].startFrame).toBe(48);
    expect(uspecial.windows[4].isBranch).toBe(true);
    expect(uspecial.windows[4].startFrame).toBe(64);

    // Ground & Air sprites and hurtboxes both resolved
    expect(uspecial.sprite?.key).toBe('uspecial_ground');
    expect(uspecial.airSprite?.key).toBe('uspecial');
    expect(uspecial.hurtboxSprite?.key).toBe('uspecial_groundhurt');
    expect(uspecial.airHurtboxSprite?.key).toBe('uspecial_hurt');

    // Dynamic-only Hitbox #2 does NOT hit dummy until selected/hovered for preview
    const dynHb = uspecial.hitboxes.find((h) => h.index === 2)!;
    expect(dynHb.dynamicOnly).toBe(true);

    const opts: StageRenderOptions = {
      zoom: 2.5,
      panX: 0,
      panY: 56,
      showSprite: true,
      showHitbox: true,
      showHurtbox: true,
      showAngle: true,
      showProjectile: true,
      showGrid: true,
      simMove: false,
      flip: false,
      whiffMode: false,
      useAirSprite: true,
      showDummy: true,
      dummyPreset: 'zetterburn',
      dummyPose: 'idle',
      dummyX: 40,
      dummyY: 0,
      showWall: false,
      wallX: 90,
      wallY: -150,
      wallW: 48,
      wallH: 120,
      paletteIndex: 0,
      rawMask: false,
      hoveredHitboxIndex: null,
      selectedHitboxIndex: null,
    };
    expect(getHitboxesHittingDummy(uspecial, 65, opts)).toEqual([]);
    expect(
      getHitboxesHittingDummy(uspecial, 65, { ...opts, selectedHitboxIndex: 2 }),
    ).toEqual([2]);
  });
});

describe('v1.3.0: Generic Multi-Form / Stand switcher & Script Alt-Sprites', () => {
  it('auto-detects conditional Stand/mode forms (bool flag & get_synced_var) and dynamic script alt sprites', async () => {
    const makePngHeader = (w: number, h: number) => {
      const b = new Uint8Array(24);
      b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
      const dv = new DataView(b.buffer);
      dv.setUint32(16, w, false);
      dv.setUint32(20, h, false);
      return b;
    };

    const textFiles: Record<string, string> = {
      'config.ini': '[general]\nname="GenericStandChar"\n',
      'scripts/init.gml': `
        is_stand = 0;
        if (is_stand) {
          char_height = 84;
          gravity_speed = 0;
        } else {
          char_height = 68;
          gravity_speed = 0.5;
        }
      `,
      'scripts/attacks/fstrong.gml': `
        if (is_stand) {
          set_attack_value(AT_FSTRONG, AG_SPRITE, sprite_get("stand_fstrong"));
          set_attack_value(AT_FSTRONG, AG_NUM_WINDOWS, 2);
          set_window_value(AT_FSTRONG, 1, AG_WINDOW_LENGTH, 10);
          set_window_value(AT_FSTRONG, 2, AG_WINDOW_LENGTH, 12);
          set_num_hitboxes(AT_FSTRONG, 1);
          set_hitbox_value(AT_FSTRONG, 1, HG_WINDOW, 2);
          set_hitbox_value(AT_FSTRONG, 1, HG_LIFETIME, 4);
          set_hitbox_value(AT_FSTRONG, 1, HG_WIDTH, 90);
          set_hitbox_value(AT_FSTRONG, 1, HG_HEIGHT, 60);
          set_hitbox_value(AT_FSTRONG, 1, HG_DAMAGE, 14);
        } else {
          set_attack_value(AT_FSTRONG, AG_SPRITE, sprite_get("fstrong"));
          set_attack_value(AT_FSTRONG, AG_NUM_WINDOWS, 2);
          set_window_value(AT_FSTRONG, 1, AG_WINDOW_LENGTH, 12);
          set_window_value(AT_FSTRONG, 2, AG_WINDOW_LENGTH, 18);
          set_num_hitboxes(AT_FSTRONG, 1);
          set_hitbox_value(AT_FSTRONG, 1, HG_WINDOW, 2);
          set_hitbox_value(AT_FSTRONG, 1, HG_LIFETIME, 3);
          set_hitbox_value(AT_FSTRONG, 1, HG_WIDTH, 70);
          set_hitbox_value(AT_FSTRONG, 1, HG_HEIGHT, 40);
          set_hitbox_value(AT_FSTRONG, 1, HG_DAMAGE, 8);
        }
      `,
      'scripts/attacks/fair.gml': `
        if (is_stand) {
          set_attack_value(AT_FAIR, AG_SPRITE, sprite_get("stand_fair"));
          set_attack_value(AT_FAIR, AG_NUM_WINDOWS, 1);
          set_window_value(AT_FAIR, 1, AG_WINDOW_LENGTH, 18);
        } else {
          set_attack_value(AT_FAIR, AG_SPRITE, sprite_get("fair"));
          set_attack_value(AT_FAIR, AG_NUM_WINDOWS, 1);
          set_window_value(AT_FAIR, 1, AG_WINDOW_LENGTH, 22);
        }
      `,
      'scripts/attack_update.gml': `
        // Live facing swap for base fair
        if (spr_dir == -1) {
          set_attack_value(AT_FAIR, AG_SPRITE, sprite_get("fair_left"));
        }
        // Commented-out dead code must be ignored:
        // set_attack_value(AT_FAIR, AG_SPRITE, sprite_get("fair_dead"));
      `,
    };

    const binFiles: Record<string, Uint8Array> = {
      'sprites/fstrong_strip4.png': makePngHeader(256, 64),
      'sprites/stand_fstrong_strip4.png': makePngHeader(256, 64),
      'sprites/fair_strip4.png': makePngHeader(256, 64),
      'sprites/stand_fair_strip4.png': makePngHeader(256, 64),
      'sprites/fair_left_strip4.png': makePngHeader(256, 64),
      'sprites/fair_dead_strip4.png': makePngHeader(256, 64),
    };

    const src: ModFileSource = {
      id: 'generic_stand_test',
      sourceKind: 'folder',
      canReload: false,
      listPaths: () => [...Object.keys(textFiles), ...Object.keys(binFiles)],
      readText: async (p) => textFiles[p] ?? null,
      readBytes: async (p) => binFiles[p] ?? null,
      readHeaderBytes: async (p) => binFiles[p] ?? null,
    };

    const mod = await parseRoAMod(src);

    // Auto-detected 2 forms: default + is_stand
    expect(mod.forms?.length).toBe(2);
    const baseForm = mod.forms![0];
    const standForm = mod.forms![1];
    expect(baseForm.isDefault).toBe(true);
    expect(standForm.label).toBe('is_stand');
    expect(baseForm.stats.charHeight).toBe(68);
    expect(standForm.stats.charHeight).toBe(84);
    expect(standForm.stats.gravitySpeed).toBe(0);

    // Base vs Stand FStrong differ completely
    const baseFs = baseForm.moves.find((m) => m.id === 'fstrong')!;
    const standFs = standForm.moves.find((m) => m.id === 'fstrong')!;
    expect(baseFs.sprite?.key).toBe('fstrong');
    expect(baseFs.maxDamage).toBe(8);
    expect(standFs.sprite?.key).toBe('stand_fstrong');
    expect(standFs.maxDamage).toBe(14);
    expect(standFs.totalFrames).toBe(22);

    // Dynamic script alt-sprite detected for fair (`fair_left`), commented `fair_dead` ignored!
    const baseFair = baseForm.moves.find((m) => m.id === 'fair')!;
    expect(baseFair.altSprites?.map((v) => v.sprite.key)).toEqual(['fair_left']);
    const visuals = resolveActiveMoveVisuals(baseFair, {
      useAirSprite: false,
      activeAltSpriteId: 'script_fair_left',
    });
    expect(visuals.sprite?.key).toBe('fair_left');

    // Stand sprites & script alt sprites are NOT dumped into unbound 'sprites' category
    const unboundKeys = baseForm.moves.filter((m) => m.category === 'sprites').map((m) => m.nameKey);
    expect(unboundKeys).toEqual(['fair_dead']);
  });

  it('preserves hitbox/projectile-only summon/article attack files and resolves HG_PROJECTILE_COLLISION_SPRITE', async () => {
    const makePngHeader = (w: number, h: number) => {
      const b = new Uint8Array(24);
      b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
      const dv = new DataView(b.buffer);
      dv.setUint32(16, w, false);
      dv.setUint32(20, h, false);
      return b;
    };

    const textFiles: Record<string, string> = {
      'config.ini': '[general]\nname="PartnerTest"\n',
      'scripts/attacks/fspecial_2.gml': `
        set_attack_value(AT_FSPECIAL_2, AG_CATEGORY, 2);
        set_num_hitboxes(AT_FSPECIAL_2, 2);
        set_hitbox_value(AT_FSPECIAL_2, 1, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_FSPECIAL_2, 1, HG_WINDOW, 1);
        set_hitbox_value(AT_FSPECIAL_2, 1, HG_LIFETIME, 45);
        set_hitbox_value(AT_FSPECIAL_2, 1, HG_WIDTH, 94);
        set_hitbox_value(AT_FSPECIAL_2, 1, HG_HEIGHT, 52);
        set_hitbox_value(AT_FSPECIAL_2, 1, HG_DAMAGE, 3);
        set_hitbox_value(AT_FSPECIAL_2, 1, HG_PROJECTILE_HSPEED, 12);
        set_hitbox_value(AT_FSPECIAL_2, 1, HG_PROJECTILE_SPRITE, asset_get("empty_sprite"));
        set_hitbox_value(AT_FSPECIAL_2, 1, HG_PROJECTILE_COLLISION_SPRITE, sprite_get("pandy_fproj"));

        set_hitbox_value(AT_FSPECIAL_2, 2, HG_HITBOX_TYPE, 2);
        set_hitbox_value(AT_FSPECIAL_2, 2, HG_WINDOW, 2);
        set_hitbox_value(AT_FSPECIAL_2, 2, HG_LIFETIME, 8);
        set_hitbox_value(AT_FSPECIAL_2, 2, HG_WIDTH, 94);
        set_hitbox_value(AT_FSPECIAL_2, 2, HG_HEIGHT, 52);
        set_hitbox_value(AT_FSPECIAL_2, 2, HG_DAMAGE, 5);
      `,
    };
    const binFiles: Record<string, Uint8Array> = {
      'sprites/pandy_fproj_strip4.png': makePngHeader(256, 64),
    };
    const src: ModFileSource = {
      id: 'partner_test',
      sourceKind: 'folder',
      canReload: false,
      listPaths: () => [...Object.keys(textFiles), ...Object.keys(binFiles)],
      readText: async (p) => textFiles[p] ?? null,
      readBytes: async (p) => binFiles[p] ?? null,
      readHeaderBytes: async (p) => binFiles[p] ?? null,
    };

    const mod = await parseRoAMod(src);
    const fs2 = mod.moves.find((m) => m.id === 'fspecial_2');
    expect(fs2).toBeDefined();
    expect(fs2!.category).toBe('extra');
    expect(fs2!.totalFrames).toBe(45);
    expect(fs2!.hitboxes.length).toBe(2);
    expect(fs2!.hitboxes[0].dynamicOnly).toBe(false);
    expect(fs2!.hitboxes[0].projectile?.sprite?.key).toBe('pandy_fproj');
    expect(fs2!.hitboxes[1].dynamicOnly).toBe(false);
    expect(fs2!.maxDamage).toBe(5);
  });

  it('evaluates get_color_profile_slot_* in init.gml per palette before init_shader.gml', async () => {
    const textFiles: Record<string, string> = {
      'config.ini': `[general]\nname="FlameTest"\n`,
      'scripts/colors.gml': `
        set_color_profile_slot(0, 2, 255, 239, 124);
        set_color_profile_slot_range(2, 1, 1, 1);
        set_num_palettes(2);
        // green
        set_color_profile_slot(1, 2, 202, 255, 128);
      `,
      'scripts/init.gml': `
        blue = false;
        var col_num = get_player_color(player);
        fire_col = [get_color_profile_slot_r(col_num, 2), get_color_profile_slot_g(col_num, 2), get_color_profile_slot_b(col_num, 2)];
      `,
      'scripts/init_shader.gml': `
        if ("blue" not in self) exit;
        set_character_color_slot(2, fire_col[0], fire_col[1], fire_col[2]);
      `,
    };
    const src: ModFileSource = {
      id: 'flame_palette_test',
      sourceKind: 'folder',
      canReload: false,
      listPaths: () => Object.keys(textFiles),
      readText: async (p) => textFiles[p] ?? null,
      readBytes: async () => null,
      readHeaderBytes: async () => null,
    };

    const mod = await parseRoAMod(src);
    expect(mod.colorData).not.toBeNull();
    expect(mod.colorData!.palettes[0].effectiveSlots[2]).toEqual({ r: 255, g: 239, b: 124 });
    expect(mod.colorData!.palettes[1].effectiveSlots[2]).toEqual({ r: 202, g: 255, b: 128 });
  });
});
