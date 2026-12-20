import io
import json
import os
import struct
import sys
from pathlib import Path
from PIL import Image

DATA_WIN_CANDIDATES = [
    r"D:\SteamLibrary\steamapps\common\Rivals of Aether\data.win",
    r"C:\Program Files (x86)\Steam\steamapps\common\Rivals of Aether\data.win",
    r"E:\SteamLibrary\steamapps\common\Rivals of Aether\data.win",
]

# Official Rivals of Aether HG_VISUAL_EFFECT ID -> [sprite_name(s)] in data.win
# Order in list: [bg_sprite, fg_sprite] or [single_sprite]
VFX_MAP = {
    # Generic (most common across all mods)
    301: ["hfx_omni_bg", "hfx_omni_fg"],
    302: ["hfx_spin_bg", "hfx_spin_fg"],
    303: ["hfx_direction_bg", "hfx_direction_fg"],
    304: ["hfx_large_bg", "hfx_large_fg"],
    305: ["hfx_sweet_fg"],
    # Fire (Zetterburn)
    3: ["fire_hit_omni_spr"],
    4: ["fire_hit_direct_spr"],
    148: ["hfx_big_flame"],
    # Water (Orcane)
    5: ["water_dark_omni_spr"],
    6: ["water_light_omni_spr"],
    7: ["water_both_omni_spr"],
    8: ["water_dark_side_spr"],
    9: ["water_light_side_spr"],
    10: ["water_both_side_spr"],
    101: ["water_light_burst_down_spr"],
    149: ["hfx_big_water"],
    150: ["hfx_big_water_light"],
    195: ["hfx_water_large"],
    161: ["afx_water_large"],
    # Wind / Wing (Wrastor)
    11: ["feather_hit_side_spr"],
    12: ["feather_hit_up_spr"],
    146: ["hfx_big_wing"],
    147: ["hfx_big_wing_up"],
    194: ["hfx_wind_small"],
    196: ["hfx_wind_large"],
    156: ["afx_air_large"],
    # Smoke (Forsburn)
    13: ["smoke_hit1_spr"],
    14: ["smoke_hit2_spr"],
    # Rock (Kragg)
    192: ["hfx_rock_large"],
    193: ["hfx_rock_small_bg"],
    155: ["afx_rock_large"],
    # Leaf / Plant (Maypul)
    15: ["hfx_may_seed_hit"],
    16: ["hfx_may_seed_hit"],
    17: ["hfx_may_hit_large"],
    18: ["hfx_may_hit_small"],
    198: ["hfx_leaf_large"],
    159: ["afx_leaf_large"],
    204: ["hfx_firewhip_large"],
    # Lightning (Absa)
    19: ["hfx_goat_hit_small"],
    20: ["hfx_goat_hit_small"],
    21: ["hfx_goat_hit_large"],
    22: ["hfx_goat_hit_direction"],
    197: ["hfx_lightning_large"],
    157: ["afx_shock_large"],
    # Ice (Etalus)
    25: ["vfx_ice_shard_long"],
    26: ["vfx_ice_shard_med"],
    27: ["vfx_ice_omni_small"],
    28: ["vfx_icy_big"],
    29: ["hfx_eta_pop_new"],
    199: ["hfx_ice_large"],
    158: ["afx_ice_large"],
    # Poison (Ranno)
    116: ["poison_hit_small"],
    117: ["poison_hit_large"],
    118: ["poison_hit_sweet"],
    119: ["poison_hit_large_hollow"],
    120: ["poison_hit_dstrong_sweet"],
    160: ["afx_poison_large"],
    # Plasma (Clairen)
    121: ["plasma_hit_red_x_spr"],
    123: ["plasma_hit_red_x_spr"],
    124: ["plasma_hit_blue1_spr"],
    125: ["plasma_hit_red_x_spr"],
    126: ["plasma_hit_red_line_spr"],
    127: ["plasma_hit_tip_spr"],
    128: ["plasma_hit_blue2_spr"],
    129: ["plasma_hit_red_big_x_spr"],
    130: ["plasma_hit_red_big_cross_spr"],
    # Flower / Wood (Sylvanos)
    131: ["hfx_flower_large"],
    132: ["hfx_flower_small"],
    133: ["hfx_flower_sweet"],
    134: ["hfx_wood_large"],
    135: ["hfx_wood_small"],
    162: ["afx_wood_large"],
    # Steam / Explosion (Elliana)
    141: ["mech_fspecial_hit_spr"],
    142: ["mech_bomb_hit_spr"],
    143: ["mech_explosion_hit_large"],
    144: ["steam_hit_spr"],
    145: ["mech_explosion_red_large"],
    163: ["mech_fspecial_charged_hit_spr"],
    164: ["mech_fspecial_charged_hit_spr"],
    # Shovel Knight
    254: ["fx_horn_hit"],
    306: ["fx_shovel_hit_bg", "fx_shovel_hit_fg"],
    # Abyss
    66: ["abyss_portal_entry_spr"],
    67: ["abyss_bomb_explode_spr"],
    68: ["abyss_floor_hit_spr"],
    # Olympia
    310: ["hfx_olym_spark_new"],
    311: ["hfx_olym_hitspark"],
    313: ["hfx_olym_crystal_start"],
    314: ["hfx_olym_crystal_end"],
    316: ["hfx_olym_big_crystal"],
    # Hodan
    280: ["stinky_med_hit_fx"],
    282: ["stinky_big_hit_fx"],
    292: ["spr_fx_mudhit"],
    # Pomme
    319: ["spr_mouse_fx_yell1"],
    320: ["spr_mouse_fx_yell2"],
    321: ["spr_mouse_fx_music"],
    322: ["spr_mouse_fx_large"],
}


def find_data_win() -> str:
    if len(sys.argv) > 1 and os.path.exists(sys.argv[1]):
        return sys.argv[1]
    for p in DATA_WIN_CANDIDATES:
        if os.path.exists(p):
            return p
    raise FileNotFoundError("Could not find Rivals of Aether data.win")


def read_cstr(buf: bytes, off: int) -> str:
    end = buf.index(0, off)
    return buf[off:end].decode("utf-8", errors="replace")


def main():
    dw_path = find_data_win()
    print(f"Reading {dw_path}...")
    buf = Path(dw_path).read_bytes()

    chunks = {}
    pos = 8
    while pos + 8 <= len(buf):
        name = buf[pos : pos + 4].decode("ascii")
        size = struct.unpack_from("<I", buf, pos + 4)[0]
        chunks[name] = (pos + 8, size)
        pos += 8 + size

    # Parse TXTR PNG slices
    txtr_start, _ = chunks["TXTR"]
    txtr_count = struct.unpack_from("<I", buf, txtr_start)[0]
    txtr_png_offsets = []
    for i in range(txtr_count):
        ptr = struct.unpack_from("<I", buf, txtr_start + 4 + i * 4)[0]
        png_off = struct.unpack_from("<I", buf, ptr + 8)[0]
        txtr_png_offsets.append(png_off)

    txtr_images = {}

    def get_txtr_image(idx: int) -> Image.Image:
        if idx in txtr_images:
            return txtr_images[idx]
        start = txtr_png_offsets[idx]
        # Find PNG IEND chunk
        p = start + 8
        while p + 8 <= len(buf):
            clen = struct.unpack_from(">I", buf, p)[0]
            ctype = buf[p + 4 : p + 8]
            p += 12 + clen
            if ctype == b"IEND":
                break
        img = Image.open(io.BytesIO(buf[start:p])).convert("RGBA")
        txtr_images[idx] = img
        return img

    # Index SPRT by name
    needed_sprites = set()
    for names in VFX_MAP.values():
        needed_sprites.update(names)

    sprt_start, _ = chunks["SPRT"]
    sprt_count = struct.unpack_from("<I", buf, sprt_start)[0]
    found_sprt = {}
    for i in range(sprt_count):
        ptr = struct.unpack_from("<I", buf, sprt_start + 4 + i * 4)[0]
        name_ptr = struct.unpack_from("<I", buf, ptr)[0]
        name = read_cstr(buf, name_ptr)
        if name in needed_sprites:
            found_sprt[name] = ptr

    missing = sorted(needed_sprites - set(found_sprt.keys()))
    if missing:
        print("WARNING missing sprites:", missing)

    out_dir = Path(r"D:\Project\ROA-Frame-Viewer\src\assets\base-vfx")
    out_dir.mkdir(parents=True, exist_ok=True)

    sprite_meta = {}
    total_bytes = 0

    for name in sorted(found_sprt.keys()):
        ptr = found_sprt[name]
        w, h = struct.unpack_from("<II", buf, ptr + 4)
        xorig, yorig = struct.unpack_from("<ii", buf, ptr + 48)
        magic = struct.unpack_from("<i", buf, ptr + 56)[0]
        if magic == -1:
            tpag_count = struct.unpack_from("<I", buf, ptr + 76)[0]
            tpag_list_off = ptr + 80
        else:
            tpag_count = magic
            tpag_list_off = ptr + 60

        if tpag_count <= 0:
            continue

        # Render each frame and compute tight shared bounding box across all frames
        frames = []
        min_x, min_y = w, h
        max_x, max_y = 0, 0
        for fi in range(tpag_count):
            tpag_ptr = struct.unpack_from("<I", buf, tpag_list_off + fi * 4)[0]
            srcX, srcY, srcW, srcH, dstX, dstY, dstW, dstH, boundW, boundH, texId = struct.unpack_from(
                "<HHHHHHHHHHH", buf, tpag_ptr
            )
            frame = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            if srcW > 0 and srcH > 0:
                tex = get_txtr_image(texId)
                crop = tex.crop((srcX, srcY, srcX + srcW, srcY + srcH))
                if (srcW, srcH) != (dstW, dstH) and dstW > 0 and dstH > 0:
                    crop = crop.resize((dstW, dstH), Image.NEAREST)
                frame.paste(crop, (dstX, dstY))
            bbox = frame.getbbox()
            if bbox:
                min_x = min(min_x, bbox[0])
                min_y = min(min_y, bbox[1])
                max_x = max(max_x, bbox[2])
                max_y = max(max_y, bbox[3])
            frames.append(frame)

        if max_x <= min_x or max_y <= min_y:
            continue

        crop_w = max_x - min_x
        crop_h = max_y - min_y
        new_xorig = xorig - min_x
        new_yorig = yorig - min_y

        strip = Image.new("RGBA", (crop_w * len(frames), crop_h), (0, 0, 0, 0))
        for fi, fr in enumerate(frames):
            strip.paste(fr.crop((min_x, min_y, max_x, max_y)), (fi * crop_w, 0))

        png_path = out_dir / f"{name}.png"
        strip.save(png_path, format="PNG", optimize=True)
        sz = png_path.stat().st_size
        total_bytes += sz
        sprite_meta[name] = {
            "w": crop_w,
            "h": crop_h,
            "frames": len(frames),
            "xorig": new_xorig,
            "yorig": new_yorig,
        }

    # Generate TypeScript manifest with static PNG imports so Vite bundles them cleanly (including singlefile offline build)
    lines = [
        "// Auto-generated from local Rivals of Aether data.win by scripts/extract_base_vfx.py",
        "import type { SpriteAsset } from '../../engine/types';",
        "",
    ]
    sorted_names = sorted(sprite_meta.keys())
    for idx, name in enumerate(sorted_names):
        lines.append(f"import spr_{idx} from './{name}.png';")
    lines.append("")
    lines.append("export interface BaseVfxLayerSpec {")
    lines.append("  sprite: SpriteAsset;")
    lines.append("  offset: [number, number];")
    lines.append("}")
    lines.append("")
    lines.append("const SPRITES: Record<string, BaseVfxLayerSpec> = {")
    for idx, name in enumerate(sorted_names):
        m = sprite_meta[name]
        w_strip = m["w"] * m["frames"]
        lines.append(
            f"  {json.dumps(name)}: {{ sprite: {{ name: {json.dumps(name)}, key: {json.dumps(name.lower())}, "
            f"fileName: {json.dumps(name + '.png')}, relPath: {json.dumps('base-vfx/' + name + '.png')}, "
            f"width: {w_strip}, height: {m['h']}, frames: {m['frames']}, frameW: {m['w']}, frameH: {m['h']}, "
            f"cols: {m['frames']}, rows: 1, oversized: false, url: spr_{idx} }}, "
            f"offset: [{m['xorig']}, {m['yorig']}] }},"
        )
    lines.append("};")
    lines.append("")
    lines.append("export const BASE_VFX_MAP: Record<number, BaseVfxLayerSpec[]> = {")
    for vfx_id in sorted(VFX_MAP.keys()):
        names = [n for n in VFX_MAP[vfx_id] if n in sprite_meta]
        if not names:
            continue
        arr = ", ".join(f"SPRITES[{json.dumps(n)}]" for n in names)
        lines.append(f"  {vfx_id}: [{arr}],")
    lines.append("};")
    lines.append("")
    lines.append("export function getBaseVfxLayers(id: number): BaseVfxLayerSpec[] | null {")
    lines.append("  const resolved = id === 0 ? 301 : id;")
    lines.append("  return BASE_VFX_MAP[resolved] ?? null;")
    lines.append("}")
    lines.append("")

    (out_dir / "manifest.ts").write_text("\n".join(lines), encoding="utf-8")
    print(f"Extracted {len(sprite_meta)} sprites ({total_bytes / 1024:.1f} KB total) covering {len(VFX_MAP)} VFX IDs.")


if __name__ == "__main__":
    main()
