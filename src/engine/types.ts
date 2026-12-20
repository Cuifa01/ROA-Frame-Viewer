export type MoveCategoryKey =
  | 'normals'
  | 'strongs'
  | 'aerials'
  | 'specials'
  | 'extra'
  | 'taunts'
  | 'movement'
  | 'sprites';

export type MoveMechanicTag = 'counter' | 'grab' | 'stance' | 'super';

export interface SpriteAsset {
  name: string;
  key: string; // lowercased canonical sprite name
  fileName: string;
  relPath: string;
  width: number;
  height: number;
  frames: number;
  frameW: number;
  frameH: number;
  cols: number;
  rows: number;
  oversized: boolean;
  /** Lazy image source loader (returns URL or offscreen canvas/bitmap). */
  getBytes?: () => Promise<Uint8Array>;
  getUrl?: () => Promise<string | null>;
  url?: string;
}

export interface AttackWindow {
  index: number;
  startFrame: number; // 0-indexed frame on hit
  endFrame: number; // inclusive
  length: number;
  whiffStartFrame: number;
  whiffEndFrame: number;
  whiffLength: number;
  animFrames: number;
  animStart: number;
  hspeed: number;
  vspeed: number;
  hspeedType: number;
  vspeedType: number;
  hasWhifflag: boolean;
  whifflagValue: number;
  windowType: number;
  invincibility: number;
  cancelType: number;
  cancelFrame: number;
  hasSfx: boolean;
  sfxFrame: number;
  gotoWindow: number | null;
  hasCustomFriction: boolean;
  customAirFriction: number | null;
  customGroundFriction: number | null;
  customGravity: number | null;
  /** Custom user-defined AG_WINDOW_* grid indices (e.g. AG_WINDOW_LOOP_TIMES) set in attack scripts. */
  customValues?: Record<number, number>;
  /** True when defined past AG_NUM_WINDOWS (e.g., grapple/grab/counter follow-up branch windows). */
  isBranch?: boolean;
}

export interface ProjectileData {
  spriteName: string | null;
  maskName: string | null;
  sprite: SpriteAsset | null;
  spriteOffset: [number, number] | null;
  animSpeed: number;
  hspeed: number;
  vspeed: number;
  gravity: number;
  airFriction: number;
  groundFriction: number;
  wallBehavior: number;
  groundBehavior: number;
  enemyBehavior: number;
  unbashable: boolean;
  isTranscendent: boolean;
  doesNotReflect: boolean;
}

export interface HitboxData {
  /** Origin in a simulated secondary player's own attack grid. */
  sourcePlayer?: number;
  /** Origin attack name when spawned via create_hitbox from another attack grid. */
  sourceAttack?: string;
  sourceIndex?: number;
  index: number;
  name: string;
  parentHitbox: number | null;
  inheritedFrom: number | null;
  type: number; // 1 = melee, 2 = projectile
  window: number | null;
  creationFrame: number;
  lifetime: number;
  startFrame: number | null; // 0-indexed frame (hit timeline)
  endFrame: number | null; // inclusive
  whiffStartFrame: number | null;
  whiffEndFrame: number | null;
  dynamicOnly: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  xMin: number;
  xMax: number;
  yTop: number;
  yBot: number;
  shape: number; // 0 ellipse, 1 rect, 2 rounded rect
  damage: number;
  angle: number;
  angleFlipper: number;
  bkb: number;
  kbs: number;
  baseHitpause: number;
  extraHitpause: number;
  hitpauseScaling: number;
  hitstunMultiplier: number;
  driftMultiplier: number;
  sdiMultiplier: number;
  priority: number;
  group: number;
  groundedness: number;
  effect: number;
  techable: number;
  forceFlinch: number;
  ignoresProjectiles: boolean;
  visualEffect?: number;
  visualEffectSprite?: string;
  visualEffectLength?: number;
  visualEffectXOffset?: number;
  visualEffectYOffset?: number;
  /** Raw numeric grid values (including character-defined custom HG_* indexes). */
  rawValues?: Record<number, number>;
  projectile: ProjectileData | null;
}

export interface ActiveSpan {
  start: number; // 1-indexed frame
  end: number; // 1-indexed inclusive
}

export interface DynamicScriptSnippet {
  file: string;
  startLine: number;
  endLine: number;
  code: string;
}

export interface BuiltinHurtboxSpec {
  w: number;
  h: number;
  assetName: string;
}

export interface MoveSpriteVariant {
  id: string;
  label: string;
  kind: 'air' | 'script';
  sprite: SpriteAsset;
  spriteOffset: [number, number] | null;
  hurtboxSprite?: SpriteAsset | null;
  hurtboxOffset?: [number, number] | null;
  sourceFile?: string;
}

export interface CharacterForm {
  trigger?: import('./formDetector').FormTriggerSpec;
  id: string;
  label: string;
  isDefault: boolean;
  triggerDesc: string;
  affectedAttacks: number;
  stats: CharacterStats;
  moves: MoveData[];
}

export interface MoveData {
  scene?: import('./simulation').Scene;
  id: string;
  nameKey: string; // canonical key e.g. 'ftilt' or raw stem
  displayName: string;
  customName: string | null;
  category: MoveCategoryKey;
  kind: 'attack' | 'movement';
  atkConst: string;
  atkId: number | null;
  agCategory: number; // 0 ground, 1 aerial, 2 both/special
  totalFrames: number;
  totalFramesWhiff: number;
  branchWindowCount: number;
  totalFramesWithBranch: number;
  totalFramesWhiffWithBranch: number;
  startup: number | null; // 1-indexed first active frame
  activeSpans: ActiveSpan[];
  activeFrameCount: number;
  recovery: number | null; // frames after last active frame (hit)
  recoveryWhiff: number | null; // frames after last active frame (whiff)
  landingLag: number | null;
  landingLagWhiff: number | null;
  chargeWindow: number | null;
  chargeMaxLength: number | null;
  offLedge: boolean;
  usesCustomGravity?: boolean;
  movementStats?: Pick<CharacterStats, 'gravitySpeed' | 'maxFall' | 'groundFriction' | 'airFriction'>;
  hasDynamicLogic: boolean;
  dynamicSnippets: DynamicScriptSnippet[];
  rawSource: string;
  maxXReach: number | null;
  minXReach: number | null;
  maxUpReach: number | null;
  maxDamage: number;
  hasProjectile: boolean;
  tags?: MoveMechanicTag[];
  /** If this move is a variant or follow-up of a parent move (e.g. DSpecial Air, DSpecial 2, counter AT_EXTRA_2). */
  parentMoveId?: string | null;
  /** How this derived move is triggered from its parent. */
  derivedReason?: 'air' | 'ground' | 'followup' | 'hit' | 'counter' | 'stance' | 'variant' | null;
  sprite: SpriteAsset | null;
  spriteOffset: [number, number] | null;
  spriteOffsetIsFallback: boolean;
  airSprite: SpriteAsset | null;
  airSpriteOffset: [number, number] | null;
  airHurtboxSprite?: SpriteAsset | null;
  airHurtboxOffset?: [number, number] | null;
  altSprites?: MoveSpriteVariant[];
  hurtboxSprite: SpriteAsset | null;
  hurtboxOffset: [number, number] | null;
  hurtboxIsFallback: boolean;
  builtinHurtbox?: BuiltinHurtboxSpec | null;
  windows: AttackWindow[];
  hitboxes: HitboxData[];
  sourceFile: string;
  warnings: string[];
}

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface ColorSlotRange {
  slot: number;
  h: number; // 0..360 tolerance
  s: number; // 0..100 tolerance
  v: number; // 0..100 tolerance
}

export interface PaletteProfile {
  index: number;
  name: string;
  slots: Record<number, RGB>;
  /** Effective rendered color after applying init_shader.gml overrides (if any). */
  effectiveSlots: Record<number, RGB>;
  /** Per-slot shading multiplier from set_character_color_shading (default 1). */
  shading: Record<number, number>;
}

export interface ColorData {
  numPalettes: number;
  baseSlots: Record<number, RGB>; // Palette 0 reference colors in sprites
  ranges: Record<number, ColorSlotRange>;
  palettes: PaletteProfile[];
  hasInitShaderOverrides: boolean;
}

export interface CharacterStats {
  charHeight: number | null;
  knockbackAdj: number | null;
  walkSpeed: number | null;
  walkAccel: number | null;
  initialDashSpeed: number | null;
  initialDashTime: number | null;
  dashSpeed: number | null;
  groundFriction: number | null;
  airAccel: number | null;
  airMaxSpeed: number | null;
  airFriction: number | null;
  gravitySpeed: number | null;
  hitstunGrav: number | null;
  maxFall: number | null;
  fastFall: number | null;
  jumpSpeed: number | null;
  shortHopSpeed: number | null;
  djumpSpeed: number | null;
  maxDjumps: number | null;
  walljumpHsp: number | null;
  walljumpVsp: number | null;
  jumpStartTime: number | null;
  waveLandTime: number | null;
  waveLandAdj: number | null;
  airDodgeSpeed: number | null;
  rollForwardMax: number | null;
  rollBackwardMax: number | null;
}

export interface ParseDiagnostic {
  level: 'info' | 'warn' | 'error';
  file: string;
  message: string;
}

export interface RoAMod {
  scripts?: Record<string, string>;
  id: string;
  numericId: string | null;
  name: string;
  author: string;
  version: string;
  description: string;
  infoLines: string[];
  workshopUrl: string;
  modType: number; // 0 = character, 1 = buddy, 2 = stage, 3 = skin
  smallSprites: boolean;
  drawScale: number; // 2 if smallSprites else 1
  stats: CharacterStats;
  colorData: ColorData | null;
  portraitUrl: string | null;
  iconUrl: string | null;
  previewUrl: string | null;
  sprites: Record<string, SpriteAsset>;
  offsets: Record<string, [number, number]>;
  moves: MoveData[];
  /** Alternate character forms/variants detected from conditional attack scripts (e.g., Stand/clone/mode). */
  forms?: CharacterForm[];
  sourceKind: 'demo' | 'folder' | 'zip';
  canReload: boolean;
  diagnostics: ParseDiagnostic[];
  parseStats: {
    attackFilesTotal: number;
    attackFilesParsed: number;
    attacksExtracted: number;
    spritesIndexed: number;
    oversizedSprites: number;
    parseMs: number;
  };
}
