import type { MoveCategoryKey } from './types';

/** Official Rivals of Aether Workshop Attack Type (AT_*) constants */
export const AT_CONSTANTS: Record<string, number> = {
  AT_JAB: 1,
  AT_FTILT: 4,
  AT_DTILT: 5,
  AT_UTILT: 6,
  AT_FSTRONG: 7,
  AT_DSTRONG: 8,
  AT_USTRONG: 9,
  AT_DATTACK: 10,
  AT_FAIR: 11,
  AT_BAIR: 12,
  AT_DAIR: 13,
  AT_UAIR: 14,
  AT_NAIR: 15,
  AT_FSPECIAL: 16,
  AT_DSPECIAL: 17,
  AT_USPECIAL: 18,
  AT_NSPECIAL: 19,
  AT_FSTRONG_2: 20,
  AT_DSTRONG_2: 21,
  AT_USTRONG_2: 22,
  AT_USPECIAL_GROUND: 23,
  AT_USPECIAL_2: 24,
  AT_FSPECIAL_2: 25,
  AT_FTHROW: 26,
  AT_UTHROW: 27,
  AT_DTHROW: 28,
  AT_NTHROW: 29,
  AT_DSPECIAL_2: 30,
  AT_EXTRA_1: 31,
  AT_DSPECIAL_AIR: 32,
  AT_NSPECIAL_2: 33,
  AT_FSPECIAL_AIR: 34,
  AT_TAUNT: 35,
  AT_TAUNT_2: 36,
  AT_EXTRA_2: 37,
  AT_EXTRA_3: 38,
  AT_NSPECIAL_AIR: 41,
  AT_PHONE: 49,
};

export const AT_ID_TO_NAME: Record<number, string> = Object.fromEntries(
  Object.entries(AT_CONSTANTS).map(([k, v]) => [v, k]),
);

/** Official Attack Grid (AG_*) constants */
export const AG_CONSTANTS: Record<string, number> = {
  AG_CATEGORY: 0,
  AG_SPRITE: 1,
  AG_AIR_SPRITE: 2,
  AG_HURTBOX_SPRITE: 3,
  AG_HURTBOX_AIR_SPRITE: 4,
  AG_NUM_WINDOWS: 5,
  AG_HAS_LANDING_LAG: 6,
  AG_OFF_LEDGE: 7,
  AG_LANDING_LAG: 8,
  AG_STRONG_CHARGE_WINDOW: 9,
  AG_CHARGE_MAX_LENGTH: 10,
  AG_USES_CUSTOM_GRAVITY: 11,
  // Window Grid Indexes
  AG_WINDOW_TYPE: 0,
  AG_WINDOW_LENGTH: 1,
  AG_WINDOW_ANIM_FRAMES: 2,
  AG_WINDOW_ANIM_FRAME_START: 3,
  AG_WINDOW_HSPEED: 4,
  AG_WINDOW_VSPEED: 5,
  AG_WINDOW_HSPEED_TYPE: 6,
  AG_WINDOW_VSPEED_TYPE: 7,
  AG_WINDOW_HAS_CUSTOM_FRICTION: 8,
  AG_WINDOW_CUSTOM_AIR_FRICTION: 9,
  AG_WINDOW_CUSTOM_GROUND_FRICTION: 10,
  AG_WINDOW_CUSTOM_GRAVITY: 11,
  AG_WINDOW_HAS_WHIFFLAG: 12,
  AG_WINDOW_INVINCIBILITY: 13,
  AG_WINDOW_HITPAUSE_FRAME: 14,
  AG_WINDOW_CANCEL_TYPE: 15,
  AG_WINDOW_CANCEL_FRAME: 16,
  AG_WINDOW_HAS_SFX: 17,
  AG_WINDOW_SFX: 18,
  AG_WINDOW_SFX_FRAME: 19,
  AG_WINDOW_GOTO: 20,
  // MunoPhone custom attack indices (widely used in Workshop)
  AG_MUNO_ATTACK_NAME: 51,
  AG_MUNO_ATTACK_EXCLUDE: 52,
  AG_MUNO_ATTACK_MISC: 53,
  AG_MUNO_ATTACK_MISC_ADD: 54,
  AG_MUNO_ATTACK_USES_ROLES: 55,
  AG_MUNO_ATTACK_REFRESH: 56,
  AG_MUNO_ATTACK_CD_SPECIAL: 57,
  AG_MUNO_ATTACK_COOLDOWN: 58,
  AG_MUNO_WINDOW_EXCLUDE: 51,
  AG_MUNO_WINDOW_ROLE: 52,
  AG_MUNO_WINDOW_CD_SPECIAL: 53,
};

/** Official Hitbox Grid (HG_*) constants */
export const HG_CONSTANTS: Record<string, number> = {
  HG_PARENT_HITBOX: 0,
  HG_HITBOX_TYPE: 1,
  HG_WINDOW: 2,
  HG_WINDOW_CREATION_FRAME: 3,
  HG_LIFETIME: 4,
  HG_HITBOX_X: 5,
  HG_HITBOX_Y: 6,
  HG_WIDTH: 7,
  HG_HEIGHT: 8,
  HG_SHAPE: 9,
  HG_PRIORITY: 10,
  HG_DAMAGE: 11,
  HG_ANGLE: 12,
  HG_BASE_KNOCKBACK: 13,
  HG_KNOCKBACK_SCALING: 14,
  HG_EFFECT: 15,
  HG_BASE_HITPAUSE: 16,
  HG_HITPAUSE_SCALING: 17,
  HG_VISUAL_EFFECT: 18,
  HG_VISUAL_EFFECT_X_OFFSET: 19,
  HG_VISUAL_EFFECT_Y_OFFSET: 20,
  HG_HIT_SFX: 21,
  HG_ANGLE_FLIPPER: 22,
  HG_EXTRA_HITPAUSE: 23,
  HG_GROUNDEDNESS: 24,
  HG_EXTRA_CAMERA_SHAKE: 25,
  HG_IGNORES_PROJECTILES: 26,
  HG_HIT_LOCKOUT: 27,
  HG_EXTENDED_PARRY_STUN: 28,
  HG_HITBOX_GROUP: 29,
  HG_HITSTUN_MULTIPLIER: 30,
  HG_DRIFT_MULTIPLIER: 31,
  HG_SDI_MULTIPLIER: 32,
  HG_TECHABLE: 33,
  HG_FORCE_FLINCH: 34,
  HG_FINAL_BASE_HITPAUSE: 35,
  HG_THROWS_ROCK: 36,
  HG_PROJECTILE_SPRITE: 37,
  HG_PROJECTILE_MASK: 38,
  HG_PROJECTILE_ANIM_SPEED: 39,
  HG_PROJECTILE_UNBASHABLE: 40,
  HG_PROJECTILE_HSPEED: 41,
  HG_PROJECTILE_VSPEED: 42,
  HG_PROJECTILE_GRAVITY: 43,
  HG_PROJECTILE_GROUND_FRICTION: 44,
  HG_PROJECTILE_AIR_FRICTION: 45,
  HG_PROJECTILE_WALL_BEHAVIOR: 46,
  HG_PROJECTILE_GROUND_BEHAVIOR: 47,
  HG_PROJECTILE_ENEMY_BEHAVIOR: 48,
  HG_PROJECTILE_LIFETIME: 49,
  HG_PROJECTILE_IS_TRANSCENDENT: 50,
  HG_PROJECTILE_PLASMA_SAFE: 51,
  HG_PROJECTILE_PARRY_STUN: 52,
  HG_PROJECTILE_DOES_NOT_REFLECT: 53,
  HG_PROJECTILE_DESTROY_EFFECT: 54,
  HG_PROJECTILE_COLLISION_SPRITE: 55,
  HG_FINAL_BASE_KNOCKBACK: 56,
  HG_PROJECTILE_WALL_BOUNCE: 57,
  // MunoPhone custom hitbox indices
  HG_MUNO_HITBOX_NAME: 60,
  HG_MUNO_HITBOX_EXCLUDE: 61,
  HG_MUNO_HITBOX_ACTIVE: 62,
  HG_MUNO_HITBOX_MISC: 63,
  HG_MUNO_HITBOX_MISC_ADD: 64,
  HG_MUNO_OBJECT_LAUNCH_ANGLE: 65,
};

/** Reverse lookup for known attack-level AG keys */
export const AG_ATTACK_ID_TO_NAME: Record<number, string> = {
  0: 'AG_CATEGORY',
  1: 'AG_SPRITE',
  2: 'AG_AIR_SPRITE',
  3: 'AG_HURTBOX_SPRITE',
  4: 'AG_HURTBOX_AIR_SPRITE',
  5: 'AG_NUM_WINDOWS',
  6: 'AG_HAS_LANDING_LAG',
  7: 'AG_OFF_LEDGE',
  8: 'AG_LANDING_LAG',
  9: 'AG_STRONG_CHARGE_WINDOW',
  10: 'AG_CHARGE_MAX_LENGTH',
  11: 'AG_USES_CUSTOM_GRAVITY',
  51: 'AG_MUNO_ATTACK_NAME',
  52: 'AG_MUNO_ATTACK_EXCLUDE',
  53: 'AG_MUNO_ATTACK_MISC',
};

/** Reverse lookup for known window-level AG_WINDOW_* keys */
export const AG_WINDOW_ID_TO_NAME: Record<number, string> = {
  0: 'AG_WINDOW_TYPE',
  1: 'AG_WINDOW_LENGTH',
  2: 'AG_WINDOW_ANIM_FRAMES',
  3: 'AG_WINDOW_ANIM_FRAME_START',
  4: 'AG_WINDOW_HSPEED',
  5: 'AG_WINDOW_VSPEED',
  6: 'AG_WINDOW_HSPEED_TYPE',
  7: 'AG_WINDOW_VSPEED_TYPE',
  8: 'AG_WINDOW_HAS_CUSTOM_FRICTION',
  9: 'AG_WINDOW_CUSTOM_AIR_FRICTION',
  10: 'AG_WINDOW_CUSTOM_GROUND_FRICTION',
  11: 'AG_WINDOW_CUSTOM_GRAVITY',
  12: 'AG_WINDOW_HAS_WHIFFLAG',
  13: 'AG_WINDOW_INVINCIBILITY',
  14: 'AG_WINDOW_HITPAUSE_FRAME',
  15: 'AG_WINDOW_CANCEL_TYPE',
  16: 'AG_WINDOW_CANCEL_FRAME',
  17: 'AG_WINDOW_HAS_SFX',
  18: 'AG_WINDOW_SFX',
  19: 'AG_WINDOW_SFX_FRAME',
  20: 'AG_WINDOW_GOTO',
};

export const HG_ID_TO_NAME: Record<number, string> = Object.fromEntries(
  Object.entries(HG_CONSTANTS).map(([k, v]) => [v, k]),
);

/**
 * Properties NOT inherited through HG_PARENT_HITBOX according to official RoA Workshop documentation.
 * All other hitbox properties (damage, knockback, angle, width, height, hitpause, priority, shape, projectile stats, etc.)
 * are inherited from the parent hitbox when not explicitly overridden on the child.
 */
export const HG_NON_INHERITED_KEYS = new Set<number>([
  HG_CONSTANTS.HG_PARENT_HITBOX,
  HG_CONSTANTS.HG_HITBOX_TYPE,
  HG_CONSTANTS.HG_WINDOW,
  HG_CONSTANTS.HG_WINDOW_CREATION_FRAME,
  HG_CONSTANTS.HG_LIFETIME,
  HG_CONSTANTS.HG_HITBOX_X,
  HG_CONSTANTS.HG_HITBOX_Y,
  HG_CONSTANTS.HG_HITBOX_GROUP,
]);

/** Other GameMaker / RoA constants commonly referenced inside init/load/colors/attacks */
export const MISC_ROA_CONSTANTS: Record<string, number> = {
  // Booleans / GameMaker keywords
  true: 1,
  false: 0,
  pi: Math.PI,
  noone: -4,
  all: -3,
  self: -1,
  other: -2,
  undefined: 0,
  // Match settings (commonly checked in colors.gml)
  SET_SEASON: 0,
  SET_STOCKS: 1,
  SET_TIMER: 2,
  SET_TEAMS: 3,
  SET_TEAMATTACK: 4,
  SET_HITBOX_VIS: 5,
  SET_PRACTICE: 6,
  SET_RUNES: 7,
  SET_SCALING: 8,
  SET_TURBO: 9,
  // Player states (PS_*)
  PS_IDLE: 0,
  PS_IDLE_AIR: 1,
  PS_CROUCH: 2,
  PS_JUMPSQUAT: 3,
  PS_FIRST_JUMP: 4,
  PS_DOUBLE_JUMP: 5,
  PS_ATTACK_GROUND: 6,
  PS_ATTACK_AIR: 7,
  PS_WALK: 16,
  PS_WALK_TURN: 17,
  PS_DASH_START: 18,
  PS_DASH: 19,
  PS_DASH_STOP: 20,
  PS_DASH_TURN: 21,
  PS_WAVELAND: 22,
  PS_LAND: 23,
  PS_LANDING_LAG: 24,
  PS_PRATFALL: 25,
  PS_PRATLAND: 26,
  PS_HITSTUN: 27,
  PS_HITSTUN_LAND: 28,
  PS_TUMBLE: 29,
  PS_PARRY_START: 30,
  PS_PARRY: 31,
  PS_ROLL_FORWARD: 32,
  PS_ROLL_BACKWARD: 33,
  PS_AIR_DODGE: 34,
  PS_TECH_GROUND: 35,
  PS_TECH_FORWARD: 36,
  PS_TECH_BACKWARD: 37,
  PS_WALL_JUMP: 38,
  PS_WALL_TECH: 39,
  PS_WRAPPED: 40,
  PS_FROZEN: 41,
  PS_SPAWN: 42,
  PS_RESPAWN: 43,
  PS_DEAD: 44,
  // GameMaker built-in color constants (BGR hex)
  c_white: 0xffffff,
  c_black: 0x000000,
  c_red: 0x0000ff,
  c_green: 0x008000,
  c_lime: 0x00ff00,
  c_blue: 0xff0000,
  c_yellow: 0x00ffff,
  c_aqua: 0xffff00,
  c_fuchsia: 0xff00ff,
  c_purple: 0x800080,
  c_orange: 0x40a0ff,
  c_gray: 0x808080,
  c_grey: 0x808080,
  c_ltgray: 0xc0c0c0,
  c_ltgrey: 0xc0c0c0,
  c_dkgray: 0x404040,
  c_dkgrey: 0x404040,
  c_silver: 0xc0c0c0,
  c_navy: 0x800000,
  c_maroon: 0x000080,
  c_olive: 0x008080,
  c_teal: 0x808000,
  // Hitbox effect constants
  EF_BURN: 1,
  EF_BURN_CONSUME: 2,
  EF_BURN_STUN: 3,
  EF_WRAP: 4,
  EF_FREEZE: 5,
  EF_MARK: 6,
  EF_POISON: 11,
  EF_PLASMA: 12,
  // Hitbox shapes
  SHAPE_CIRCLE: 0,
  SHAPE_SQUARE: 1,
  SHAPE_ROUNDED_RECT: 2,
  // Common compatibility constants (e.g. MunoPhone / Abyss runes / Buddies)
  CH_ZETTERBURN: 2,
  CH_ORCANE: 3,
  CH_WRASTOR: 4,
  CH_KRAGG: 5,
  CH_FORSBURN: 6,
  CH_MAYPUL: 7,
  CH_ABSA: 8,
  CH_ETALUS: 9,
  CH_ORI: 10,
  CH_RANNO: 11,
  CH_CLAIREN: 12,
  CH_SYLVANOS: 13,
  CH_ELLIANA: 14,
  CH_SHOVEL_KNIGHT: 15,
  CH_MOLLO: 16,
  CH_HODAN: 17,
  CH_POMME: 18,
  CH_OLYMPIA: 19,
  // Common player input / slot constants
  PC_START: 0,
  fa_left: 0,
  fa_center: 1,
  fa_right: 2,
  fa_top: 0,
  fa_middle: 1,
  fa_bottom: 2,
  bm_normal: 0,
  bm_add: 1,
  bm_max: 2,
  bm_subtract: 3,
};

export const ALL_ROA_CONSTANTS: Record<string, number> = {
  ...MISC_ROA_CONSTANTS,
  ...AT_CONSTANTS,
  ...AG_CONSTANTS,
  ...HG_CONSTANTS,
};

export interface StandardMoveMeta {
  stem: string;
  atkConst: string;
  category: MoveCategoryKey;
  order: number;
  labelEn: string;
  labelZh: string;
}

export const STANDARD_MOVES: Record<string, StandardMoveMeta> = {
  jab: { stem: 'jab', atkConst: 'AT_JAB', category: 'normals', order: 1, labelEn: 'Jab', labelZh: 'Jab 普攻' },
  dattack: { stem: 'dattack', atkConst: 'AT_DATTACK', category: 'normals', order: 2, labelEn: 'Dash Attack', labelZh: 'DAttack 冲刺攻' },
  ftilt: { stem: 'ftilt', atkConst: 'AT_FTILT', category: 'normals', order: 3, labelEn: 'FTilt', labelZh: 'FTilt 走A' },
  utilt: { stem: 'utilt', atkConst: 'AT_UTILT', category: 'normals', order: 4, labelEn: 'UTilt', labelZh: 'UTilt 上A' },
  dtilt: { stem: 'dtilt', atkConst: 'AT_DTILT', category: 'normals', order: 5, labelEn: 'DTilt', labelZh: 'DTilt 下A' },

  fstrong: { stem: 'fstrong', atkConst: 'AT_FSTRONG', category: 'strongs', order: 10, labelEn: 'FStrong', labelZh: 'FStrong 横重击' },
  ustrong: { stem: 'ustrong', atkConst: 'AT_USTRONG', category: 'strongs', order: 11, labelEn: 'UStrong', labelZh: 'UStrong 上重击' },
  dstrong: { stem: 'dstrong', atkConst: 'AT_DSTRONG', category: 'strongs', order: 12, labelEn: 'DStrong', labelZh: 'DStrong 下重击' },
  fstrong_2: { stem: 'fstrong_2', atkConst: 'AT_FSTRONG_2', category: 'strongs', order: 13, labelEn: 'FStrong 2', labelZh: 'FStrong 2' },
  ustrong_2: { stem: 'ustrong_2', atkConst: 'AT_USTRONG_2', category: 'strongs', order: 14, labelEn: 'UStrong 2', labelZh: 'UStrong 2' },
  dstrong_2: { stem: 'dstrong_2', atkConst: 'AT_DSTRONG_2', category: 'strongs', order: 15, labelEn: 'DStrong 2', labelZh: 'DStrong 2' },

  nair: { stem: 'nair', atkConst: 'AT_NAIR', category: 'aerials', order: 20, labelEn: 'NAir', labelZh: 'NAir 空A' },
  fair: { stem: 'fair', atkConst: 'AT_FAIR', category: 'aerials', order: 21, labelEn: 'FAir', labelZh: 'FAir 空前' },
  bair: { stem: 'bair', atkConst: 'AT_BAIR', category: 'aerials', order: 22, labelEn: 'BAir', labelZh: 'BAir 空后' },
  uair: { stem: 'uair', atkConst: 'AT_UAIR', category: 'aerials', order: 23, labelEn: 'UAir', labelZh: 'UAir 空上' },
  dair: { stem: 'dair', atkConst: 'AT_DAIR', category: 'aerials', order: 24, labelEn: 'DAir', labelZh: 'DAir 空下' },

  nspecial: { stem: 'nspecial', atkConst: 'AT_NSPECIAL', category: 'specials', order: 30, labelEn: 'NSpecial', labelZh: 'NSpecial 特殊攻击' },
  fspecial: { stem: 'fspecial', atkConst: 'AT_FSPECIAL', category: 'specials', order: 31, labelEn: 'FSpecial', labelZh: 'FSpecial 横特' },
  uspecial: { stem: 'uspecial', atkConst: 'AT_USPECIAL', category: 'specials', order: 32, labelEn: 'USpecial', labelZh: 'USpecial 上特' },
  dspecial: { stem: 'dspecial', atkConst: 'AT_DSPECIAL', category: 'specials', order: 33, labelEn: 'DSpecial', labelZh: 'DSpecial 下特' },
  nspecial_air: { stem: 'nspecial_air', atkConst: 'AT_NSPECIAL_AIR', category: 'specials', order: 34, labelEn: 'NSpecial Air', labelZh: 'NSpecial Air' },
  fspecial_air: { stem: 'fspecial_air', atkConst: 'AT_FSPECIAL_AIR', category: 'specials', order: 35, labelEn: 'FSpecial Air', labelZh: 'FSpecial Air' },
  uspecial_ground: { stem: 'uspecial_ground', atkConst: 'AT_USPECIAL_GROUND', category: 'specials', order: 36, labelEn: 'USpecial Ground', labelZh: 'USpecial Ground' },
  dspecial_air: { stem: 'dspecial_air', atkConst: 'AT_DSPECIAL_AIR', category: 'specials', order: 37, labelEn: 'DSpecial Air', labelZh: 'DSpecial Air' },

  nspecial_2: { stem: 'nspecial_2', atkConst: 'AT_NSPECIAL_2', category: 'extra', order: 45, labelEn: 'NSpecial 2', labelZh: 'NSpecial 2' },
  fspecial_2: { stem: 'fspecial_2', atkConst: 'AT_FSPECIAL_2', category: 'extra', order: 46, labelEn: 'FSpecial 2', labelZh: 'FSpecial 2' },
  uspecial_2: { stem: 'uspecial_2', atkConst: 'AT_USPECIAL_2', category: 'extra', order: 47, labelEn: 'USpecial 2', labelZh: 'USpecial 2' },
  dspecial_2: { stem: 'dspecial_2', atkConst: 'AT_DSPECIAL_2', category: 'extra', order: 48, labelEn: 'DSpecial 2', labelZh: 'DSpecial 2' },

  fthrow: { stem: 'fthrow', atkConst: 'AT_FTHROW', category: 'extra', order: 50, labelEn: 'FThrow', labelZh: 'FThrow 前投' },
  uthrow: { stem: 'uthrow', atkConst: 'AT_UTHROW', category: 'extra', order: 51, labelEn: 'UThrow', labelZh: 'UThrow 上投' },
  dthrow: { stem: 'dthrow', atkConst: 'AT_DTHROW', category: 'extra', order: 52, labelEn: 'DThrow', labelZh: 'DThrow 下投' },
  nthrow: { stem: 'nthrow', atkConst: 'AT_NTHROW', category: 'extra', order: 53, labelEn: 'NThrow', labelZh: 'NThrow 中投' },
  extra_1: { stem: 'extra_1', atkConst: 'AT_EXTRA_1', category: 'extra', order: 54, labelEn: 'Extra 1', labelZh: 'Extra 1' },
  extra_2: { stem: 'extra_2', atkConst: 'AT_EXTRA_2', category: 'extra', order: 55, labelEn: 'Extra 2', labelZh: 'Extra 2' },
  extra_3: { stem: 'extra_3', atkConst: 'AT_EXTRA_3', category: 'extra', order: 56, labelEn: 'Extra 3', labelZh: 'Extra 3' },

  taunt: { stem: 'taunt', atkConst: 'AT_TAUNT', category: 'taunts', order: 60, labelEn: 'Taunt', labelZh: 'Taunt 嘲讽' },
  taunt_2: { stem: 'taunt_2', atkConst: 'AT_TAUNT_2', category: 'taunts', order: 61, labelEn: 'Taunt 2', labelZh: 'Taunt 2' },
};

export const MOVEMENT_SPRITES: Array<{ key: string; labelEn: string; labelZh: string }> = [
  { key: 'idle', labelEn: 'Idle', labelZh: 'Idle 待机' },
  { key: 'walk', labelEn: 'Walk', labelZh: 'Walk 步行' },
  { key: 'walkturn', labelEn: 'Walk Turn', labelZh: 'WalkTurn 转身' },
  { key: 'dashstart', labelEn: 'Dash Start', labelZh: 'DashStart 起跑' },
  { key: 'dash', labelEn: 'Dash', labelZh: 'Dash 冲刺' },
  { key: 'dashstop', labelEn: 'Dash Stop', labelZh: 'DashStop 急停' },
  { key: 'crouch', labelEn: 'Crouch', labelZh: 'Crouch 下蹲' },
  { key: 'jumpstart', labelEn: 'Jump Squat', labelZh: 'JumpStart 起跳蹲' },
  { key: 'jump', labelEn: 'Jump', labelZh: 'Jump 跳跃' },
  { key: 'doublejump', labelEn: 'Double Jump', labelZh: 'DoubleJump 二段跳' },
  { key: 'walljump', labelEn: 'Wall Jump', labelZh: 'WallJump 蹬墙跳' },
  { key: 'pratfall', labelEn: 'Pratfall', labelZh: 'Pratfall 自由落体' },
  { key: 'land', labelEn: 'Land', labelZh: 'Land 着陆' },
  { key: 'landinglag', labelEn: 'Landing Lag', labelZh: 'LandingLag 着陆硬直' },
  { key: 'waveland', labelEn: 'Waveland', labelZh: 'Waveland 滑步' },
  { key: 'parry', labelEn: 'Parry', labelZh: 'Parry 招架' },
  { key: 'roll_forward', labelEn: 'Roll Forward', labelZh: 'RollF 前翻滚' },
  { key: 'roll_backward', labelEn: 'Roll Backward', labelZh: 'RollB 后翻滚' },
  { key: 'airdodge', labelEn: 'Air Dodge', labelZh: 'AirDodge 空闪' },
  { key: 'tech', labelEn: 'Tech', labelZh: 'Tech 受身' },
  { key: 'hurt', labelEn: 'Hurt', labelZh: 'Hurt 受击' },
];

export const CATEGORY_ORDER: Record<MoveCategoryKey, number> = {
  normals: 1,
  strongs: 2,
  aerials: 3,
  specials: 4,
  extra: 5,
  taunts: 6,
  movement: 7,
  sprites: 8,
};

export const ANGLE_FLIPPER_LABELS: Record<number, { en: string; zh: string }> = {
  0: { en: 'Fixed', zh: '固定角度' },
  1: { en: 'Away from attacker', zh: '远离攻击者中心' },
  2: { en: 'Toward attacker', zh: '吸向攻击者中心' },
  3: { en: 'Horiz. away from attacker', zh: '水平远离攻击者' },
  4: { en: 'Horiz. toward attacker', zh: '水平吸向攻击者' },
  5: { en: 'Reverse horizontal', zh: '水平反向' },
  6: { en: 'Away from hitbox', zh: '远离判定框中心' },
  7: { en: 'Toward hitbox', zh: '吸向判定框中心' },
  8: { en: 'Away from attacker (360°)', zh: '远离攻击者(全向)' },
  9: { en: 'Horiz. away from hitbox', zh: '水平远离判定框' },
  10: { en: 'Direction of movement', zh: '按移动方向' },
};

export const WINDOW_TYPE_LABELS: Record<number, { en: string; zh: string }> = {
  0: { en: 'Normal', zh: '普通' },
  1: { en: 'Normal', zh: '普通' },
  7: { en: 'Pratfall end', zh: '进入自由落体' },
  8: { en: 'Advance on ground', zh: '着地提前切换' },
  9: { en: 'Loop window', zh: '循环窗口' },
  10: { en: 'Loop until landing', zh: '循环至落地' },
};

export const INVINCIBILITY_LABELS: Record<number, { en: string; zh: string }> = {
  0: { en: 'None', zh: '无' },
  1: { en: 'Full Invuln', zh: '完全无敌' },
  2: { en: 'Projectile Invuln', zh: '弹道无敌' },
  3: { en: 'Super Armor', zh: '霸体' },
  4: { en: 'Soft Armor', zh: '软霸体' },
};

export const CANCEL_TYPE_LABELS: Record<number, { en: string; zh: string }> = {
  0: { en: 'None', zh: '不可取消' },
  1: { en: 'Attack / Special', zh: '可普攻/特技取消' },
  2: { en: 'Jump / Attack', zh: '可跳跃/攻击取消' },
};

export type DummyPresetId = 'zetterburn' | 'ori' | 'orcane' | 'kragg' | 'etalus';
export type DummyPose = 'idle' | 'crouch';

export interface DummyPreset {
  id: DummyPresetId;
  labelZh: string;
  labelEn: string;
  shortZh: string;
  shortEn: string;
  idleW: number;
  idleH: number;
  crouchW: number;
  crouchH: number;
  accent: string;
}

/**
 * Official Rivals of Aether base-cast hurtbox dimensions (world pixels, verified via Rivals Academy).
 * Drawn purely with vector geometry (zero copyrighted game sprites) for scale & reach reference.
 */
export const DUMMY_PRESETS: DummyPreset[] = [
  {
    id: 'zetterburn',
    labelZh: '艾泽坦 Zetterburn（标准体型）',
    labelEn: 'Zetterburn (Standard)',
    shortZh: '艾泽坦 Zetterburn',
    shortEn: 'Zetterburn',
    idleW: 42,
    idleH: 59,
    crouchW: 42,
    crouchH: 36,
    accent: '#fb923c',
  },
  {
    id: 'ori',
    labelZh: '奥日 Ori（小体型）',
    labelEn: 'Ori (Small)',
    shortZh: '奥日 Ori',
    shortEn: 'Ori',
    idleW: 47,
    idleH: 49,
    crouchW: 57,
    crouchH: 27,
    accent: '#38bdf8',
  },
  {
    id: 'orcane',
    labelZh: '奥卡恩 Orcane（低矮宽体型）',
    labelEn: 'Orcane (Low / Wide)',
    shortZh: '奥卡恩 Orcane',
    shortEn: 'Orcane',
    idleW: 61,
    idleH: 44,
    crouchW: 67,
    crouchH: 27,
    accent: '#22d3ee',
  },
  {
    id: 'kragg',
    labelZh: '克拉格 Kragg（重型）',
    labelEn: 'Kragg (Heavy)',
    shortZh: '克拉格 Kragg',
    shortEn: 'Kragg',
    idleW: 60,
    idleH: 64,
    crouchW: 60,
    crouchH: 35,
    accent: '#a3e635',
  },
  {
    id: 'etalus',
    labelZh: '埃塔鲁斯 Etalus（超重型）',
    labelEn: 'Etalus (Super Heavy)',
    shortZh: '埃塔鲁斯 Etalus',
    shortEn: 'Etalus',
    idleW: 80,
    idleH: 64,
    crouchW: 80,
    crouchH: 34,
    accent: '#60a5fa',
  },
];

export const DUMMY_PRESET_MAP: Record<DummyPresetId, DummyPreset> = Object.fromEntries(
  DUMMY_PRESETS.map((p) => [p.id, p]),
) as Record<DummyPresetId, DummyPreset>;

export function getDummyDimensions(
  presetId: DummyPresetId,
  pose: DummyPose,
): { w: number; h: number; preset: DummyPreset } {
  const preset = DUMMY_PRESET_MAP[presetId] ?? DUMMY_PRESETS[0];
  return pose === 'crouch'
    ? { w: preset.crouchW, h: preset.crouchH, preset }
    : { w: preset.idleW, h: preset.idleH, preset };
}
