import { parseGml } from './gml/parser';
import type { GmlProgram } from './gml/ast';
import { extractSpriteRefName, GmlVM, toNum, type GmlValue } from './gml/evaluator';
import {
  detectFormTriggers,
  extractScriptAltSprites,
  type FormTriggerSpec,
} from './formDetector';
import {
  AG_CONSTANTS,
  AT_CONSTANTS,
  AT_ID_TO_NAME,
  CATEGORY_ORDER,
  HG_CONSTANTS,
  HG_NON_INHERITED_KEYS,
  MOVEMENT_SPRITES,
  STANDARD_MOVES,
} from './roaConstants';
import { parseColorsAndShader } from './colorsParser';
import { DYNAMIC_SCRIPT_FILES, extractDynamicSnippets } from './dynamicScripts';
import { computeActiveSpans } from './frameMath';
import { computeAtlasGrid, readPngDimensions } from './pngSlicer';
import type {
  AttackWindow,
  BuiltinHurtboxSpec,
  CharacterForm,
  CharacterStats,
  HitboxData,
  MoveCategoryKey,
  MoveData,
  MoveSpriteVariant,
  ParseDiagnostic,
  ProjectileData,
  RoAMod,
  SpriteAsset,
} from './types';

/** Official RoA engine built-in hurtbox asset dimensions (world pixels, 1x scale). */
function resolveBuiltinHurtboxAsset(assetName: string): BuiltinHurtboxSpec | null {
  const k = assetName.toLowerCase().trim();
  if (!k || k === 'empty_sprite') return null;
  const known: Record<string, [number, number]> = {
    ex_guy_hurt_box: [42, 59],
    ex_guy_crouch_box: [42, 36],
    ex_guy_hurtbox: [42, 59],
    zetter_hurtbox: [42, 59],
    zetter_crouchbox: [42, 36],
    fire_hurtbox: [42, 59],
    fire_crouchbox: [42, 36],
    orca_hurtbox: [61, 44],
    orca_crouchbox: [67, 27],
    water_hurtbox: [61, 44],
    water_crouchbox: [67, 27],
    bug_hurtbox: [60, 64],
    bug_crouchbox: [60, 35],
    earth_hurtbox: [60, 64],
    earth_crouchbox: [60, 35],
    bear_hurtbox: [80, 64],
    bear_crouchbox: [80, 34],
    ice_hurtbox: [80, 64],
    ice_crouchbox: [80, 34],
    wolf_hurtbox: [75, 44],
    wolf_crouchbox: [75, 27],
    ori_hurtbox: [47, 49],
    ori_crouchbox: [57, 27],
  };
  if (known[k]) {
    const [w, h] = known[k];
    return { w, h, assetName };
  }
  if (k.includes('crouch')) return { w: 42, h: 36, assetName };
  if (k.includes('hurt')) return { w: 42, h: 59, assetName };
  return null;
}

export interface ModFileSource {
  id: string;
  sourceKind: 'demo' | 'folder' | 'zip';
  canReload: boolean;
  listPaths(): string[];
  readText(relPath: string): Promise<string | null>;
  readBytes(relPath: string): Promise<Uint8Array | null>;
  readHeaderBytes?(relPath: string, maxBytes: number): Promise<Uint8Array | null>;
  getAssetUrl?(relPath: string): Promise<string | null>;
  snapshotFiles?(): Promise<Record<string, Uint8Array>>;
}

interface RawAttackBucket {
  atkId: number;
  atkConst: string;
  sourceFile: string;
  rawSource: string;
  stemHint: string;
  attackValues: Map<number, GmlValue>;
  windows: Map<number, Map<number, GmlValue>>;
  hitboxes: Map<number, Map<number, GmlValue>>;
  numHitboxes: number | null;
}

function parseIniConfig(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  const cleaned = text.replace(/^\uFEFF/, '');
  for (const rawLine of cleaned.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';') || line.startsWith('#') || line.startsWith('[')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim().toLowerCase();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function numOrNull(vm: GmlVM, name: string): number | null {
  if (!vm.instanceVars.has(name)) return null;
  const v = vm.instanceVars.get(name);
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  return null;
}

function getNumericKey(v: GmlValue): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === 'string') {
    const n = Number(v);
    if (Number.isFinite(n)) return Math.trunc(n);
  }
  return null;
}

function resolveHitboxValueWithInheritance(
  hitboxes: Map<number, Map<number, GmlValue>>,
  hbIdx: number,
  key: number,
  visited = new Set<number>(),
): { value: GmlValue | undefined; inheritedFrom: number | null } {
  const map = hitboxes.get(hbIdx);
  if (!map) return { value: undefined, inheritedFrom: null };

  if (map.has(key)) {
    return { value: map.get(key), inheritedFrom: null };
  }
  if (HG_NON_INHERITED_KEYS.has(key)) {
    return { value: undefined, inheritedFrom: null };
  }

  const parentRaw = map.get(HG_CONSTANTS.HG_PARENT_HITBOX);
  const parentIdx = parentRaw !== undefined ? Math.trunc(toNum(parentRaw, 0)) : 0;
  if (parentIdx > 0 && parentIdx !== hbIdx && !visited.has(parentIdx) && hitboxes.has(parentIdx)) {
    visited.add(hbIdx);
    const parentRes = resolveHitboxValueWithInheritance(hitboxes, parentIdx, key, visited);
    if (parentRes.value !== undefined) {
      return {
        value: parentRes.value,
        inheritedFrom: parentRes.inheritedFrom ?? parentIdx,
      };
    }
  }
  return { value: undefined, inheritedFrom: null };
}

function inferStemFromAtkConst(atkConst: string, fallbackStem: string): string {
  if (atkConst.startsWith('AT_')) {
    return atkConst.slice(3).toLowerCase();
  }
  return fallbackStem.toLowerCase();
}

function classifyMove(
  stem: string,
  atkConst: string,
  agCategory: number,
): { category: MoveCategoryKey; order: number; displayName: string } {
  const std = STANDARD_MOVES[stem.toLowerCase()];
  if (std) {
    return { category: std.category, order: std.order, displayName: std.labelEn };
  }
  // Check by AT_ constant stripped
  const constStem = atkConst.startsWith('AT_') ? atkConst.slice(3).toLowerCase() : '';
  if (constStem && STANDARD_MOVES[constStem]) {
    const s = STANDARD_MOVES[constStem];
    return { category: s.category, order: s.order, displayName: s.labelEn };
  }

  // Infer category from name or AG_CATEGORY
  const low = stem.toLowerCase();
  if (/special/.test(low)) return { category: 'specials', order: 42, displayName: stem };
  if (/strong/.test(low)) return { category: 'strongs', order: 16, displayName: stem };
  if (/air\b/.test(low)) return { category: 'aerials', order: 26, displayName: stem };
  if (agCategory === 1) return { category: 'aerials', order: 28, displayName: stem };
  if (agCategory === 2) return { category: 'specials', order: 48, displayName: stem };
  return { category: 'extra', order: 60, displayName: stem };
}

export async function parseRoAMod(source: ModFileSource): Promise<RoAMod> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const diagnostics: ParseDiagnostic[] = [];

  // Build case-insensitive file lookup map
  const allPaths = source.listPaths();
  const lowerToExact = new Map<string, string>();
  for (const p of allPaths) {
    const norm = p.replace(/\\/g, '/').replace(/^\/+/, '');
    lowerToExact.set(norm.toLowerCase(), norm);
  }

  const readTextCI = async (rel: string): Promise<string | null> => {
    const exact = lowerToExact.get(rel.toLowerCase());
    if (!exact) return null;
    return source.readText(exact);
  };

  const getUrlCI = async (rel: string): Promise<string | null> => {
    const exact = lowerToExact.get(rel.toLowerCase());
    if (!exact || !source.getAssetUrl) return null;
    return source.getAssetUrl(exact);
  };

  // 1. Parse config.ini
  const cfgText = (await readTextCI('config.ini')) ?? '';
  const cfg = parseIniConfig(cfgText);
  const modName = cfg['name'] || source.id;
  const modAuthor = cfg['author'] || '';
  const modType = parseInt(cfg['type'] || '0', 10) || 0;
  const majorVer = cfg['major version'] || '1';
  const minorVer = cfg['minor version'] || '0';
  const version = `${majorVer}.${minorVer}`;
  const description = cfg['description'] || '';
  const infoLines = [cfg['info1'], cfg['info2'], cfg['info3']].filter((s): s is string => Boolean(s && s.trim()));
  const workshopUrl = cfg['url'] || '';
  const urlDigits = workshopUrl.match(/\d{5,}/)?.[0] ?? null;
  const folderDigits = /^\d+$/.test(source.id) ? source.id : null;
  const numericId = folderDigits ?? urlDigits;

  // 2. Index sprites/*.png using ultra-fast 24-byte PNG IHDR reading
  const sprites: Record<string, SpriteAsset> = {};
  let oversizedSprites = 0;

  const spritePaths = allPaths
    .map((p) => p.replace(/\\/g, '/').replace(/^\/+/, ''))
    .filter((p) => /^sprites\/[^/]+\.png$/i.test(p))
    .sort();

  await Promise.all(
    spritePaths.map(async (relPath) => {
      const fileName = relPath.slice(relPath.lastIndexOf('/') + 1);
      const header = source.readHeaderBytes
        ? await source.readHeaderBytes(relPath, 32)
        : await source.readBytes(relPath);
      if (!header) return;
      const dims = readPngDimensions(header);
      if (!dims) return;

      const stripMatch = fileName.match(/^(.*)_strip(\d+)\.png$/i);
      const baseName = stripMatch ? stripMatch[1] : fileName.slice(0, -4);
      const frames = stripMatch ? Math.max(1, parseInt(stripMatch[2], 10)) : 1;
      const grid = computeAtlasGrid(dims.width, dims.height, frames);
      if (grid.oversized) oversizedSprites++;

      const key = baseName.toLowerCase();

      sprites[key] = {
        name: baseName,
        key,
        fileName,
        relPath,
        width: dims.width,
        height: dims.height,
        frames,
        frameW: grid.frameW,
        frameH: grid.frameH,
        cols: grid.cols,
        rows: grid.rows,
        oversized: grid.oversized,
        getUrl: source.getAssetUrl ? () => source.getAssetUrl!(relPath) : undefined,
        getBytes: async () => {
          const b = await source.readBytes(relPath);
          if (!b) throw new Error(`Missing sprite bytes: ${relPath}`);
          return b;
        },
      };
    }),
  );

  // Portrait / icon / preview images
  const portraitUrl =
    (await getUrlCI('portrait.png')) ??
    (await getUrlCI('charselect.png')) ??
    (await getUrlCI('preview.png')) ??
    null;
  const iconUrl = (await getUrlCI('icon.png')) ?? (await getUrlCI('result_small.png')) ?? null;
  const previewUrl = (await getUrlCI('preview.png')) ?? null;

  // 3. Pre-load & parse scripts ONCE so multi-form passes reuse cached ASTs cleanly
  const cfgSmallSprites = cfg['small sprites'] === '1';
  const initText = await readTextCI('scripts/init.gml');
  let initProg: GmlProgram | null = null;
  if (initText) {
    initProg = parseGml(initText);
    for (const err of initProg.errors.slice(0, 5)) {
      diagnostics.push({ level: 'warn', file: 'scripts/init.gml', message: err });
    }
  }

  const loadText = await readTextCI('scripts/load.gml');
  let loadProg: GmlProgram | null = null;
  if (loadText) {
    loadProg = parseGml(loadText);
    for (const err of loadProg.errors.slice(0, 5)) {
      diagnostics.push({ level: 'warn', file: 'scripts/load.gml', message: err });
    }
  }

  const colorsText = await readTextCI('scripts/colors.gml');
  const initShaderText = await readTextCI('scripts/init_shader.gml');

  const dynamicScriptsMap: Record<string, string> = {};
  for (const dynPath of DYNAMIC_SCRIPT_FILES) {
    const txt = await readTextCI(dynPath);
    if (txt) dynamicScriptsMap[dynPath] = txt;
  }

  const attackFiles = allPaths
    .map((p) => p.replace(/\\/g, '/').replace(/^\/+/, ''))
    .filter((p) => /^scripts\/attacks\/[^/]+\.gml$/i.test(p))
    .sort();

  const parsedAttacks: Array<{ path: string; stem: string; raw: string; program: GmlProgram }> = [];
  for (const atkPath of attackFiles) {
    const raw = await source.readText(atkPath);
    if (!raw) continue;
    const stem = atkPath.slice(atkPath.lastIndexOf('/') + 1).replace(/\.gml$/i, '');
    const program = parseGml(raw);
    if (program.errors.length > 0) {
      for (const err of program.errors.slice(0, 3)) {
        diagnostics.push({ level: 'warn', file: atkPath, message: err });
      }
    }
    parsedAttacks.push({ path: atkPath, stem, raw, program });
  }

  // Reusable execution pass (Pass 0 = default, optional Pass 1..N = detected multi-form/Stand branches)
  const executePass = (override?: FormTriggerSpec) => {
    const vm = new GmlVM();
    const offsets: Record<string, [number, number]> = {};
    const explicitOffsets = new Set<string>();
    const attackBuckets = new Map<number, RawAttackBucket>();
    let currentAttackFile = 'scripts/init.gml';
    let currentAttackRawSource = '';
    let currentStemHint = '';

    const getOrCreateBucket = (atkId: number): RawAttackBucket => {
      let bucket = attackBuckets.get(atkId);
      if (!bucket) {
        const atkConst = AT_ID_TO_NAME[atkId] || `AT_CUSTOM_${atkId}`;
        bucket = {
          atkId,
          atkConst,
          sourceFile: currentAttackFile,
          rawSource: currentAttackRawSource,
          stemHint: currentStemHint,
          attackValues: new Map(),
          windows: new Map(),
          hitboxes: new Map(),
          numHitboxes: null,
        };
        attackBuckets.set(atkId, bucket);
      }
      return bucket;
    };

    // Wire sprite inspection builtins to REAL indexed sprites!
    const lookupSpriteFromArg = (arg: GmlValue): SpriteAsset | null => {
      const ref = extractSpriteRefName(arg);
      if (!ref || ref.kind !== 'sprite') return null;
      return sprites[ref.name.toLowerCase()] ?? null;
    };
    vm.setBuiltin('sprite_get_number', (a) => lookupSpriteFromArg(a[0])?.frames ?? 1);
    vm.setBuiltin('sprite_get_width', (a) => lookupSpriteFromArg(a[0])?.frameW ?? 0);
    vm.setBuiltin('sprite_get_height', (a) => lookupSpriteFromArg(a[0])?.frameH ?? 0);
    vm.setBuiltin('sprite_get_xoffset', (a) => {
      const sp = lookupSpriteFromArg(a[0]);
      return sp ? (offsets[sp.key]?.[0] ?? 0) : 0;
    });
    vm.setBuiltin('sprite_get_yoffset', (a) => {
      const sp = lookupSpriteFromArg(a[0]);
      return sp ? (offsets[sp.key]?.[1] ?? 0) : 0;
    });

    // Apply form/variant override BEFORE running init.gml & attacks
    if (override) {
      if (override.kind === 'var') {
        vm.lockVar(override.varName, override.value);
      } else if (override.kind === 'synced_var') {
        vm.setBuiltin('get_synced_var', () => override.value);
      } else if (override.kind === 'player_color') {
        vm.setBuiltin('get_player_color', () => override.value);
      }
    }

    // Wire attack grid builtins
    vm.setBuiltin('set_attack_value', (a) => {
      if (a.length < 3) return 0;
      const atkId = getNumericKey(a[0]);
      const agKey = getNumericKey(a[1]);
      if (atkId === null || agKey === null) return 0;
      getOrCreateBucket(atkId).attackValues.set(agKey, a[2]);
      return 0;
    });
    vm.setBuiltin('get_attack_value', (a) => {
      if (a.length < 2) return 0;
      const atkId = getNumericKey(a[0]);
      const agKey = getNumericKey(a[1]);
      if (atkId === null || agKey === null) return 0;
      return attackBuckets.get(atkId)?.attackValues.get(agKey) ?? 0;
    });
    vm.setBuiltin('reset_attack_value', (a) => {
      if (a.length < 2) return 0;
      const atkId = getNumericKey(a[0]);
      const agKey = getNumericKey(a[1]);
      if (atkId === null || agKey === null) return 0;
      attackBuckets.get(atkId)?.attackValues.delete(agKey);
      return 0;
    });

    vm.setBuiltin('set_window_value', (a) => {
      if (a.length < 4) return 0;
      const atkId = getNumericKey(a[0]);
      const winIdx = getNumericKey(a[1]);
      const agKey = getNumericKey(a[2]);
      if (atkId === null || winIdx === null || agKey === null || winIdx < 0 || winIdx > 200) return 0;
      const bucket = getOrCreateBucket(atkId);
      let winMap = bucket.windows.get(winIdx);
      if (!winMap) {
        winMap = new Map();
        bucket.windows.set(winIdx, winMap);
      }
      winMap.set(agKey, a[3]);
      return 0;
    });
    vm.setBuiltin('get_window_value', (a) => {
      if (a.length < 3) return 0;
      const atkId = getNumericKey(a[0]);
      const winIdx = getNumericKey(a[1]);
      const agKey = getNumericKey(a[2]);
      if (atkId === null || winIdx === null || agKey === null) return 0;
      return attackBuckets.get(atkId)?.windows.get(winIdx)?.get(agKey) ?? 0;
    });
    vm.setBuiltin('reset_window_value', (a) => {
      if (a.length < 3) return 0;
      const atkId = getNumericKey(a[0]);
      const winIdx = getNumericKey(a[1]);
      const agKey = getNumericKey(a[2]);
      if (atkId === null || winIdx === null || agKey === null) return 0;
      attackBuckets.get(atkId)?.windows.get(winIdx)?.delete(agKey);
      return 0;
    });

    vm.setBuiltin('set_num_hitboxes', (a) => {
      if (a.length < 2) return 0;
      const atkId = getNumericKey(a[0]);
      const num = getNumericKey(a[1]);
      if (atkId === null || num === null) return 0;
      getOrCreateBucket(atkId).numHitboxes = Math.max(0, num);
      return 0;
    });
    vm.setBuiltin('get_num_hitboxes', (a) => {
      const atkId = getNumericKey(a[0]);
      if (atkId === null) return 0;
      const b = attackBuckets.get(atkId);
      if (!b) return 0;
      return b.numHitboxes ?? b.hitboxes.size;
    });

    vm.setBuiltin('set_hitbox_value', (a) => {
      if (a.length < 4) return 0;
      const atkId = getNumericKey(a[0]);
      const hbIdx = getNumericKey(a[1]);
      const hgKey = getNumericKey(a[2]);
      if (atkId === null || hbIdx === null || hgKey === null || hbIdx < 0 || hbIdx > 200) return 0;
      const bucket = getOrCreateBucket(atkId);
      let hbMap = bucket.hitboxes.get(hbIdx);
      if (!hbMap) {
        hbMap = new Map();
        bucket.hitboxes.set(hbIdx, hbMap);
      }
      hbMap.set(hgKey, a[3]);
      return 0;
    });
    vm.setBuiltin('get_hitbox_value', (a) => {
      if (a.length < 3) return 0;
      const atkId = getNumericKey(a[0]);
      const hbIdx = getNumericKey(a[1]);
      const hgKey = getNumericKey(a[2]);
      if (atkId === null || hbIdx === null || hgKey === null) return 0;
      const bucket = attackBuckets.get(atkId);
      if (!bucket) return 0;
      return resolveHitboxValueWithInheritance(bucket.hitboxes, hbIdx, hgKey).value ?? 0;
    });
    vm.setBuiltin('reset_hitbox_value', (a) => {
      if (a.length < 3) return 0;
      const atkId = getNumericKey(a[0]);
      const hbIdx = getNumericKey(a[1]);
      const hgKey = getNumericKey(a[2]);
      if (atkId === null || hbIdx === null || hgKey === null) return 0;
      attackBuckets.get(atkId)?.hitboxes.get(hbIdx)?.delete(hgKey);
      return 0;
    });

    // 4. Execute scripts/init.gml
    vm.setVar('small_sprites', cfgSmallSprites ? 1 : 0);
    vm.setVar('player', 1);

    if (initProg && initText) {
      currentAttackFile = 'scripts/init.gml';
      currentAttackRawSource = initText;
      vm.run(initProg, { maxSteps: 100_000 });
    }

    const smallSprites = Boolean(cfgSmallSprites || toNum(vm.getVar('small_sprites'), 0) > 0.5);
    const drawScale = smallSprites ? 2 : 1;

    // Extract character stats from init.gml
    const stats: CharacterStats = {
      charHeight: numOrNull(vm, 'char_height'),
      knockbackAdj: numOrNull(vm, 'knockback_adj'),
      walkSpeed: numOrNull(vm, 'walk_speed'),
      walkAccel: numOrNull(vm, 'walk_accel'),
      initialDashSpeed: numOrNull(vm, 'initial_dash_speed'),
      initialDashTime: numOrNull(vm, 'initial_dash_time'),
      dashSpeed: numOrNull(vm, 'dash_speed'),
      groundFriction: numOrNull(vm, 'ground_friction'),
      airAccel: numOrNull(vm, 'air_accel'),
      airMaxSpeed: numOrNull(vm, 'air_max_speed'),
      airFriction: numOrNull(vm, 'air_friction'),
      gravitySpeed: numOrNull(vm, 'gravity_speed'),
      hitstunGrav: numOrNull(vm, 'hitstun_grav'),
      maxFall: numOrNull(vm, 'max_fall'),
      fastFall: numOrNull(vm, 'fast_fall'),
      jumpSpeed: numOrNull(vm, 'jump_speed'),
      shortHopSpeed: numOrNull(vm, 'short_hop_speed'),
      djumpSpeed: numOrNull(vm, 'djump_speed'),
      maxDjumps: numOrNull(vm, 'max_djumps'),
      walljumpHsp: numOrNull(vm, 'walljump_hsp'),
      walljumpVsp: numOrNull(vm, 'walljump_vsp'),
      jumpStartTime: numOrNull(vm, 'jump_start_time'),
      waveLandTime: numOrNull(vm, 'wave_land_time'),
      waveLandAdj: numOrNull(vm, 'wave_land_adj'),
      airDodgeSpeed: numOrNull(vm, 'air_dodge_speed'),
      rollForwardMax: numOrNull(vm, 'roll_forward_max'),
      rollBackwardMax: numOrNull(vm, 'roll_backward_max'),
    };

    // Detect default & crouch hurtbox sprites (local PNG or RoA built-in asset_get like ex_guy_hurt_box)
    let defaultHurtboxSprite: SpriteAsset | null = null;
    let defaultBuiltinHurtbox: BuiltinHurtboxSpec | null = null;
    const initHurtRef = extractSpriteRefName(vm.getVar('hurtbox_spr'));
    if (initHurtRef && initHurtRef.kind === 'sprite') {
      defaultHurtboxSprite = sprites[initHurtRef.name.toLowerCase()] ?? null;
    } else if (initHurtRef && initHurtRef.kind === 'asset') {
      defaultBuiltinHurtbox = resolveBuiltinHurtboxAsset(initHurtRef.name);
    }
    if (!defaultHurtboxSprite && !defaultBuiltinHurtbox) {
      defaultHurtboxSprite = sprites['hurtbox_spr'] ?? sprites['hurtbox'] ?? sprites['idle_hurt'] ?? null;
    }

    let crouchHurtboxSprite: SpriteAsset | null = null;
    let crouchBuiltinHurtbox: BuiltinHurtboxSpec | null = null;
    const initCrouchRef = extractSpriteRefName(vm.getVar('crouchbox_spr'));
    if (initCrouchRef && initCrouchRef.kind === 'sprite') {
      crouchHurtboxSprite = sprites[initCrouchRef.name.toLowerCase()] ?? null;
    } else if (initCrouchRef && initCrouchRef.kind === 'asset') {
      crouchBuiltinHurtbox = resolveBuiltinHurtboxAsset(initCrouchRef.name);
    }
    if (!crouchHurtboxSprite && !crouchBuiltinHurtbox && sprites['crouchbox_spr']) {
      crouchHurtboxSprite = sprites['crouchbox_spr'];
    }

    // 5. Execute scripts/load.gml
    vm.setBuiltin('sprite_change_offset', (a) => {
      if (a.length < 3) return 0;
      const rawName = extractSpriteRefName(a[0])?.name ?? String(a[0] ?? '');
      if (!rawName) return 0;
      const ox = toNum(a[1], NaN);
      const oy = toNum(a[2], NaN);
      if (!Number.isFinite(ox) || !Number.isFinite(oy)) return 0;

      const key = rawName.toLowerCase();
      offsets[key] = [ox, oy];
      explicitOffsets.add(key);

      const applyHurt = a.length >= 4 && toNum(a[3], 0) > 0.5;
      if (applyHurt) {
        const hKey = `${key}_hurt`;
        if (!explicitOffsets.has(hKey)) {
          offsets[hKey] = [ox * drawScale, oy * drawScale];
        }
      }
      return 0;
    });
    vm.setBuiltin('sprite_change_collision_mask', () => 0);

    if (loadProg) {
      vm.run(loadProg, { maxSteps: 80_000, resetDefines: true });
    }

    // 8. Execute all cached scripts/attacks/*.gml ASTs
    let attackFilesParsed = 0;
    for (const entry of parsedAttacks) {
      currentAttackFile = entry.path;
      currentAttackRawSource = entry.raw;
      currentStemHint = entry.stem;

      const beforeBuckets = new Set(attackBuckets.keys());
      vm.run(entry.program, { maxSteps: 100_000, resetDefines: true });

      const canonicalAtkConst = `AT_${entry.stem.toUpperCase()}`;
      const expectedAtkId = AT_CONSTANTS[canonicalAtkConst];
      let touchedAny = false;
      for (const [id, b] of attackBuckets.entries()) {
        if (!beforeBuckets.has(id)) {
          b.sourceFile = entry.path;
          b.rawSource = entry.raw;
          b.stemHint = entry.stem;
          touchedAny = true;
        }
      }
      if (!touchedAny && expectedAtkId !== undefined && attackBuckets.has(expectedAtkId)) {
        const b = attackBuckets.get(expectedAtkId)!;
        b.sourceFile = entry.path;
        b.rawSource = entry.raw;
        b.stemHint = entry.stem;
        touchedAny = true;
      }

      if (touchedAny || entry.program.errors.length === 0) {
        attackFilesParsed++;
      }
    }

    // 9. Build MoveData objects from attackBuckets
    const moves: MoveData[] = [];

  for (const bucket of attackBuckets.values()) {
    const moveWarnings: string[] = [];
    const av = bucket.attackValues;
    const stem = inferStemFromAtkConst(bucket.atkConst, bucket.stemHint || `attack_${bucket.atkId}`);
    const agCategory = Math.trunc(toNum(av.get(AG_CONSTANTS.AG_CATEGORY), 0));

    // Determine window count
    const declaredWins = av.get(AG_CONSTANTS.AG_NUM_WINDOWS);
    let maxWinKey = 0;
    for (const wk of bucket.windows.keys()) {
      if (wk > maxWinKey) maxWinKey = wk;
    }
    const numWindows =
      declaredWins !== undefined ? Math.max(0, Math.trunc(toNum(declaredWins, 0))) : maxWinKey;

    const windows: AttackWindow[] = [];
    let hitCursor = 0;
    let whiffCursor = 0;

    const MAX_WINDOW_LENGTH = 600;
    const parseWindowEntry = (
      wi: number,
      wm: Map<number, GmlValue> | undefined,
      isBranch: boolean,
    ) => {
      const rawLength = Math.trunc(toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_LENGTH), 1));
      const length = Math.max(1, Math.min(MAX_WINDOW_LENGTH, rawLength));
      if (rawLength > MAX_WINDOW_LENGTH) {
        moveWarnings.push(`Window ${wi} length ${rawLength} clamped to ${MAX_WINDOW_LENGTH}f`);
      }
      const whifflagVal = toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_HAS_WHIFFLAG), 0);
      const hasWhifflag = whifflagVal > 0;
      const whiffLength = hasWhifflag ? Math.ceil(length * 1.5) : length;

      const animFrames = Math.max(1, Math.trunc(toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_ANIM_FRAMES), 1)));
      const animStart = Math.max(0, Math.trunc(toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_ANIM_FRAME_START), 0)));
      const hspeed = toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_HSPEED), 0);
      const vspeed = toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_VSPEED), 0);
      const hspeedType = Math.trunc(toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_HSPEED_TYPE), 0));
      const vspeedType = Math.trunc(toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_VSPEED_TYPE), 0));
      const windowType = Math.trunc(toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_TYPE), 0));
      const invincibility = Math.trunc(toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_INVINCIBILITY), 0));
      const cancelType = Math.trunc(toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_CANCEL_TYPE), 0));
      const cancelFrame = Math.trunc(toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_CANCEL_FRAME), 0));
      const hasSfx = toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_HAS_SFX), 0) > 0;
      const sfxFrame = Math.trunc(toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_SFX_FRAME), 0));
      const gotoRaw = wm?.get(AG_CONSTANTS.AG_WINDOW_GOTO);
      const gotoWindow = gotoRaw !== undefined && toNum(gotoRaw, 0) > 0 ? Math.trunc(toNum(gotoRaw, 0)) : null;
      const hasCustomFriction = toNum(wm?.get(AG_CONSTANTS.AG_WINDOW_HAS_CUSTOM_FRICTION), 0) > 0;
      const customAirFriction =
        wm?.has(AG_CONSTANTS.AG_WINDOW_CUSTOM_AIR_FRICTION)
          ? toNum(wm.get(AG_CONSTANTS.AG_WINDOW_CUSTOM_AIR_FRICTION), 0)
          : null;
      const customGroundFriction =
        wm?.has(AG_CONSTANTS.AG_WINDOW_CUSTOM_GROUND_FRICTION)
          ? toNum(wm.get(AG_CONSTANTS.AG_WINDOW_CUSTOM_GROUND_FRICTION), 0)
          : null;
      const customGravity =
        wm?.has(AG_CONSTANTS.AG_WINDOW_CUSTOM_GRAVITY)
          ? toNum(wm.get(AG_CONSTANTS.AG_WINDOW_CUSTOM_GRAVITY), 0)
          : null;

      windows.push({
        index: wi,
        startFrame: hitCursor,
        endFrame: hitCursor + length - 1,
        length,
        whiffStartFrame: whiffCursor,
        whiffEndFrame: whiffCursor + whiffLength - 1,
        whiffLength,
        animFrames,
        animStart,
        hspeed,
        vspeed,
        hspeedType,
        vspeedType,
        hasWhifflag,
        whifflagValue: whifflagVal,
        windowType,
        invincibility,
        cancelType,
        cancelFrame,
        hasSfx,
        sfxFrame,
        gotoWindow,
        hasCustomFriction,
        customAirFriction,
        customGroundFriction,
        customGravity,
        isBranch,
      });

      hitCursor += length;
      whiffCursor += whiffLength;
    };

    for (let wi = 1; wi <= numWindows; wi++) {
      parseWindowEntry(wi, bucket.windows.get(wi), false);
    }

    let totalFrames = hitCursor;
    let totalFramesWhiff = whiffCursor;

    // Also parse branch/hidden windows defined past AG_NUM_WINDOWS (e.g., grapple/grab/counter follow-ups!)
    const extraWinKeys =
      declaredWins !== undefined && maxWinKey > numWindows
        ? Array.from(bucket.windows.keys())
            .filter((wk) => {
              if (wk <= numWindows || wk > numWindows + 24) return false;
              const wm = bucket.windows.get(wk);
              return Boolean(
                wm &&
                  (wm.has(AG_CONSTANTS.AG_WINDOW_LENGTH) ||
                    wm.has(AG_CONSTANTS.AG_WINDOW_ANIM_FRAMES) ||
                    wm.has(AG_CONSTANTS.AG_WINDOW_ANIM_FRAME_START)),
              );
            })
            .sort((a, b) => a - b)
        : [];

    for (const bwi of extraWinKeys) {
      parseWindowEntry(bwi, bucket.windows.get(bwi), true);
    }

    const branchWindowCount = extraWinKeys.length;
    let totalFramesWithBranch = hitCursor;
    let totalFramesWhiffWithBranch = whiffCursor;

    // Article / Stand / summon-only attack scripts often declare hitboxes/projectiles with ZERO windows
    // and ZERO character sprite (e.g. Pandoria's AT_FSPECIAL_2 / AT_NSPECIAL_2 / AT_USPECIAL_2).
    // Synthesize a preview window so their hitboxes & projectile trajectories stay inspectable!
    let isSyntheticHitboxOnly = false;
    const rawAgSprite = extractSpriteRefName(av.get(AG_CONSTANTS.AG_SPRITE));
    const hasResolvedMainSprite = Boolean(
      (rawAgSprite && rawAgSprite.kind === 'sprite' && sprites[rawAgSprite.name.toLowerCase()]) ||
        sprites[stem.toLowerCase()],
    );
    if (windows.length === 0 && bucket.hitboxes.size > 0 && !hasResolvedMainSprite) {
      let maxHbEnd = 20;
      for (const hbMap of bucket.hitboxes.values()) {
        const cr = Math.max(0, Math.trunc(toNum(hbMap.get(HG_CONSTANTS.HG_WINDOW_CREATION_FRAME), 0)));
        const lf = Math.max(
          1,
          Math.trunc(
            toNum(
              hbMap.get(HG_CONSTANTS.HG_LIFETIME) ?? hbMap.get(HG_CONSTANTS.HG_PROJECTILE_LIFETIME),
              1,
            ),
          ),
        );
        if (cr + lf > maxHbEnd) maxHbEnd = cr + lf;
      }
      const previewLen = Math.max(15, Math.min(60, maxHbEnd));
      windows.push({
        index: 1,
        startFrame: 0,
        endFrame: previewLen - 1,
        length: previewLen,
        whiffStartFrame: 0,
        whiffEndFrame: previewLen - 1,
        whiffLength: previewLen,
        animFrames: 1,
        animStart: 0,
        hspeed: 0,
        vspeed: 0,
        hspeedType: 0,
        vspeedType: 0,
        hasWhifflag: false,
        whifflagValue: 0,
        windowType: 0,
        invincibility: 0,
        cancelType: 0,
        cancelFrame: 0,
        hasSfx: false,
        sfxFrame: 0,
        gotoWindow: null,
        hasCustomFriction: false,
        customAirFriction: null,
        customGroundFriction: null,
        customGravity: null,
      });
      totalFrames = previewLen;
      totalFramesWhiff = previewLen;
      totalFramesWithBranch = previewLen;
      totalFramesWhiffWithBranch = previewLen;
      isSyntheticHitboxOnly = true;
      moveWarnings.push(
        'Hitbox/projectile-only script (summon/article move with no character sprite or windows — previewing hitboxes & trajectory)',
      );
    }

    const winByIdx = new Map(windows.map((w) => [w.index, w]));

    // Build hitboxes with full HG_PARENT_HITBOX inheritance
    const hbIndices = Array.from(bucket.hitboxes.keys())
      .filter((i) => i >= 1)
      .sort((a, b) => a - b);

    const maxAllowedHb =
      bucket.numHitboxes !== null && bucket.numHitboxes > 0
        ? Math.max(bucket.numHitboxes, ...hbIndices) // keep extra dynamic hitboxes created via create_hitbox(>num) too!
        : hbIndices.length > 0
          ? hbIndices[hbIndices.length - 1]
          : 0;

    const hitboxes: HitboxData[] = [];
    let maxXReach: number | null = null;
    let minXReach: number | null = null;
    let maxUpReach: number | null = null;
    let maxDamage = 0;
    let hasProjectile = false;

    for (const hi of hbIndices) {
      if (maxAllowedHb > 0 && hi > maxAllowedHb) continue;
      const rawMap = bucket.hitboxes.get(hi);
      if (!rawMap) continue;

      const getHb = (key: number) => resolveHitboxValueWithInheritance(bucket.hitboxes, hi, key);
      const getHbNum = (key: number, def = 0): number => {
        const res = getHb(key);
        return res.value !== undefined ? toNum(res.value, def) : def;
      };

      const parentRaw = rawMap.get(HG_CONSTANTS.HG_PARENT_HITBOX);
      const parentIdx = parentRaw !== undefined ? Math.trunc(toNum(parentRaw, 0)) : null;
      const inheritedFrom =
        parentIdx && parentIdx > 0 && parentIdx !== hi && bucket.hitboxes.has(parentIdx)
          ? parentIdx
          : null;

      const hType = Math.trunc(getHbNum(HG_CONSTANTS.HG_HITBOX_TYPE, 1));
      const winVal = rawMap.get(HG_CONSTANTS.HG_WINDOW);
      const hWin = winVal !== undefined ? Math.trunc(toNum(winVal, 0)) : null;
      const creation = Math.max(0, Math.trunc(getHbNum(HG_CONSTANTS.HG_WINDOW_CREATION_FRAME, 0)));
      const rawLifetime = getHb(HG_CONSTANTS.HG_LIFETIME).value ?? getHb(HG_CONSTANTS.HG_PROJECTILE_LIFETIME).value;
      const lifetime = Math.max(1, Math.min(600, Math.trunc(toNum(rawLifetime, 1))));

      const hx = getHbNum(HG_CONSTANTS.HG_HITBOX_X, 0);
      const hy = getHbNum(HG_CONSTANTS.HG_HITBOX_Y, 0);
      const hw = Math.max(0, getHbNum(HG_CONSTANTS.HG_WIDTH, 0));
      const hh = Math.max(0, getHbNum(HG_CONSTANTS.HG_HEIGHT, 0));
      const shape = Math.trunc(getHbNum(HG_CONSTANTS.HG_SHAPE, 0));
      const damage = getHbNum(HG_CONSTANTS.HG_DAMAGE, 0);
      const angle = getHbNum(HG_CONSTANTS.HG_ANGLE, 361);
      const angleFlipper = Math.trunc(getHbNum(HG_CONSTANTS.HG_ANGLE_FLIPPER, 0));
      const bkb = getHbNum(HG_CONSTANTS.HG_BASE_KNOCKBACK, 0);
      const kbs = getHbNum(HG_CONSTANTS.HG_KNOCKBACK_SCALING, 0);
      const baseHitpause = getHbNum(HG_CONSTANTS.HG_BASE_HITPAUSE, 0);
      const extraHitpause = getHbNum(HG_CONSTANTS.HG_EXTRA_HITPAUSE, 0);
      const hitpauseScaling = getHbNum(HG_CONSTANTS.HG_HITPAUSE_SCALING, 0);
      const hitstunMultiplier = getHbNum(HG_CONSTANTS.HG_HITSTUN_MULTIPLIER, 1);
      const driftMultiplier = getHbNum(HG_CONSTANTS.HG_DRIFT_MULTIPLIER, 1);
      const sdiMultiplier = getHbNum(HG_CONSTANTS.HG_SDI_MULTIPLIER, 1);
      const priority = Math.trunc(getHbNum(HG_CONSTANTS.HG_PRIORITY, 1));
      const group = Math.trunc(getHbNum(HG_CONSTANTS.HG_HITBOX_GROUP, 0));
      const groundedness = Math.trunc(getHbNum(HG_CONSTANTS.HG_GROUNDEDNESS, 0));
      const effect = Math.trunc(getHbNum(HG_CONSTANTS.HG_EFFECT, 0));
      const techable = Math.trunc(getHbNum(HG_CONSTANTS.HG_TECHABLE, 0));
      const forceFlinch = Math.trunc(getHbNum(HG_CONSTANTS.HG_FORCE_FLINCH, 0));
      const ignoresProjectiles = getHbNum(HG_CONSTANTS.HG_IGNORES_PROJECTILES, 0) > 0;

      const munoName = getHb(HG_CONSTANTS.HG_MUNO_HITBOX_NAME).value;
      const hbName = typeof munoName === 'string' && munoName.trim() ? munoName.trim() : `Hitbox #${hi}`;

      // Check if this hitbox is active on static attack timeline or dynamically spawned
      let startFrame: number | null = null;
      let endFrame: number | null = null;
      let whiffStartFrame: number | null = null;
      let whiffEndFrame: number | null = null;
      let dynamicOnly = false;

      const targetWin =
        (hWin && hWin > 0 ? winByIdx.get(hWin) : undefined) ??
        (isSyntheticHitboxOnly ? windows[0] : undefined);
      const outsideNumHitboxes = bucket.numHitboxes !== null && bucket.numHitboxes > 0 && hi > bucket.numHitboxes;

      if (targetWin && !outsideNumHitboxes) {
        startFrame = targetWin.startFrame + creation;
        endFrame = startFrame + lifetime - 1;
        whiffStartFrame = targetWin.whiffStartFrame + creation;
        whiffEndFrame = whiffStartFrame + lifetime - 1;
      } else {
        dynamicOnly = true;
      }

      const xMin = round1(hx - hw / 2);
      const xMax = round1(hx + hw / 2);
      const yTop = round1(hy - hh / 2);
      const yBot = round1(hy + hh / 2);

      if (hw > 0 && hh > 0) {
        if (!dynamicOnly && hType !== 2) {
          maxXReach = maxXReach === null ? xMax : Math.max(maxXReach, xMax);
          minXReach = minXReach === null ? xMin : Math.min(minXReach, xMin);
          maxUpReach = maxUpReach === null ? round1(-yTop) : Math.max(maxUpReach, round1(-yTop));
        }
        if (damage > maxDamage) maxDamage = damage;
      }

      let projectile: ProjectileData | null = null;
      if (hType === 2) {
        hasProjectile = true;
        const projSprRef = extractSpriteRefName(getHb(HG_CONSTANTS.HG_PROJECTILE_SPRITE).value);
        const projCollRef = extractSpriteRefName(
          getHb(HG_CONSTANTS.HG_PROJECTILE_COLLISION_SPRITE).value,
        );
        const projMaskRef = extractSpriteRefName(getHb(HG_CONSTANTS.HG_PROJECTILE_MASK).value);
        const resolveProjSprite = (
          ref: { kind: 'sprite' | 'asset'; name: string } | null,
        ): SpriteAsset | null =>
          ref && ref.kind === 'sprite' ? (sprites[ref.name.toLowerCase()] ?? null) : null;
        const projSprite =
          resolveProjSprite(projSprRef) ??
          resolveProjSprite(projCollRef) ??
          resolveProjSprite(projMaskRef);
        let projOffset: [number, number] | null = null;
        if (projSprite) {
          projOffset = offsets[projSprite.key] ?? [projSprite.frameW / 2, projSprite.frameH / 2];
        }
        projectile = {
          spriteName: projSprite?.name ?? projSprRef?.name ?? projCollRef?.name ?? null,
          maskName: projMaskRef?.name ?? null,
          sprite: projSprite,
          spriteOffset: projOffset,
          animSpeed: getHbNum(HG_CONSTANTS.HG_PROJECTILE_ANIM_SPEED, 0.2),
          hspeed: getHbNum(HG_CONSTANTS.HG_PROJECTILE_HSPEED, 0),
          vspeed: getHbNum(HG_CONSTANTS.HG_PROJECTILE_VSPEED, 0),
          gravity: getHbNum(HG_CONSTANTS.HG_PROJECTILE_GRAVITY, 0),
          airFriction: getHbNum(HG_CONSTANTS.HG_PROJECTILE_AIR_FRICTION, 0),
          groundFriction: getHbNum(HG_CONSTANTS.HG_PROJECTILE_GROUND_FRICTION, 0),
          wallBehavior: Math.trunc(getHbNum(HG_CONSTANTS.HG_PROJECTILE_WALL_BEHAVIOR, 0)),
          groundBehavior: Math.trunc(getHbNum(HG_CONSTANTS.HG_PROJECTILE_GROUND_BEHAVIOR, 0)),
          enemyBehavior: Math.trunc(getHbNum(HG_CONSTANTS.HG_PROJECTILE_ENEMY_BEHAVIOR, 0)),
          unbashable: getHbNum(HG_CONSTANTS.HG_PROJECTILE_UNBASHABLE, 0) > 0,
          isTranscendent: getHbNum(HG_CONSTANTS.HG_PROJECTILE_IS_TRANSCENDENT, 0) > 0,
          doesNotReflect: getHbNum(HG_CONSTANTS.HG_PROJECTILE_DOES_NOT_REFLECT, 0) > 0,
        };
      }

      hitboxes.push({
        index: hi,
        name: hbName,
        parentHitbox: parentIdx,
        inheritedFrom,
        type: hType,
        window: hWin,
        creationFrame: creation,
        lifetime,
        startFrame,
        endFrame,
        whiffStartFrame,
        whiffEndFrame,
        dynamicOnly,
        x: hx,
        y: hy,
        w: hw,
        h: hh,
        xMin,
        xMax,
        yTop,
        yBot,
        shape,
        damage,
        angle,
        angleFlipper,
        bkb,
        kbs,
        baseHitpause,
        extraHitpause,
        hitpauseScaling,
        hitstunMultiplier,
        driftMultiplier,
        sdiMultiplier,
        priority,
        group,
        groundedness,
        effect,
        techable,
        forceFlinch,
        ignoresProjectiles,
        projectile,
      });
    }

    // Resolve sprites & offsets
    const agSpriteRef = extractSpriteRefName(av.get(AG_CONSTANTS.AG_SPRITE));
    let sprite: SpriteAsset | null = null;
    if (agSpriteRef && agSpriteRef.kind === 'sprite') {
      sprite = sprites[agSpriteRef.name.toLowerCase()] ?? null;
    }
    if (!sprite) {
      sprite = sprites[stem.toLowerCase()] ?? null;
    }
    let spriteOffset: [number, number] | null = null;
    let spriteOffsetIsFallback = false;
    if (sprite) {
      if (offsets[sprite.key]) {
        spriteOffset = offsets[sprite.key];
      } else {
        spriteOffset = [sprite.frameW / 2, sprite.frameH * 0.75];
        spriteOffsetIsFallback = true;
      }
    }

    const agAirSpriteRef = extractSpriteRefName(av.get(AG_CONSTANTS.AG_AIR_SPRITE));
    let airSprite: SpriteAsset | null = null;
    let airSpriteOffset: [number, number] | null = null;
    if (agAirSpriteRef && agAirSpriteRef.kind === 'sprite') {
      airSprite = sprites[agAirSpriteRef.name.toLowerCase()] ?? null;
      if (airSprite) {
        airSpriteOffset = offsets[airSprite.key] ?? [airSprite.frameW / 2, airSprite.frameH * 0.75];
      }
    }

    const agAirHurtRef = extractSpriteRefName(av.get(AG_CONSTANTS.AG_HURTBOX_AIR_SPRITE));
    let airHurtboxSprite: SpriteAsset | null = null;
    let airHurtboxOffset: [number, number] | null = null;
    if (agAirHurtRef && agAirHurtRef.kind === 'sprite') {
      airHurtboxSprite = sprites[agAirHurtRef.name.toLowerCase()] ?? null;
      if (airHurtboxSprite) {
        if (offsets[airHurtboxSprite.key]) {
          airHurtboxOffset = offsets[airHurtboxSprite.key];
        } else if (airSprite && airSpriteOffset) {
          const ratio = airHurtboxSprite.frameH / Math.max(1, airSprite.frameH);
          airHurtboxOffset = [airSpriteOffset[0] * ratio, airSpriteOffset[1] * ratio];
        } else {
          airHurtboxOffset = [airHurtboxSprite.frameW / 2, airHurtboxSprite.frameH];
        }
      }
    }

    // Resolve hurtbox sprite with empty_sprite, built-in asset_get & default hurtbox fallback
    const agHurtRef = extractSpriteRefName(av.get(AG_CONSTANTS.AG_HURTBOX_SPRITE));
    let hurtboxSprite: SpriteAsset | null = null;
    let builtinHurtbox: BuiltinHurtboxSpec | null = null;
    let hurtboxIsFallback = false;

    if (agHurtRef && agHurtRef.kind === 'asset' && agHurtRef.name.toLowerCase() === 'empty_sprite') {
      hurtboxSprite = null; // Explicitly intangible / no hurtbox
      builtinHurtbox = null;
    } else if (agHurtRef && agHurtRef.kind === 'sprite' && sprites[agHurtRef.name.toLowerCase()]) {
      hurtboxSprite = sprites[agHurtRef.name.toLowerCase()];
    } else if (agHurtRef && agHurtRef.kind === 'asset') {
      builtinHurtbox = resolveBuiltinHurtboxAsset(agHurtRef.name);
    } else if (sprites[`${stem.toLowerCase()}_hurt`]) {
      hurtboxSprite = sprites[`${stem.toLowerCase()}_hurt`];
    } else if (sprite && sprites[`${sprite.key}_hurt`]) {
      hurtboxSprite = sprites[`${sprite.key}_hurt`];
    } else if (defaultHurtboxSprite) {
      hurtboxSprite = defaultHurtboxSprite;
      hurtboxIsFallback = true;
    } else if (defaultBuiltinHurtbox) {
      builtinHurtbox = defaultBuiltinHurtbox;
      hurtboxIsFallback = true;
    }

    let hurtboxOffset: [number, number] | null = null;
    if (hurtboxSprite) {
      if (offsets[hurtboxSprite.key]) {
        hurtboxOffset = offsets[hurtboxSprite.key];
      } else if (!hurtboxIsFallback && sprite && spriteOffset) {
        const ratio = hurtboxSprite.frameH / Math.max(1, sprite.frameH);
        hurtboxOffset = [spriteOffset[0] * ratio, spriteOffset[1] * ratio];
      } else {
        hurtboxOffset = [hurtboxSprite.frameW / 2, hurtboxSprite.frameH];
      }
    }

    // Timing metrics (keep Frame Table numbers strictly on the main declared path!)
    const mainPathHitboxes = hitboxes.filter(
      (h) => h.window === null || !winByIdx.get(h.window)?.isBranch,
    );
    const { startup, activeSpans, activeFrameCount, lastActiveFrame } = computeActiveSpans(
      mainPathHitboxes,
      totalFrames,
    );
    const recovery = lastActiveFrame !== null && totalFrames > 0 ? Math.max(0, totalFrames - lastActiveFrame) : null;
    const lastActiveWhiff = (() => {
      let lw: number | null = null;
      for (const h of mainPathHitboxes) {
        if (h.dynamicOnly || h.whiffStartFrame === null || h.whiffEndFrame === null) continue;
        const cap =
          h.type === 2
            ? Math.min(h.whiffStartFrame, Math.max(0, totalFramesWhiff - 1))
            : Math.min(h.whiffEndFrame, Math.max(0, totalFramesWhiff - 1));
        if (lw === null || cap + 1 > lw) lw = cap + 1;
      }
      return lw;
    })();
    const recoveryWhiff =
      lastActiveWhiff !== null && totalFramesWhiff > 0
        ? Math.max(0, totalFramesWhiff - lastActiveWhiff)
        : null;

    // Landing lag
    const hasLandingLagVal = toNum(av.get(AG_CONSTANTS.AG_HAS_LANDING_LAG), 0);
    const rawLandingLag = av.get(AG_CONSTANTS.AG_LANDING_LAG);
    let landingLag: number | null = null;
    if (hasLandingLagVal > 0 || (rawLandingLag !== undefined && toNum(rawLandingLag, 0) > 0)) {
      const ll = rawLandingLag !== undefined ? Math.trunc(toNum(rawLandingLag, 0)) : 0;
      if (ll > 0) {
        landingLag = ll;
      } else if (hasLandingLagVal > 1) {
        // Common template pattern (e.g. Sandbert nspecial AG_HAS_LANDING_LAG = 4)
        landingLag = Math.trunc(hasLandingLagVal);
      }
    }
    const landingLagWhiff = landingLag !== null ? Math.ceil(landingLag * 1.5) : null;

    const chargeWinRaw = av.get(AG_CONSTANTS.AG_STRONG_CHARGE_WINDOW);
    const chargeWindow =
      chargeWinRaw !== undefined && toNum(chargeWinRaw, 0) > 0 ? Math.trunc(toNum(chargeWinRaw, 0)) : null;
    const chargeMaxRaw = av.get(AG_CONSTANTS.AG_CHARGE_MAX_LENGTH);
    const chargeMaxLength =
      chargeMaxRaw !== undefined && toNum(chargeMaxRaw, 0) > 0 ? Math.trunc(toNum(chargeMaxRaw, 0)) : null;
    const offLedge = toNum(av.get(AG_CONSTANTS.AG_OFF_LEDGE), 0) > 0;

    const customNameRaw = av.get(AG_CONSTANTS.AG_MUNO_ATTACK_NAME);
    const customName =
      typeof customNameRaw === 'string' && customNameRaw.trim() ? customNameRaw.trim() : null;

    const { category, displayName } = classifyMove(stem, bucket.atkConst, agCategory);
    const dynamicSnippets = extractDynamicSnippets(bucket.atkConst, dynamicScriptsMap);

    if (totalFrames === 0 && !sprite && hitboxes.length === 0) continue;

    // WIP fallback: if an attack script sets AG_SPRITE but hasn't defined any windows yet,
    // synthesize a preview window so the artist can still scrub & play the animation.
    let finalTotalFrames = totalFrames;
    let finalTotalFramesWhiff = totalFramesWhiff;
    let finalTotalFramesWithBranch = totalFramesWithBranch;
    let finalTotalFramesWhiffWithBranch = totalFramesWhiffWithBranch;
    if (windows.length === 0 && sprite) {
      const previewLen = Math.max(1, sprite.frames * 5);
      windows.push({
        index: 1,
        startFrame: 0,
        endFrame: previewLen - 1,
        length: previewLen,
        whiffStartFrame: 0,
        whiffEndFrame: previewLen - 1,
        whiffLength: previewLen,
        animFrames: sprite.frames,
        animStart: 0,
        hspeed: 0,
        vspeed: 0,
        hspeedType: 0,
        vspeedType: 0,
        hasWhifflag: false,
        whifflagValue: 0,
        windowType: 0,
        invincibility: 0,
        cancelType: 0,
        cancelFrame: 0,
        hasSfx: false,
        sfxFrame: 0,
        gotoWindow: null,
        hasCustomFriction: false,
        customAirFriction: null,
        customGroundFriction: null,
        customGravity: null,
      });
      finalTotalFrames = previewLen;
      finalTotalFramesWhiff = previewLen;
      finalTotalFramesWithBranch = previewLen;
      finalTotalFramesWhiffWithBranch = previewLen;
      moveWarnings.push('No attack windows defined yet — previewing raw sprite frames');
    }

    if (!sprite && finalTotalFrames > 0 && !isSyntheticHitboxOnly) {
      moveWarnings.push('Sprite asset not found in sprites/ (hitboxes & timing still active)');
    }

    moves.push({
      id: stem,
      nameKey: stem,
      displayName: customName ? `${displayName} · ${customName}` : displayName,
      customName,
      category,
      kind: 'attack',
      atkConst: bucket.atkConst,
      atkId: bucket.atkId,
      agCategory,
      totalFrames: finalTotalFrames,
      totalFramesWhiff: finalTotalFramesWhiff,
      branchWindowCount,
      totalFramesWithBranch: finalTotalFramesWithBranch,
      totalFramesWhiffWithBranch: finalTotalFramesWhiffWithBranch,
      startup,
      activeSpans,
      activeFrameCount,
      recovery,
      recoveryWhiff,
      landingLag,
      landingLagWhiff,
      chargeWindow,
      chargeMaxLength,
      offLedge,
      hasDynamicLogic: dynamicSnippets.length > 0,
      dynamicSnippets,
      rawSource: bucket.rawSource,
      maxXReach,
      minXReach,
      maxUpReach,
      maxDamage,
      hasProjectile,
      sprite,
      spriteOffset,
      spriteOffsetIsFallback,
      airSprite,
      airSpriteOffset,
      airHurtboxSprite,
      airHurtboxOffset,
      hurtboxSprite,
      hurtboxOffset,
      hurtboxIsFallback,
      builtinHurtbox,
      windows,
      hitboxes,
      sourceFile: bucket.sourceFile,
      warnings: moveWarnings,
    });
    }

    return {
      vm,
      smallSprites,
      drawScale,
      stats,
      offsets,
      defaultHurtboxSprite,
      defaultBuiltinHurtbox,
      crouchHurtboxSprite,
      crouchBuiltinHurtbox,
      attackMoves: moves,
      attackFilesParsed,
    };
  };

  // Run Pass 0 (default form)
  const basePass = executePass(undefined);
  const colorData = parseColorsAndShader(colorsText, initShaderText, basePass.vm.instanceVars);

  // Detect generic character-wide multi-form / Stand / mode conditional branches
  const formTriggers = detectFormTriggers(parsedAttacks, basePass.vm);

  const attackSig = (m: MoveData) =>
    `${m.atkConst}|${m.sprite?.key ?? ''}|${m.totalFrames}|${m.hitboxes.length}|${m.maxDamage}|${m.hurtboxSprite?.key ?? ''}`;
  const movesetFingerprint = (atks: MoveData[]) =>
    atks
      .map(attackSig)
      .sort()
      .join('\n');

  const baseSigByConst = new Map(basePass.attackMoves.map((m) => [m.atkConst, attackSig(m)]));
  const seenFingerprints = new Set<string>([movesetFingerprint(basePass.attackMoves)]);

  const rawForms: Array<{
    id: string;
    label: string;
    isDefault: boolean;
    triggerDesc: string;
    affectedAttacks: number;
    pass: typeof basePass;
  }> = [
    {
      id: 'default',
      label: 'Default',
      isDefault: true,
      triggerDesc: '',
      affectedAttacks: basePass.attackMoves.length,
      pass: basePass,
    },
  ];

  for (const trig of formTriggers) {
    const candPass = executePass(trig);
    let diffCount = 0;
    for (const m of candPass.attackMoves) {
      if (baseSigByConst.get(m.atkConst) !== attackSig(m)) diffCount++;
    }
    if (diffCount < 2) continue;
    const fp = movesetFingerprint(candPass.attackMoves);
    if (seenFingerprints.has(fp)) continue;
    seenFingerprints.add(fp);
    rawForms.push({
      id: trig.key,
      label: trig.label,
      isDefault: false,
      triggerDesc: trig.triggerDesc,
      affectedAttacks: diffCount,
      pass: candPass,
    });
  }

  // Extract alternate sprites from dynamic scripts (set_attack / attack_update / animation) + unreached attack branches
  const attackSourcesByConst = new Map<string, { sourceFile: string; rawSource: string }>();
  const formPrimarySpritesByConst = new Map<string, Set<string>>();
  for (const rf of rawForms) {
    for (const mv of rf.pass.attackMoves) {
      if (!attackSourcesByConst.has(mv.atkConst) && mv.rawSource) {
        attackSourcesByConst.set(mv.atkConst, { sourceFile: mv.sourceFile, rawSource: mv.rawSource });
      }
      if (mv.sprite) {
        let s = formPrimarySpritesByConst.get(mv.atkConst);
        if (!s) {
          s = new Set();
          formPrimarySpritesByConst.set(mv.atkConst, s);
        }
        s.add(mv.sprite.key);
      }
    }
  }
  const scriptAltSprites = extractScriptAltSprites(dynamicScriptsMap, attackSourcesByConst);

  // Attach altSprites (air sprite + script alt sprites) to every attack move across all forms
  for (const rf of rawForms) {
    const passOffsets = rf.pass.offsets;
    for (const mv of rf.pass.attackMoves) {
      const variants: MoveSpriteVariant[] = [];
      const seenKeys = new Set<string>();
      if (mv.sprite) seenKeys.add(mv.sprite.key);

      if (
        mv.airSprite &&
        (!seenKeys.has(mv.airSprite.key) ||
          (mv.airHurtboxSprite && mv.airHurtboxSprite.key !== mv.hurtboxSprite?.key))
      ) {
        seenKeys.add(mv.airSprite.key);
        variants.push({
          id: 'air',
          label: 'air',
          kind: 'air',
          sprite: mv.airSprite,
          spriteOffset: mv.airSpriteOffset,
          hurtboxSprite: mv.airHurtboxSprite ?? null,
          hurtboxOffset: mv.airHurtboxOffset ?? null,
        });
      }

      const discovered = scriptAltSprites.get(mv.atkConst) ?? [];
      for (const cand of discovered) {
        const sp = sprites[cand.spriteKey];
        if (!sp || seenKeys.has(sp.key)) continue;
        // Skip sprites that belong to another full CharacterForm when discovered from the same attack file
        if (
          rawForms.length > 1 &&
          cand.sourceFile === mv.sourceFile &&
          formPrimarySpritesByConst.get(mv.atkConst)?.has(sp.key)
        ) {
          continue;
        }
        seenKeys.add(sp.key);
        const spOff: [number, number] = passOffsets[sp.key] ?? [sp.frameW / 2, sp.frameH * 0.75];
        const pairedHurt = sprites[`${sp.key}_hurt`] ?? null;
        let pairedHurtOff: [number, number] | null = null;
        if (pairedHurt) {
          if (passOffsets[pairedHurt.key]) {
            pairedHurtOff = passOffsets[pairedHurt.key];
          } else {
            const ratio = pairedHurt.frameH / Math.max(1, sp.frameH);
            pairedHurtOff = [spOff[0] * ratio, spOff[1] * ratio];
          }
        }
        variants.push({
          id: `script_${sp.key}`,
          label: sp.name,
          kind: 'script',
          sprite: sp,
          spriteOffset: spOff,
          hurtboxSprite: pairedHurt,
          hurtboxOffset: pairedHurtOff,
          sourceFile: cand.sourceFile,
        });
      }

      if (variants.length > 0) {
        mv.altSprites = variants;
      }
    }
  }

  // Collect ALL sprites used across ALL forms, altSprites, and standard movement animations
  const usedSpriteKeys = new Set<string>();
  for (const rf of rawForms) {
    if (rf.pass.defaultHurtboxSprite) usedSpriteKeys.add(rf.pass.defaultHurtboxSprite.key);
    if (rf.pass.crouchHurtboxSprite) usedSpriteKeys.add(rf.pass.crouchHurtboxSprite.key);
    for (const mv of rf.pass.attackMoves) {
      if (mv.sprite) usedSpriteKeys.add(mv.sprite.key);
      if (mv.airSprite) usedSpriteKeys.add(mv.airSprite.key);
      if (mv.hurtboxSprite) usedSpriteKeys.add(mv.hurtboxSprite.key);
      if (mv.airHurtboxSprite) usedSpriteKeys.add(mv.airHurtboxSprite.key);
      for (const alt of mv.altSprites ?? []) {
        usedSpriteKeys.add(alt.sprite.key);
        if (alt.hurtboxSprite) usedSpriteKeys.add(alt.hurtboxSprite.key);
      }
      for (const hb of mv.hitboxes) {
        if (hb.projectile?.sprite) usedSpriteKeys.add(hb.projectile.sprite.key);
        if (hb.projectile?.maskName) usedSpriteKeys.add(hb.projectile.maskName.toLowerCase());
      }
    }
  }
  for (const mSp of MOVEMENT_SPRITES) {
    if (sprites[mSp.key]) usedSpriteKeys.add(mSp.key);
  }

  const buildUnboundSpriteMoves = (passOffsets: Record<string, [number, number]>): MoveData[] => {
    const out: MoveData[] = [];
    for (const sp of Object.values(sprites)) {
      if (usedSpriteKeys.has(sp.key)) continue;
      if (/(?:_hurt|_hurtbox|_mask)$|^hurtbox/i.test(sp.key)) continue;

      const hasExplicitOff = Boolean(passOffsets[sp.key]);
      const spOff: [number, number] = passOffsets[sp.key] ?? [sp.frameW / 2, sp.frameH * 0.75];
      const totalF = sp.frames * 5;
      const stdMeta = STANDARD_MOVES[sp.key];

      out.push({
        id: `spr_${sp.key}`,
        nameKey: sp.key,
        displayName: stdMeta ? stdMeta.labelEn : sp.name,
        customName: null,
        category: 'sprites',
        kind: 'movement',
        atkConst: sp.name,
        atkId: null,
        agCategory: 0,
        totalFrames: totalF,
        totalFramesWhiff: totalF,
        branchWindowCount: 0,
        totalFramesWithBranch: totalF,
        totalFramesWhiffWithBranch: totalF,
        startup: null,
        activeSpans: [],
        activeFrameCount: 0,
        recovery: null,
        recoveryWhiff: null,
        landingLag: null,
        landingLagWhiff: null,
        chargeWindow: null,
        chargeMaxLength: null,
        offLedge: false,
        hasDynamicLogic: false,
        dynamicSnippets: [],
        rawSource: '',
        maxXReach: null,
        minXReach: null,
        maxUpReach: null,
        maxDamage: 0,
        hasProjectile: false,
        sprite: sp,
        spriteOffset: spOff,
        spriteOffsetIsFallback: !hasExplicitOff,
        airSprite: null,
        airSpriteOffset: null,
        hurtboxSprite: null,
        hurtboxOffset: null,
        hurtboxIsFallback: false,
        windows: [
          {
            index: 1,
            startFrame: 0,
            endFrame: totalF - 1,
            length: totalF,
            whiffStartFrame: 0,
            whiffEndFrame: totalF - 1,
            whiffLength: totalF,
            animFrames: sp.frames,
            animStart: 0,
            hspeed: 0,
            vspeed: 0,
            hspeedType: 0,
            vspeedType: 0,
            hasWhifflag: false,
            whifflagValue: 0,
            windowType: 0,
            invincibility: 0,
            cancelType: 0,
            cancelFrame: 0,
            hasSfx: false,
            sfxFrame: 0,
            gotoWindow: null,
            hasCustomFriction: false,
            customAirFriction: null,
            customGroundFriction: null,
            customGravity: null,
          },
        ],
        hitboxes: [],
        sourceFile: sp.relPath,
        warnings: [],
      });
    }
    return out;
  };

  const buildMovementMoves = (pass: typeof basePass): MoveData[] => {
    const out: MoveData[] = [];
    const animSpeedVars: Record<string, number | null> = {
      idle: numOrNull(pass.vm, 'idle_anim_speed'),
      walk: numOrNull(pass.vm, 'walk_anim_speed'),
      dash: numOrNull(pass.vm, 'dash_anim_speed'),
      pratfall: numOrNull(pass.vm, 'pratfall_anim_speed'),
      crouch: numOrNull(pass.vm, 'crouch_anim_speed'),
    };
    for (const mSp of MOVEMENT_SPRITES) {
      const sp = sprites[mSp.key];
      if (!sp) continue;
      const hasExplicitOff = Boolean(pass.offsets[sp.key]);
      const spOff: [number, number] = pass.offsets[sp.key] ?? [sp.frameW / 2, sp.frameH * 0.75];
      const spd = animSpeedVars[mSp.key];
      const framesPerSpriteFrame = spd && spd > 0 ? Math.max(1, Math.round(1 / spd)) : 5;
      const totalF = sp.frames * framesPerSpriteFrame;

      const movHurtSpr =
        mSp.key === 'crouch'
          ? (pass.crouchHurtboxSprite ?? (pass.crouchBuiltinHurtbox ? null : pass.defaultHurtboxSprite))
          : pass.defaultHurtboxSprite;
      const movBuiltinHurt =
        mSp.key === 'crouch'
          ? (pass.crouchHurtboxSprite ? null : (pass.crouchBuiltinHurtbox ?? pass.defaultBuiltinHurtbox))
          : (pass.defaultHurtboxSprite ? null : pass.defaultBuiltinHurtbox);

      out.push({
        id: `move_${mSp.key}`,
        nameKey: mSp.key,
        displayName: mSp.labelEn,
        customName: null,
        category: 'movement',
        kind: 'movement',
        atkConst: mSp.key.toUpperCase(),
        atkId: null,
        agCategory: 0,
        totalFrames: totalF,
        totalFramesWhiff: totalF,
        branchWindowCount: 0,
        totalFramesWithBranch: totalF,
        totalFramesWhiffWithBranch: totalF,
        startup: null,
        activeSpans: [],
        activeFrameCount: 0,
        recovery: null,
        recoveryWhiff: null,
        landingLag: null,
        landingLagWhiff: null,
        chargeWindow: null,
        chargeMaxLength: null,
        offLedge: false,
        hasDynamicLogic: false,
        dynamicSnippets: [],
        rawSource: '',
        maxXReach: null,
        minXReach: null,
        maxUpReach: null,
        maxDamage: 0,
        hasProjectile: false,
        sprite: sp,
        spriteOffset: spOff,
        spriteOffsetIsFallback: !hasExplicitOff,
        airSprite: null,
        airSpriteOffset: null,
        hurtboxSprite: movHurtSpr,
        hurtboxOffset: movHurtSpr
          ? (pass.offsets[movHurtSpr.key] ?? [movHurtSpr.frameW / 2, movHurtSpr.frameH])
          : null,
        hurtboxIsFallback: Boolean(movHurtSpr || movBuiltinHurt),
        builtinHurtbox: movBuiltinHurt,
        windows: [
          {
            index: 1,
            startFrame: 0,
            endFrame: totalF - 1,
            length: totalF,
            whiffStartFrame: 0,
            whiffEndFrame: totalF - 1,
            whiffLength: totalF,
            animFrames: sp.frames,
            animStart: 0,
            hspeed: 0,
            vspeed: 0,
            hspeedType: 0,
            vspeedType: 0,
            hasWhifflag: false,
            whifflagValue: 0,
            windowType: 0,
            invincibility: 0,
            cancelType: 0,
            cancelFrame: 0,
            hasSfx: false,
            sfxFrame: 0,
            gotoWindow: null,
            hasCustomFriction: false,
            customAirFriction: null,
            customGroundFriction: null,
            customGravity: null,
          },
        ],
        hitboxes: [],
        sourceFile: sp.relPath,
        warnings: [],
      });
    }
    return out;
  };

  const sortMoves = (list: MoveData[]) => {
    list.sort((a, b) => {
      const catDiff = CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
      if (catDiff !== 0) return catDiff;
      const ordA = STANDARD_MOVES[a.nameKey]?.order ?? 99;
      const ordB = STANDARD_MOVES[b.nameKey]?.order ?? 99;
      if (ordA !== ordB) return ordA - ordB;
      return a.id.localeCompare(b.id);
    });
    return list;
  };

  const forms: CharacterForm[] = rawForms.map((rf) => {
    const combined = sortMoves([
      ...rf.pass.attackMoves,
      ...buildMovementMoves(rf.pass),
      ...buildUnboundSpriteMoves(rf.pass.offsets),
    ]);
    return {
      id: rf.id,
      label: rf.label,
      isDefault: rf.isDefault,
      triggerDesc: rf.triggerDesc,
      affectedAttacks: rf.affectedAttacks,
      stats: rf.pass.stats,
      moves: combined,
    };
  });

  const moves = forms[0].moves;
  const elapsedMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0);

  return {
    id: source.id,
    numericId,
    name: modName,
    author: modAuthor,
    version,
    description,
    infoLines,
    workshopUrl,
    modType,
    smallSprites: basePass.smallSprites,
    drawScale: basePass.drawScale,
    stats: basePass.stats,
    colorData,
    portraitUrl,
    iconUrl,
    previewUrl,
    sprites,
    offsets: basePass.offsets,
    moves,
    forms: forms.length > 1 ? forms : undefined,
    sourceKind: source.sourceKind,
    canReload: source.canReload,
    diagnostics,
    parseStats: {
      attackFilesTotal: attackFiles.length,
      attackFilesParsed: basePass.attackFilesParsed,
      attacksExtracted: moves.filter((m) => m.kind === 'attack').length,
      spritesIndexed: Object.keys(sprites).length,
      oversizedSprites,
      parseMs: elapsedMs,
    },
  };
}
