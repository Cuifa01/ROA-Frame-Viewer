// Auto-generated from local Rivals of Aether data.win by scripts/extract_base_vfx.py
import type { SpriteAsset } from '../../engine/types';

import spr_0 from './abyss_bomb_explode_spr.png';
import spr_1 from './abyss_floor_hit_spr.png';
import spr_2 from './abyss_portal_entry_spr.png';
import spr_3 from './afx_air_large.png';
import spr_4 from './afx_ice_large.png';
import spr_5 from './afx_leaf_large.png';
import spr_6 from './afx_poison_large.png';
import spr_7 from './afx_rock_large.png';
import spr_8 from './afx_shock_large.png';
import spr_9 from './afx_water_large.png';
import spr_10 from './afx_wood_large.png';
import spr_11 from './feather_hit_side_spr.png';
import spr_12 from './feather_hit_up_spr.png';
import spr_13 from './fire_hit_direct_spr.png';
import spr_14 from './fire_hit_omni_spr.png';
import spr_15 from './fx_horn_hit.png';
import spr_16 from './fx_shovel_hit_bg.png';
import spr_17 from './fx_shovel_hit_fg.png';
import spr_18 from './hfx_big_flame.png';
import spr_19 from './hfx_big_water.png';
import spr_20 from './hfx_big_water_light.png';
import spr_21 from './hfx_big_wing.png';
import spr_22 from './hfx_big_wing_up.png';
import spr_23 from './hfx_direction_bg.png';
import spr_24 from './hfx_direction_fg.png';
import spr_25 from './hfx_eta_pop_new.png';
import spr_26 from './hfx_firewhip_large.png';
import spr_27 from './hfx_flower_large.png';
import spr_28 from './hfx_flower_small.png';
import spr_29 from './hfx_flower_sweet.png';
import spr_30 from './hfx_goat_hit_direction.png';
import spr_31 from './hfx_goat_hit_large.png';
import spr_32 from './hfx_goat_hit_small.png';
import spr_33 from './hfx_ice_large.png';
import spr_34 from './hfx_large_bg.png';
import spr_35 from './hfx_large_fg.png';
import spr_36 from './hfx_leaf_large.png';
import spr_37 from './hfx_lightning_large.png';
import spr_38 from './hfx_may_hit_large.png';
import spr_39 from './hfx_may_hit_small.png';
import spr_40 from './hfx_may_seed_hit.png';
import spr_41 from './hfx_olym_big_crystal.png';
import spr_42 from './hfx_olym_crystal_end.png';
import spr_43 from './hfx_olym_crystal_start.png';
import spr_44 from './hfx_olym_hitspark.png';
import spr_45 from './hfx_olym_spark_new.png';
import spr_46 from './hfx_omni_bg.png';
import spr_47 from './hfx_omni_fg.png';
import spr_48 from './hfx_rock_large.png';
import spr_49 from './hfx_rock_small_bg.png';
import spr_50 from './hfx_spin_bg.png';
import spr_51 from './hfx_spin_fg.png';
import spr_52 from './hfx_sweet_fg.png';
import spr_53 from './hfx_water_large.png';
import spr_54 from './hfx_wind_large.png';
import spr_55 from './hfx_wind_small.png';
import spr_56 from './hfx_wood_large.png';
import spr_57 from './hfx_wood_small.png';
import spr_58 from './mech_bomb_hit_spr.png';
import spr_59 from './mech_explosion_hit_large.png';
import spr_60 from './mech_explosion_red_large.png';
import spr_61 from './mech_fspecial_charged_hit_spr.png';
import spr_62 from './mech_fspecial_hit_spr.png';
import spr_63 from './plasma_hit_blue1_spr.png';
import spr_64 from './plasma_hit_blue2_spr.png';
import spr_65 from './plasma_hit_red_big_cross_spr.png';
import spr_66 from './plasma_hit_red_big_x_spr.png';
import spr_67 from './plasma_hit_red_line_spr.png';
import spr_68 from './plasma_hit_red_x_spr.png';
import spr_69 from './plasma_hit_tip_spr.png';
import spr_70 from './poison_hit_dstrong_sweet.png';
import spr_71 from './poison_hit_large.png';
import spr_72 from './poison_hit_large_hollow.png';
import spr_73 from './poison_hit_small.png';
import spr_74 from './poison_hit_sweet.png';
import spr_75 from './smoke_hit1_spr.png';
import spr_76 from './smoke_hit2_spr.png';
import spr_77 from './spr_fx_mudhit.png';
import spr_78 from './spr_mouse_fx_large.png';
import spr_79 from './spr_mouse_fx_music.png';
import spr_80 from './spr_mouse_fx_yell1.png';
import spr_81 from './spr_mouse_fx_yell2.png';
import spr_82 from './steam_hit_spr.png';
import spr_83 from './stinky_big_hit_fx.png';
import spr_84 from './stinky_med_hit_fx.png';
import spr_85 from './vfx_ice_omni_small.png';
import spr_86 from './vfx_ice_shard_long.png';
import spr_87 from './vfx_ice_shard_med.png';
import spr_88 from './vfx_icy_big.png';
import spr_89 from './water_both_omni_spr.png';
import spr_90 from './water_both_side_spr.png';
import spr_91 from './water_dark_omni_spr.png';
import spr_92 from './water_dark_side_spr.png';
import spr_93 from './water_light_burst_down_spr.png';
import spr_94 from './water_light_omni_spr.png';
import spr_95 from './water_light_side_spr.png';

export interface BaseVfxLayerSpec {
  sprite: SpriteAsset;
  offset: [number, number];
}

const SPRITES: Record<string, BaseVfxLayerSpec> = {
  "abyss_bomb_explode_spr": { sprite: { name: "abyss_bomb_explode_spr", key: "abyss_bomb_explode_spr", fileName: "abyss_bomb_explode_spr.png", relPath: "base-vfx/abyss_bomb_explode_spr.png", width: 128, height: 128, frames: 1, frameW: 128, frameH: 128, cols: 1, rows: 1, oversized: false, url: spr_0 }, offset: [64, 128] },
  "abyss_floor_hit_spr": { sprite: { name: "abyss_floor_hit_spr", key: "abyss_floor_hit_spr", fileName: "abyss_floor_hit_spr.png", relPath: "base-vfx/abyss_floor_hit_spr.png", width: 570, height: 136, frames: 5, frameW: 114, frameH: 136, cols: 5, rows: 1, oversized: false, url: spr_1 }, offset: [56, 134] },
  "abyss_portal_entry_spr": { sprite: { name: "abyss_portal_entry_spr", key: "abyss_portal_entry_spr", fileName: "abyss_portal_entry_spr.png", relPath: "base-vfx/abyss_portal_entry_spr.png", width: 462, height: 66, frames: 7, frameW: 66, frameH: 66, cols: 7, rows: 1, oversized: false, url: spr_2 }, offset: [33, 33] },
  "afx_air_large": { sprite: { name: "afx_air_large", key: "afx_air_large", fileName: "afx_air_large.png", relPath: "base-vfx/afx_air_large.png", width: 1736, height: 276, frames: 7, frameW: 248, frameH: 276, cols: 7, rows: 1, oversized: false, url: spr_3 }, offset: [120, 134] },
  "afx_ice_large": { sprite: { name: "afx_ice_large", key: "afx_ice_large", fileName: "afx_ice_large.png", relPath: "base-vfx/afx_ice_large.png", width: 1904, height: 292, frames: 7, frameW: 272, frameH: 292, cols: 7, rows: 1, oversized: false, url: spr_4 }, offset: [136, 134] },
  "afx_leaf_large": { sprite: { name: "afx_leaf_large", key: "afx_leaf_large", fileName: "afx_leaf_large.png", relPath: "base-vfx/afx_leaf_large.png", width: 1904, height: 276, frames: 7, frameW: 272, frameH: 276, cols: 7, rows: 1, oversized: false, url: spr_5 }, offset: [114, 146] },
  "afx_poison_large": { sprite: { name: "afx_poison_large", key: "afx_poison_large", fileName: "afx_poison_large.png", relPath: "base-vfx/afx_poison_large.png", width: 2002, height: 292, frames: 7, frameW: 286, frameH: 292, cols: 7, rows: 1, oversized: false, url: spr_6 }, offset: [146, 146] },
  "afx_rock_large": { sprite: { name: "afx_rock_large", key: "afx_rock_large", fileName: "afx_rock_large.png", relPath: "base-vfx/afx_rock_large.png", width: 1904, height: 292, frames: 7, frameW: 272, frameH: 292, cols: 7, rows: 1, oversized: false, url: spr_7 }, offset: [136, 136] },
  "afx_shock_large": { sprite: { name: "afx_shock_large", key: "afx_shock_large", fileName: "afx_shock_large.png", relPath: "base-vfx/afx_shock_large.png", width: 1932, height: 276, frames: 7, frameW: 276, frameH: 276, cols: 7, rows: 1, oversized: false, url: spr_8 }, offset: [138, 138] },
  "afx_water_large": { sprite: { name: "afx_water_large", key: "afx_water_large", fileName: "afx_water_large.png", relPath: "base-vfx/afx_water_large.png", width: 2100, height: 300, frames: 7, frameW: 300, frameH: 300, cols: 7, rows: 1, oversized: false, url: spr_9 }, offset: [150, 150] },
  "afx_wood_large": { sprite: { name: "afx_wood_large", key: "afx_wood_large", fileName: "afx_wood_large.png", relPath: "base-vfx/afx_wood_large.png", width: 1904, height: 286, frames: 7, frameW: 272, frameH: 286, cols: 7, rows: 1, oversized: false, url: spr_10 }, offset: [132, 148] },
  "feather_hit_side_spr": { sprite: { name: "feather_hit_side_spr", key: "feather_hit_side_spr", fileName: "feather_hit_side_spr.png", relPath: "base-vfx/feather_hit_side_spr.png", width: 350, height: 84, frames: 5, frameW: 70, frameH: 84, cols: 5, rows: 1, oversized: false, url: spr_11 }, offset: [10, 42] },
  "feather_hit_up_spr": { sprite: { name: "feather_hit_up_spr", key: "feather_hit_up_spr", fileName: "feather_hit_up_spr.png", relPath: "base-vfx/feather_hit_up_spr.png", width: 420, height: 70, frames: 5, frameW: 84, frameH: 70, cols: 5, rows: 1, oversized: false, url: spr_12 }, offset: [40, 58] },
  "fire_hit_direct_spr": { sprite: { name: "fire_hit_direct_spr", key: "fire_hit_direct_spr", fileName: "fire_hit_direct_spr.png", relPath: "base-vfx/fire_hit_direct_spr.png", width: 738, height: 110, frames: 9, frameW: 82, frameH: 110, cols: 9, rows: 1, oversized: false, url: spr_13 }, offset: [18, 61] },
  "fire_hit_omni_spr": { sprite: { name: "fire_hit_omni_spr", key: "fire_hit_omni_spr", fileName: "fire_hit_omni_spr.png", relPath: "base-vfx/fire_hit_omni_spr.png", width: 846, height: 90, frames: 9, frameW: 94, frameH: 90, cols: 9, rows: 1, oversized: false, url: spr_14 }, offset: [48, 48] },
  "fx_horn_hit": { sprite: { name: "fx_horn_hit", key: "fx_horn_hit", fileName: "fx_horn_hit.png", relPath: "base-vfx/fx_horn_hit.png", width: 816, height: 170, frames: 6, frameW: 136, frameH: 170, cols: 6, rows: 1, oversized: false, url: spr_15 }, offset: [66, 86] },
  "fx_shovel_hit_bg": { sprite: { name: "fx_shovel_hit_bg", key: "fx_shovel_hit_bg", fileName: "fx_shovel_hit_bg.png", relPath: "base-vfx/fx_shovel_hit_bg.png", width: 1552, height: 194, frames: 8, frameW: 194, frameH: 194, cols: 8, rows: 1, oversized: false, url: spr_16 }, offset: [96, 96] },
  "fx_shovel_hit_fg": { sprite: { name: "fx_shovel_hit_fg", key: "fx_shovel_hit_fg", fileName: "fx_shovel_hit_fg.png", relPath: "base-vfx/fx_shovel_hit_fg.png", width: 960, height: 120, frames: 8, frameW: 120, frameH: 120, cols: 8, rows: 1, oversized: false, url: spr_17 }, offset: [60, 60] },
  "hfx_big_flame": { sprite: { name: "hfx_big_flame", key: "hfx_big_flame", fileName: "hfx_big_flame.png", relPath: "base-vfx/hfx_big_flame.png", width: 1008, height: 158, frames: 8, frameW: 126, frameH: 158, cols: 8, rows: 1, oversized: false, url: spr_18 }, offset: [50, 80] },
  "hfx_big_water": { sprite: { name: "hfx_big_water", key: "hfx_big_water", fileName: "hfx_big_water.png", relPath: "base-vfx/hfx_big_water.png", width: 1024, height: 138, frames: 8, frameW: 128, frameH: 138, cols: 8, rows: 1, oversized: false, url: spr_19 }, offset: [62, 70] },
  "hfx_big_water_light": { sprite: { name: "hfx_big_water_light", key: "hfx_big_water_light", fileName: "hfx_big_water_light.png", relPath: "base-vfx/hfx_big_water_light.png", width: 1024, height: 138, frames: 8, frameW: 128, frameH: 138, cols: 8, rows: 1, oversized: false, url: spr_20 }, offset: [62, 70] },
  "hfx_big_wing": { sprite: { name: "hfx_big_wing", key: "hfx_big_wing", fileName: "hfx_big_wing.png", relPath: "base-vfx/hfx_big_wing.png", width: 434, height: 94, frames: 7, frameW: 62, frameH: 94, cols: 7, rows: 1, oversized: false, url: spr_21 }, offset: [4, 46] },
  "hfx_big_wing_up": { sprite: { name: "hfx_big_wing_up", key: "hfx_big_wing_up", fileName: "hfx_big_wing_up.png", relPath: "base-vfx/hfx_big_wing_up.png", width: 658, height: 62, frames: 7, frameW: 94, frameH: 62, cols: 7, rows: 1, oversized: false, url: spr_22 }, offset: [44, 54] },
  "hfx_direction_bg": { sprite: { name: "hfx_direction_bg", key: "hfx_direction_bg", fileName: "hfx_direction_bg.png", relPath: "base-vfx/hfx_direction_bg.png", width: 624, height: 84, frames: 8, frameW: 78, frameH: 84, cols: 8, rows: 1, oversized: false, url: spr_23 }, offset: [-20, 58] },
  "hfx_direction_fg": { sprite: { name: "hfx_direction_fg", key: "hfx_direction_fg", fileName: "hfx_direction_fg.png", relPath: "base-vfx/hfx_direction_fg.png", width: 768, height: 80, frames: 8, frameW: 96, frameH: 80, cols: 8, rows: 1, oversized: false, url: spr_24 }, offset: [20, 50] },
  "hfx_eta_pop_new": { sprite: { name: "hfx_eta_pop_new", key: "hfx_eta_pop_new", fileName: "hfx_eta_pop_new.png", relPath: "base-vfx/hfx_eta_pop_new.png", width: 325, height: 31, frames: 5, frameW: 65, frameH: 31, cols: 5, rows: 1, oversized: false, url: spr_25 }, offset: [36, 30] },
  "hfx_firewhip_large": { sprite: { name: "hfx_firewhip_large", key: "hfx_firewhip_large", fileName: "hfx_firewhip_large.png", relPath: "base-vfx/hfx_firewhip_large.png", width: 1600, height: 194, frames: 8, frameW: 200, frameH: 194, cols: 8, rows: 1, oversized: false, url: spr_26 }, offset: [104, 100] },
  "hfx_flower_large": { sprite: { name: "hfx_flower_large", key: "hfx_flower_large", fileName: "hfx_flower_large.png", relPath: "base-vfx/hfx_flower_large.png", width: 1162, height: 168, frames: 7, frameW: 166, frameH: 168, cols: 7, rows: 1, oversized: false, url: spr_27 }, offset: [84, 86] },
  "hfx_flower_small": { sprite: { name: "hfx_flower_small", key: "hfx_flower_small", fileName: "hfx_flower_small.png", relPath: "base-vfx/hfx_flower_small.png", width: 672, height: 112, frames: 6, frameW: 112, frameH: 112, cols: 6, rows: 1, oversized: false, url: spr_28 }, offset: [58, 60] },
  "hfx_flower_sweet": { sprite: { name: "hfx_flower_sweet", key: "hfx_flower_sweet", fileName: "hfx_flower_sweet.png", relPath: "base-vfx/hfx_flower_sweet.png", width: 1328, height: 168, frames: 8, frameW: 166, frameH: 168, cols: 8, rows: 1, oversized: false, url: spr_29 }, offset: [84, 86] },
  "hfx_goat_hit_direction": { sprite: { name: "hfx_goat_hit_direction", key: "hfx_goat_hit_direction", fileName: "hfx_goat_hit_direction.png", relPath: "base-vfx/hfx_goat_hit_direction.png", width: 210, height: 36, frames: 6, frameW: 35, frameH: 36, cols: 6, rows: 1, oversized: false, url: spr_30 }, offset: [77, 109] },
  "hfx_goat_hit_large": { sprite: { name: "hfx_goat_hit_large", key: "hfx_goat_hit_large", fileName: "hfx_goat_hit_large.png", relPath: "base-vfx/hfx_goat_hit_large.png", width: 728, height: 106, frames: 7, frameW: 104, frameH: 106, cols: 7, rows: 1, oversized: false, url: spr_31 }, offset: [53, 52] },
  "hfx_goat_hit_small": { sprite: { name: "hfx_goat_hit_small", key: "hfx_goat_hit_small", fileName: "hfx_goat_hit_small.png", relPath: "base-vfx/hfx_goat_hit_small.png", width: 330, height: 68, frames: 5, frameW: 66, frameH: 68, cols: 5, rows: 1, oversized: false, url: spr_32 }, offset: [31, 36] },
  "hfx_ice_large": { sprite: { name: "hfx_ice_large", key: "hfx_ice_large", fileName: "hfx_ice_large.png", relPath: "base-vfx/hfx_ice_large.png", width: 1600, height: 206, frames: 8, frameW: 200, frameH: 206, cols: 8, rows: 1, oversized: false, url: spr_33 }, offset: [96, 104] },
  "hfx_large_bg": { sprite: { name: "hfx_large_bg", key: "hfx_large_bg", fileName: "hfx_large_bg.png", relPath: "base-vfx/hfx_large_bg.png", width: 1984, height: 240, frames: 8, frameW: 248, frameH: 240, cols: 8, rows: 1, oversized: false, url: spr_34 }, offset: [128, 120] },
  "hfx_large_fg": { sprite: { name: "hfx_large_fg", key: "hfx_large_fg", fileName: "hfx_large_fg.png", relPath: "base-vfx/hfx_large_fg.png", width: 1776, height: 226, frames: 8, frameW: 222, frameH: 226, cols: 8, rows: 1, oversized: false, url: spr_35 }, offset: [112, 102] },
  "hfx_leaf_large": { sprite: { name: "hfx_leaf_large", key: "hfx_leaf_large", fileName: "hfx_leaf_large.png", relPath: "base-vfx/hfx_leaf_large.png", width: 1600, height: 192, frames: 8, frameW: 200, frameH: 192, cols: 8, rows: 1, oversized: false, url: spr_36 }, offset: [104, 100] },
  "hfx_lightning_large": { sprite: { name: "hfx_lightning_large", key: "hfx_lightning_large", fileName: "hfx_lightning_large.png", relPath: "base-vfx/hfx_lightning_large.png", width: 1600, height: 200, frames: 8, frameW: 200, frameH: 200, cols: 8, rows: 1, oversized: false, url: spr_37 }, offset: [100, 100] },
  "hfx_may_hit_large": { sprite: { name: "hfx_may_hit_large", key: "hfx_may_hit_large", fileName: "hfx_may_hit_large.png", relPath: "base-vfx/hfx_may_hit_large.png", width: 444, height: 100, frames: 6, frameW: 74, frameH: 100, cols: 6, rows: 1, oversized: false, url: spr_38 }, offset: [15, 82] },
  "hfx_may_hit_small": { sprite: { name: "hfx_may_hit_small", key: "hfx_may_hit_small", fileName: "hfx_may_hit_small.png", relPath: "base-vfx/hfx_may_hit_small.png", width: 140, height: 32, frames: 5, frameW: 28, frameH: 32, cols: 5, rows: 1, oversized: false, url: spr_39 }, offset: [14, 17] },
  "hfx_may_seed_hit": { sprite: { name: "hfx_may_seed_hit", key: "hfx_may_seed_hit", fileName: "hfx_may_seed_hit.png", relPath: "base-vfx/hfx_may_seed_hit.png", width: 90, height: 18, frames: 5, frameW: 18, frameH: 18, cols: 5, rows: 1, oversized: false, url: spr_40 }, offset: [9, 8] },
  "hfx_olym_big_crystal": { sprite: { name: "hfx_olym_big_crystal", key: "hfx_olym_big_crystal", fileName: "hfx_olym_big_crystal.png", relPath: "base-vfx/hfx_olym_big_crystal.png", width: 2656, height: 332, frames: 8, frameW: 332, frameH: 332, cols: 8, rows: 1, oversized: false, url: spr_41 }, offset: [166, 166] },
  "hfx_olym_crystal_end": { sprite: { name: "hfx_olym_crystal_end", key: "hfx_olym_crystal_end", fileName: "hfx_olym_crystal_end.png", relPath: "base-vfx/hfx_olym_crystal_end.png", width: 1008, height: 172, frames: 6, frameW: 168, frameH: 172, cols: 6, rows: 1, oversized: false, url: spr_42 }, offset: [88, 86] },
  "hfx_olym_crystal_start": { sprite: { name: "hfx_olym_crystal_start", key: "hfx_olym_crystal_start", fileName: "hfx_olym_crystal_start.png", relPath: "base-vfx/hfx_olym_crystal_start.png", width: 816, height: 130, frames: 6, frameW: 136, frameH: 130, cols: 6, rows: 1, oversized: false, url: spr_43 }, offset: [70, 60] },
  "hfx_olym_hitspark": { sprite: { name: "hfx_olym_hitspark", key: "hfx_olym_hitspark", fileName: "hfx_olym_hitspark.png", relPath: "base-vfx/hfx_olym_hitspark.png", width: 546, height: 84, frames: 7, frameW: 78, frameH: 84, cols: 7, rows: 1, oversized: false, url: spr_44 }, offset: [36, 40] },
  "hfx_olym_spark_new": { sprite: { name: "hfx_olym_spark_new", key: "hfx_olym_spark_new", fileName: "hfx_olym_spark_new.png", relPath: "base-vfx/hfx_olym_spark_new.png", width: 540, height: 60, frames: 9, frameW: 60, frameH: 60, cols: 9, rows: 1, oversized: false, url: spr_45 }, offset: [30, 33] },
  "hfx_omni_bg": { sprite: { name: "hfx_omni_bg", key: "hfx_omni_bg", fileName: "hfx_omni_bg.png", relPath: "base-vfx/hfx_omni_bg.png", width: 992, height: 126, frames: 8, frameW: 124, frameH: 126, cols: 8, rows: 1, oversized: false, url: spr_46 }, offset: [64, 64] },
  "hfx_omni_fg": { sprite: { name: "hfx_omni_fg", key: "hfx_omni_fg", fileName: "hfx_omni_fg.png", relPath: "base-vfx/hfx_omni_fg.png", width: 752, height: 98, frames: 8, frameW: 94, frameH: 98, cols: 8, rows: 1, oversized: false, url: spr_47 }, offset: [44, 50] },
  "hfx_rock_large": { sprite: { name: "hfx_rock_large", key: "hfx_rock_large", fileName: "hfx_rock_large.png", relPath: "base-vfx/hfx_rock_large.png", width: 1600, height: 206, frames: 8, frameW: 200, frameH: 206, cols: 8, rows: 1, oversized: false, url: spr_48 }, offset: [96, 104] },
  "hfx_rock_small_bg": { sprite: { name: "hfx_rock_small_bg", key: "hfx_rock_small_bg", fileName: "hfx_rock_small_bg.png", relPath: "base-vfx/hfx_rock_small_bg.png", width: 992, height: 128, frames: 8, frameW: 124, frameH: 128, cols: 8, rows: 1, oversized: false, url: spr_49 }, offset: [64, 64] },
  "hfx_spin_bg": { sprite: { name: "hfx_spin_bg", key: "hfx_spin_bg", fileName: "hfx_spin_bg.png", relPath: "base-vfx/hfx_spin_bg.png", width: 992, height: 126, frames: 8, frameW: 124, frameH: 126, cols: 8, rows: 1, oversized: false, url: spr_50 }, offset: [64, 64] },
  "hfx_spin_fg": { sprite: { name: "hfx_spin_fg", key: "hfx_spin_fg", fileName: "hfx_spin_fg.png", relPath: "base-vfx/hfx_spin_fg.png", width: 752, height: 98, frames: 8, frameW: 94, frameH: 98, cols: 8, rows: 1, oversized: false, url: spr_51 }, offset: [44, 50] },
  "hfx_sweet_fg": { sprite: { name: "hfx_sweet_fg", key: "hfx_sweet_fg", fileName: "hfx_sweet_fg.png", relPath: "base-vfx/hfx_sweet_fg.png", width: 752, height: 98, frames: 8, frameW: 94, frameH: 98, cols: 8, rows: 1, oversized: false, url: spr_52 }, offset: [44, 50] },
  "hfx_water_large": { sprite: { name: "hfx_water_large", key: "hfx_water_large", fileName: "hfx_water_large.png", relPath: "base-vfx/hfx_water_large.png", width: 1648, height: 194, frames: 8, frameW: 206, frameH: 194, cols: 8, rows: 1, oversized: false, url: spr_53 }, offset: [98, 96] },
  "hfx_wind_large": { sprite: { name: "hfx_wind_large", key: "hfx_wind_large", fileName: "hfx_wind_large.png", relPath: "base-vfx/hfx_wind_large.png", width: 1648, height: 208, frames: 8, frameW: 206, frameH: 208, cols: 8, rows: 1, oversized: false, url: spr_54 }, offset: [106, 110] },
  "hfx_wind_small": { sprite: { name: "hfx_wind_small", key: "hfx_wind_small", fileName: "hfx_wind_small.png", relPath: "base-vfx/hfx_wind_small.png", width: 752, height: 98, frames: 8, frameW: 94, frameH: 98, cols: 8, rows: 1, oversized: false, url: spr_55 }, offset: [44, 50] },
  "hfx_wood_large": { sprite: { name: "hfx_wood_large", key: "hfx_wood_large", fileName: "hfx_wood_large.png", relPath: "base-vfx/hfx_wood_large.png", width: 1316, height: 190, frames: 7, frameW: 188, frameH: 190, cols: 7, rows: 1, oversized: false, url: spr_56 }, offset: [90, 92] },
  "hfx_wood_small": { sprite: { name: "hfx_wood_small", key: "hfx_wood_small", fileName: "hfx_wood_small.png", relPath: "base-vfx/hfx_wood_small.png", width: 456, height: 64, frames: 6, frameW: 76, frameH: 64, cols: 6, rows: 1, oversized: false, url: spr_57 }, offset: [34, 30] },
  "mech_bomb_hit_spr": { sprite: { name: "mech_bomb_hit_spr", key: "mech_bomb_hit_spr", fileName: "mech_bomb_hit_spr.png", relPath: "base-vfx/mech_bomb_hit_spr.png", width: 616, height: 84, frames: 7, frameW: 88, frameH: 84, cols: 7, rows: 1, oversized: false, url: spr_58 }, offset: [44, 44] },
  "mech_explosion_hit_large": { sprite: { name: "mech_explosion_hit_large", key: "mech_explosion_hit_large", fileName: "mech_explosion_hit_large.png", relPath: "base-vfx/mech_explosion_hit_large.png", width: 1372, height: 192, frames: 7, frameW: 196, frameH: 192, cols: 7, rows: 1, oversized: false, url: spr_59 }, offset: [100, 94] },
  "mech_explosion_red_large": { sprite: { name: "mech_explosion_red_large", key: "mech_explosion_red_large", fileName: "mech_explosion_red_large.png", relPath: "base-vfx/mech_explosion_red_large.png", width: 1372, height: 192, frames: 7, frameW: 196, frameH: 192, cols: 7, rows: 1, oversized: false, url: spr_60 }, offset: [100, 94] },
  "mech_fspecial_charged_hit_spr": { sprite: { name: "mech_fspecial_charged_hit_spr", key: "mech_fspecial_charged_hit_spr", fileName: "mech_fspecial_charged_hit_spr.png", relPath: "base-vfx/mech_fspecial_charged_hit_spr.png", width: 1248, height: 146, frames: 8, frameW: 156, frameH: 146, cols: 8, rows: 1, oversized: false, url: spr_61 }, offset: [82, 76] },
  "mech_fspecial_hit_spr": { sprite: { name: "mech_fspecial_hit_spr", key: "mech_fspecial_hit_spr", fileName: "mech_fspecial_hit_spr.png", relPath: "base-vfx/mech_fspecial_hit_spr.png", width: 616, height: 84, frames: 7, frameW: 88, frameH: 84, cols: 7, rows: 1, oversized: false, url: spr_62 }, offset: [44, 44] },
  "plasma_hit_blue1_spr": { sprite: { name: "plasma_hit_blue1_spr", key: "plasma_hit_blue1_spr", fileName: "plasma_hit_blue1_spr.png", relPath: "base-vfx/plasma_hit_blue1_spr.png", width: 882, height: 124, frames: 7, frameW: 126, frameH: 124, cols: 7, rows: 1, oversized: false, url: spr_63 }, offset: [63, 62] },
  "plasma_hit_blue2_spr": { sprite: { name: "plasma_hit_blue2_spr", key: "plasma_hit_blue2_spr", fileName: "plasma_hit_blue2_spr.png", relPath: "base-vfx/plasma_hit_blue2_spr.png", width: 994, height: 188, frames: 7, frameW: 142, frameH: 188, cols: 7, rows: 1, oversized: false, url: spr_64 }, offset: [68, 100] },
  "plasma_hit_red_big_cross_spr": { sprite: { name: "plasma_hit_red_big_cross_spr", key: "plasma_hit_red_big_cross_spr", fileName: "plasma_hit_red_big_cross_spr.png", relPath: "base-vfx/plasma_hit_red_big_cross_spr.png", width: 812, height: 94, frames: 7, frameW: 116, frameH: 94, cols: 7, rows: 1, oversized: false, url: spr_65 }, offset: [52, 40] },
  "plasma_hit_red_big_x_spr": { sprite: { name: "plasma_hit_red_big_x_spr", key: "plasma_hit_red_big_x_spr", fileName: "plasma_hit_red_big_x_spr.png", relPath: "base-vfx/plasma_hit_red_big_x_spr.png", width: 700, height: 98, frames: 7, frameW: 100, frameH: 98, cols: 7, rows: 1, oversized: false, url: spr_66 }, offset: [50, 49] },
  "plasma_hit_red_line_spr": { sprite: { name: "plasma_hit_red_line_spr", key: "plasma_hit_red_line_spr", fileName: "plasma_hit_red_line_spr.png", relPath: "base-vfx/plasma_hit_red_line_spr.png", width: 518, height: 68, frames: 7, frameW: 74, frameH: 68, cols: 7, rows: 1, oversized: false, url: spr_67 }, offset: [36, 34] },
  "plasma_hit_red_x_spr": { sprite: { name: "plasma_hit_red_x_spr", key: "plasma_hit_red_x_spr", fileName: "plasma_hit_red_x_spr.png", relPath: "base-vfx/plasma_hit_red_x_spr.png", width: 518, height: 68, frames: 7, frameW: 74, frameH: 68, cols: 7, rows: 1, oversized: false, url: spr_68 }, offset: [36, 34] },
  "plasma_hit_tip_spr": { sprite: { name: "plasma_hit_tip_spr", key: "plasma_hit_tip_spr", fileName: "plasma_hit_tip_spr.png", relPath: "base-vfx/plasma_hit_tip_spr.png", width: 2040, height: 216, frames: 10, frameW: 204, frameH: 216, cols: 10, rows: 1, oversized: false, url: spr_69 }, offset: [104, 108] },
  "poison_hit_dstrong_sweet": { sprite: { name: "poison_hit_dstrong_sweet", key: "poison_hit_dstrong_sweet", fileName: "poison_hit_dstrong_sweet.png", relPath: "base-vfx/poison_hit_dstrong_sweet.png", width: 1836, height: 204, frames: 9, frameW: 204, frameH: 204, cols: 9, rows: 1, oversized: false, url: spr_70 }, offset: [102, 128] },
  "poison_hit_large": { sprite: { name: "poison_hit_large", key: "poison_hit_large", fileName: "poison_hit_large.png", relPath: "base-vfx/poison_hit_large.png", width: 1160, height: 106, frames: 10, frameW: 116, frameH: 106, cols: 10, rows: 1, oversized: false, url: spr_71 }, offset: [52, 54] },
  "poison_hit_large_hollow": { sprite: { name: "poison_hit_large_hollow", key: "poison_hit_large_hollow", fileName: "poison_hit_large_hollow.png", relPath: "base-vfx/poison_hit_large_hollow.png", width: 1900, height: 170, frames: 10, frameW: 190, frameH: 170, cols: 10, rows: 1, oversized: false, url: spr_72 }, offset: [94, 86] },
  "poison_hit_small": { sprite: { name: "poison_hit_small", key: "poison_hit_small", fileName: "poison_hit_small.png", relPath: "base-vfx/poison_hit_small.png", width: 434, height: 80, frames: 7, frameW: 62, frameH: 80, cols: 7, rows: 1, oversized: false, url: spr_73 }, offset: [32, 40] },
  "poison_hit_sweet": { sprite: { name: "poison_hit_sweet", key: "poison_hit_sweet", fileName: "poison_hit_sweet.png", relPath: "base-vfx/poison_hit_sweet.png", width: 1900, height: 170, frames: 10, frameW: 190, frameH: 170, cols: 10, rows: 1, oversized: false, url: spr_74 }, offset: [94, 86] },
  "smoke_hit1_spr": { sprite: { name: "smoke_hit1_spr", key: "smoke_hit1_spr", fileName: "smoke_hit1_spr.png", relPath: "base-vfx/smoke_hit1_spr.png", width: 672, height: 118, frames: 6, frameW: 112, frameH: 118, cols: 6, rows: 1, oversized: false, url: spr_75 }, offset: [54, 68] },
  "smoke_hit2_spr": { sprite: { name: "smoke_hit2_spr", key: "smoke_hit2_spr", fileName: "smoke_hit2_spr.png", relPath: "base-vfx/smoke_hit2_spr.png", width: 320, height: 76, frames: 5, frameW: 64, frameH: 76, cols: 5, rows: 1, oversized: false, url: spr_76 }, offset: [16, 40] },
  "spr_fx_mudhit": { sprite: { name: "spr_fx_mudhit", key: "spr_fx_mudhit", fileName: "spr_fx_mudhit.png", relPath: "base-vfx/spr_fx_mudhit.png", width: 500, height: 60, frames: 5, frameW: 100, frameH: 60, cols: 5, rows: 1, oversized: false, url: spr_77 }, offset: [50, 30] },
  "spr_mouse_fx_large": { sprite: { name: "spr_mouse_fx_large", key: "spr_mouse_fx_large", fileName: "spr_mouse_fx_large.png", relPath: "base-vfx/spr_mouse_fx_large.png", width: 708, height: 101, frames: 6, frameW: 118, frameH: 101, cols: 6, rows: 1, oversized: false, url: spr_78 }, offset: [-66, -76] },
  "spr_mouse_fx_music": { sprite: { name: "spr_mouse_fx_music", key: "spr_mouse_fx_music", fileName: "spr_mouse_fx_music.png", relPath: "base-vfx/spr_mouse_fx_music.png", width: 672, height: 122, frames: 6, frameW: 112, frameH: 122, cols: 6, rows: 1, oversized: false, url: spr_79 }, offset: [48, 60] },
  "spr_mouse_fx_yell1": { sprite: { name: "spr_mouse_fx_yell1", key: "spr_mouse_fx_yell1", fileName: "spr_mouse_fx_yell1.png", relPath: "base-vfx/spr_mouse_fx_yell1.png", width: 2436, height: 342, frames: 7, frameW: 348, frameH: 342, cols: 7, rows: 1, oversized: false, url: spr_80 }, offset: [176, 180] },
  "spr_mouse_fx_yell2": { sprite: { name: "spr_mouse_fx_yell2", key: "spr_mouse_fx_yell2", fileName: "spr_mouse_fx_yell2.png", relPath: "base-vfx/spr_mouse_fx_yell2.png", width: 1526, height: 216, frames: 7, frameW: 218, frameH: 216, cols: 7, rows: 1, oversized: false, url: spr_81 }, offset: [110, 114] },
  "steam_hit_spr": { sprite: { name: "steam_hit_spr", key: "steam_hit_spr", fileName: "steam_hit_spr.png", relPath: "base-vfx/steam_hit_spr.png", width: 544, height: 74, frames: 8, frameW: 68, frameH: 74, cols: 8, rows: 1, oversized: false, url: spr_82 }, offset: [34, 37] },
  "stinky_big_hit_fx": { sprite: { name: "stinky_big_hit_fx", key: "stinky_big_hit_fx", fileName: "stinky_big_hit_fx.png", relPath: "base-vfx/stinky_big_hit_fx.png", width: 3744, height: 408, frames: 9, frameW: 416, frameH: 408, cols: 9, rows: 1, oversized: false, url: spr_83 }, offset: [204, 206] },
  "stinky_med_hit_fx": { sprite: { name: "stinky_med_hit_fx", key: "stinky_med_hit_fx", fileName: "stinky_med_hit_fx.png", relPath: "base-vfx/stinky_med_hit_fx.png", width: 696, height: 128, frames: 6, frameW: 116, frameH: 128, cols: 6, rows: 1, oversized: false, url: spr_84 }, offset: [58, 64] },
  "vfx_ice_omni_small": { sprite: { name: "vfx_ice_omni_small", key: "vfx_ice_omni_small", fileName: "vfx_ice_omni_small.png", relPath: "base-vfx/vfx_ice_omni_small.png", width: 310, height: 62, frames: 5, frameW: 62, frameH: 62, cols: 5, rows: 1, oversized: false, url: spr_85 }, offset: [32, 32] },
  "vfx_ice_shard_long": { sprite: { name: "vfx_ice_shard_long", key: "vfx_ice_shard_long", fileName: "vfx_ice_shard_long.png", relPath: "base-vfx/vfx_ice_shard_long.png", width: 840, height: 78, frames: 12, frameW: 70, frameH: 78, cols: 12, rows: 1, oversized: false, url: spr_86 }, offset: [18, 42] },
  "vfx_ice_shard_med": { sprite: { name: "vfx_ice_shard_med", key: "vfx_ice_shard_med", fileName: "vfx_ice_shard_med.png", relPath: "base-vfx/vfx_ice_shard_med.png", width: 522, height: 62, frames: 9, frameW: 58, frameH: 62, cols: 9, rows: 1, oversized: false, url: spr_87 }, offset: [6, 38] },
  "vfx_icy_big": { sprite: { name: "vfx_icy_big", key: "vfx_icy_big", fileName: "vfx_icy_big.png", relPath: "base-vfx/vfx_icy_big.png", width: 768, height: 132, frames: 8, frameW: 96, frameH: 132, cols: 8, rows: 1, oversized: false, url: spr_88 }, offset: [48, 66] },
  "water_both_omni_spr": { sprite: { name: "water_both_omni_spr", key: "water_both_omni_spr", fileName: "water_both_omni_spr.png", relPath: "base-vfx/water_both_omni_spr.png", width: 540, height: 84, frames: 6, frameW: 90, frameH: 84, cols: 6, rows: 1, oversized: false, url: spr_89 }, offset: [44, 40] },
  "water_both_side_spr": { sprite: { name: "water_both_side_spr", key: "water_both_side_spr", fileName: "water_both_side_spr.png", relPath: "base-vfx/water_both_side_spr.png", width: 444, height: 78, frames: 6, frameW: 74, frameH: 78, cols: 6, rows: 1, oversized: false, url: spr_90 }, offset: [4, 34] },
  "water_dark_omni_spr": { sprite: { name: "water_dark_omni_spr", key: "water_dark_omni_spr", fileName: "water_dark_omni_spr.png", relPath: "base-vfx/water_dark_omni_spr.png", width: 540, height: 84, frames: 6, frameW: 90, frameH: 84, cols: 6, rows: 1, oversized: false, url: spr_91 }, offset: [44, 40] },
  "water_dark_side_spr": { sprite: { name: "water_dark_side_spr", key: "water_dark_side_spr", fileName: "water_dark_side_spr.png", relPath: "base-vfx/water_dark_side_spr.png", width: 444, height: 78, frames: 6, frameW: 74, frameH: 78, cols: 6, rows: 1, oversized: false, url: spr_92 }, offset: [4, 34] },
  "water_light_burst_down_spr": { sprite: { name: "water_light_burst_down_spr", key: "water_light_burst_down_spr", fileName: "water_light_burst_down_spr.png", relPath: "base-vfx/water_light_burst_down_spr.png", width: 560, height: 72, frames: 7, frameW: 80, frameH: 72, cols: 7, rows: 1, oversized: false, url: spr_93 }, offset: [40, 2] },
  "water_light_omni_spr": { sprite: { name: "water_light_omni_spr", key: "water_light_omni_spr", fileName: "water_light_omni_spr.png", relPath: "base-vfx/water_light_omni_spr.png", width: 540, height: 84, frames: 6, frameW: 90, frameH: 84, cols: 6, rows: 1, oversized: false, url: spr_94 }, offset: [44, 40] },
  "water_light_side_spr": { sprite: { name: "water_light_side_spr", key: "water_light_side_spr", fileName: "water_light_side_spr.png", relPath: "base-vfx/water_light_side_spr.png", width: 444, height: 78, frames: 6, frameW: 74, frameH: 78, cols: 6, rows: 1, oversized: false, url: spr_95 }, offset: [4, 34] },
};

export const BASE_VFX_MAP: Record<number, BaseVfxLayerSpec[]> = {
  3: [SPRITES["fire_hit_omni_spr"]],
  4: [SPRITES["fire_hit_direct_spr"]],
  5: [SPRITES["water_dark_omni_spr"]],
  6: [SPRITES["water_light_omni_spr"]],
  7: [SPRITES["water_both_omni_spr"]],
  8: [SPRITES["water_dark_side_spr"]],
  9: [SPRITES["water_light_side_spr"]],
  10: [SPRITES["water_both_side_spr"]],
  11: [SPRITES["feather_hit_side_spr"]],
  12: [SPRITES["feather_hit_up_spr"]],
  13: [SPRITES["smoke_hit1_spr"]],
  14: [SPRITES["smoke_hit2_spr"]],
  15: [SPRITES["hfx_may_seed_hit"]],
  16: [SPRITES["hfx_may_seed_hit"]],
  17: [SPRITES["hfx_may_hit_large"]],
  18: [SPRITES["hfx_may_hit_small"]],
  19: [SPRITES["hfx_goat_hit_small"]],
  20: [SPRITES["hfx_goat_hit_small"]],
  21: [SPRITES["hfx_goat_hit_large"]],
  22: [SPRITES["hfx_goat_hit_direction"]],
  25: [SPRITES["vfx_ice_shard_long"]],
  26: [SPRITES["vfx_ice_shard_med"]],
  27: [SPRITES["vfx_ice_omni_small"]],
  28: [SPRITES["vfx_icy_big"]],
  29: [SPRITES["hfx_eta_pop_new"]],
  66: [SPRITES["abyss_portal_entry_spr"]],
  67: [SPRITES["abyss_bomb_explode_spr"]],
  68: [SPRITES["abyss_floor_hit_spr"]],
  101: [SPRITES["water_light_burst_down_spr"]],
  116: [SPRITES["poison_hit_small"]],
  117: [SPRITES["poison_hit_large"]],
  118: [SPRITES["poison_hit_sweet"]],
  119: [SPRITES["poison_hit_large_hollow"]],
  120: [SPRITES["poison_hit_dstrong_sweet"]],
  121: [SPRITES["plasma_hit_red_x_spr"]],
  123: [SPRITES["plasma_hit_red_x_spr"]],
  124: [SPRITES["plasma_hit_blue1_spr"]],
  125: [SPRITES["plasma_hit_red_x_spr"]],
  126: [SPRITES["plasma_hit_red_line_spr"]],
  127: [SPRITES["plasma_hit_tip_spr"]],
  128: [SPRITES["plasma_hit_blue2_spr"]],
  129: [SPRITES["plasma_hit_red_big_x_spr"]],
  130: [SPRITES["plasma_hit_red_big_cross_spr"]],
  131: [SPRITES["hfx_flower_large"]],
  132: [SPRITES["hfx_flower_small"]],
  133: [SPRITES["hfx_flower_sweet"]],
  134: [SPRITES["hfx_wood_large"]],
  135: [SPRITES["hfx_wood_small"]],
  141: [SPRITES["mech_fspecial_hit_spr"]],
  142: [SPRITES["mech_bomb_hit_spr"]],
  143: [SPRITES["mech_explosion_hit_large"]],
  144: [SPRITES["steam_hit_spr"]],
  145: [SPRITES["mech_explosion_red_large"]],
  146: [SPRITES["hfx_big_wing"]],
  147: [SPRITES["hfx_big_wing_up"]],
  148: [SPRITES["hfx_big_flame"]],
  149: [SPRITES["hfx_big_water"]],
  150: [SPRITES["hfx_big_water_light"]],
  155: [SPRITES["afx_rock_large"]],
  156: [SPRITES["afx_air_large"]],
  157: [SPRITES["afx_shock_large"]],
  158: [SPRITES["afx_ice_large"]],
  159: [SPRITES["afx_leaf_large"]],
  160: [SPRITES["afx_poison_large"]],
  161: [SPRITES["afx_water_large"]],
  162: [SPRITES["afx_wood_large"]],
  163: [SPRITES["mech_fspecial_charged_hit_spr"]],
  164: [SPRITES["mech_fspecial_charged_hit_spr"]],
  192: [SPRITES["hfx_rock_large"]],
  193: [SPRITES["hfx_rock_small_bg"]],
  194: [SPRITES["hfx_wind_small"]],
  195: [SPRITES["hfx_water_large"]],
  196: [SPRITES["hfx_wind_large"]],
  197: [SPRITES["hfx_lightning_large"]],
  198: [SPRITES["hfx_leaf_large"]],
  199: [SPRITES["hfx_ice_large"]],
  204: [SPRITES["hfx_firewhip_large"]],
  254: [SPRITES["fx_horn_hit"]],
  280: [SPRITES["stinky_med_hit_fx"]],
  282: [SPRITES["stinky_big_hit_fx"]],
  292: [SPRITES["spr_fx_mudhit"]],
  301: [SPRITES["hfx_omni_bg"], SPRITES["hfx_omni_fg"]],
  302: [SPRITES["hfx_spin_bg"], SPRITES["hfx_spin_fg"]],
  303: [SPRITES["hfx_direction_bg"], SPRITES["hfx_direction_fg"]],
  304: [SPRITES["hfx_large_bg"], SPRITES["hfx_large_fg"]],
  305: [SPRITES["hfx_sweet_fg"]],
  306: [SPRITES["fx_shovel_hit_bg"], SPRITES["fx_shovel_hit_fg"]],
  310: [SPRITES["hfx_olym_spark_new"]],
  311: [SPRITES["hfx_olym_hitspark"]],
  313: [SPRITES["hfx_olym_crystal_start"]],
  314: [SPRITES["hfx_olym_crystal_end"]],
  316: [SPRITES["hfx_olym_big_crystal"]],
  319: [SPRITES["spr_mouse_fx_yell1"]],
  320: [SPRITES["spr_mouse_fx_yell2"]],
  321: [SPRITES["spr_mouse_fx_music"]],
  322: [SPRITES["spr_mouse_fx_large"]],
};

export function getBaseVfxLayers(id: number): BaseVfxLayerSpec[] | null {
  const resolved = id === 0 ? 301 : id;
  return BASE_VFX_MAP[resolved] ?? null;
}
