import json
import math
import os
import re
import sys
from PIL import Image

import argparse
from pathlib import Path

VIEWER_DIR = os.path.dirname(os.path.abspath(__file__))
ATLAS_CACHE_DIR = os.path.join(VIEWER_DIR, "_atlas_cache")
REPO_ROOT = os.path.abspath(os.path.join(VIEWER_DIR, ".."))
DEFAULT_SCAN_DIR = os.path.join(REPO_ROOT, "demo")
ACTIVE_SCAN_DIR = os.environ.get("ROA_SCAN_DIR", DEFAULT_SCAN_DIR)


def make_static_prefix(mod_dir: str) -> str:
    try:
        return os.path.relpath(mod_dir, VIEWER_DIR).replace("\\", "/")
    except ValueError:
        return Path(mod_dir).resolve().as_uri()

MAX_STRIP_DIM = 8192

MOVE_CATEGORIES = {
    "jab": ("地面普攻", "Jab 普攻"),
    "dattack": ("地面普攻", "DAttack 跑A"),
    "ftilt": ("地面普攻", "FTilt 前强"),
    "utilt": ("地面普攻", "UTilt 上强"),
    "dtilt": ("地面普攻", "DTilt 下强"),
    "fstrong": ("地面重击", "FStrong 横重击"),
    "ustrong": ("地面重击", "UStrong 上重击"),
    "dstrong": ("地面重击", "DStrong 下重击"),
    "nair": ("空中攻击", "NAir 空N"),
    "fair": ("空中攻击", "FAir 空前"),
    "bair": ("空中攻击", "BAir 空后"),
    "uair": ("空中攻击", "UAir 空上"),
    "dair": ("空中攻击", "DAir 空下"),
    "nspecial": ("特殊技", "NSpecial 中立特"),
    "fspecial": ("特殊技", "FSpecial 横特"),
    "uspecial": ("特殊技", "USpecial 上特"),
    "dspecial": ("特殊技", "DSpecial 下特"),
    "taunt": ("特殊技", "Taunt 嘲讽"),
}

MOVEMENT_SPRITES = [
    ("idle", "Idle 待机"),
    ("walk", "Walk 步行"),
    ("dashstart", "DashStart 起跑"),
    ("dash", "Dash 冲刺"),
    ("crouch", "Crouch 下蹲"),
    ("jump", "Jump 跳跃"),
    ("doublejump", "DoubleJump 二段跳"),
    ("parry", "Parry 招架"),
    ("roll_forward", "RollF 前闪避"),
    ("airdodge", "AirDodge 空闪"),
    ("hurt", "Hurt 受击"),
]


def natural_key(text: str):
    return [int(tok) if tok.isdigit() else tok.lower() for tok in re.split(r"(\d+)", text)]


def strip_gml_comments(code: str) -> str:
    code = re.sub(r"/\*.*?\*/", "", code, flags=re.S)
    code = re.sub(r"//[^\r\n]*", "", code)
    return code


def as_int(v, default=0):
    if isinstance(v, (int, float)):
        return int(v)
    try:
        return int(float(v))
    except Exception:
        return default


def as_float(v, default=0.0):
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(v)
    except Exception:
        return default


def safe_eval_num(expr: str, env: dict):
    expr = expr.strip().rstrip(";").strip()
    if not expr:
        return None
    if (expr.startswith('"') and expr.endswith('"')) or (expr.startswith("'") and expr.endswith("'")):
        return expr[1:-1]
    m = re.match(r'^sprite_get\s*\(\s*["\']([^"\']+)["\']\s*\)$', expr)
    if m:
        return m.group(1)
    tokens = re.findall(r"[A-Za-z_][A-Za-z0-9_]*", expr)
    local_env = {}
    for tok in tokens:
        if tok in env and isinstance(env[tok], (int, float)):
            local_env[tok] = env[tok]
        elif tok == "true":
            local_env[tok] = 1
        elif tok == "false":
            local_env[tok] = 0
        elif tok == "pi":
            local_env[tok] = math.pi
    try:
        val = eval(expr, {"__builtins__": {}}, local_env)
        if isinstance(val, (int, float)):
            return val
    except Exception:
        pass
    return expr


def split_args(arg_str: str):
    args, cur, depth, quote = [], [], 0, None
    for ch in arg_str:
        if quote:
            cur.append(ch)
            if ch == quote:
                quote = None
        else:
            if ch in ('"', "'"):
                quote = ch
                cur.append(ch)
            elif ch in "([{":
                depth += 1
                cur.append(ch)
            elif ch in ")]}":
                depth = max(0, depth - 1)
                cur.append(ch)
            elif ch == "," and depth == 0:
                args.append("".join(cur).strip())
                cur = []
            else:
                cur.append(ch)
    if cur or args:
        args.append("".join(cur).strip())
    return args


def ensure_2d_atlas(mod_id: str, src_path: str, base_name: str, frames: int, fw: int, fh: int):
    """Repack oversized horizontal strip (>8192px) into a GPU-safe 2D grid atlas."""
    os.makedirs(ATLAS_CACHE_DIR, exist_ok=True)
    cols = max(1, min(frames, max(1, 4096 // max(1, fw))))
    rows = math.ceil(frames / cols)
    safe_base = re.sub(r"[^A-Za-z0-9_.-]+", "_", f"{mod_id}__{base_name}")
    atlas_fn = f"{safe_base}_grid{cols}x{rows}.png"
    atlas_path = os.path.join(ATLAS_CACHE_DIR, atlas_fn)

    need_build = True
    if os.path.isfile(atlas_path):
        if os.path.getmtime(atlas_path) >= os.path.getmtime(src_path):
            need_build = False

    if need_build:
        with Image.open(src_path) as src_im:
            src_rgba = src_im.convert("RGBA")
            atlas = Image.new("RGBA", (cols * fw, rows * fh), (0, 0, 0, 0))
            for i in range(frames):
                r, c = divmod(i, cols)
                crop = src_rgba.crop((i * fw, 0, (i + 1) * fw, fh))
                atlas.paste(crop, (c * fw, r * fh))
            atlas.save(atlas_path)

    return atlas_fn, cols, rows


def index_sprites(mod_id: str, mod_dir: str, static_prefix: str):
    sp_dir = os.path.join(mod_dir, "sprites")
    sprites = {}
    if not os.path.isdir(sp_dir):
        return sprites
    for fn in sorted(os.listdir(sp_dir)):
        if not fn.lower().endswith(".png"):
            continue
        fp = os.path.join(sp_dir, fn)
        try:
            with Image.open(fp) as im:
                w, h = im.size
        except Exception:
            continue
        m = re.match(r"^(.*)_strip(\d+)\.png$", fn, re.I)
        if m:
            base_name = m.group(1)
            frames = max(1, int(m.group(2)))
        else:
            base_name = fn[:-4]
            frames = 1
        fw = w // frames if frames > 0 else w

        cols, rows = frames, 1
        http_path = f"/img/{mod_id}/sprites/{fn}"
        static_path = f"{static_prefix}/sprites/{fn}"

        if w > MAX_STRIP_DIM and frames > 1:
            atlas_fn, cols, rows = ensure_2d_atlas(mod_id, fp, base_name, frames, fw, h)
            http_path = f"/atlas/{atlas_fn}"
            static_path = f"_atlas_cache/{atlas_fn}"

        sprites[base_name.lower()] = {
            "name": base_name,
            "file": fn,
            "http_path": http_path,
            "static_path": static_path,
            "width": w,
            "height": h,
            "frames": frames,
            "frame_w": fw,
            "frame_h": h,
            "cols": cols,
            "rows": rows,
        }
    return sprites


def parse_load_gml(mod_dir: str, small_sprites: int):
    load_path = os.path.join(mod_dir, "scripts", "load.gml")
    offsets = {}
    if not os.path.isfile(load_path):
        return offsets
    raw = open(load_path, "r", encoding="utf-8", errors="ignore").read()
    code = strip_gml_comments(raw)
    draw_scale = 2 if small_sprites else 1
    env = {"small_sprites": 1 if small_sprites else 0}

    for line in re.split(r"[\r\n;]+", code):
        line = line.strip()
        if not line:
            continue
        ma = re.match(r"^(?:var\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$", line)
        if ma and not line.startswith("sprite_change_offset"):
            vname, vexpr = ma.group(1), ma.group(2)
            val = safe_eval_num(vexpr, env)
            if isinstance(val, (int, float)):
                env[vname] = val
            continue
        mc = re.match(r"^sprite_change_offset\s*\((.+)\)$", line)
        if mc:
            args = split_args(mc.group(1))
            if len(args) >= 3:
                sname = safe_eval_num(args[0], env)
                ox = safe_eval_num(args[1], env)
                oy = safe_eval_num(args[2], env)
                apply_hurt = False
                if len(args) >= 4:
                    a4 = safe_eval_num(args[3], env)
                    apply_hurt = bool(a4)
                if isinstance(sname, str) and isinstance(ox, (int, float)) and isinstance(oy, (int, float)):
                    offsets[sname.lower()] = [float(ox), float(oy)]
                    if apply_hurt:
                        hkey = f"{sname.lower()}_hurt"
                        if hkey not in offsets:
                            offsets[hkey] = [float(ox) * draw_scale, float(oy) * draw_scale]
    return offsets


def parse_attack_gml(filepath: str, sprites: dict, offsets: dict, draw_scale: int, attack_update_text: str):
    raw = open(filepath, "r", encoding="utf-8", errors="ignore").read()
    code = strip_gml_comments(raw)
    stem = os.path.splitext(os.path.basename(filepath))[0]

    env = {"small_sprites": 1 if draw_scale == 2 else 0}
    atk_meta = {}
    windows = {}
    hitboxes = {}
    detected_atk_const = None

    for line in re.split(r"[\r\n;]+", code):
        line = line.strip()
        if not line:
            continue
        if line.startswith("#define"):
            break
        minc = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)\s*\+\+$", line)
        if minc:
            vn = minc.group(1)
            env[vn] = env.get(vn, 0) + 1
            continue
        madd = re.match(r"^([A-Za-z_][A-Za-z0-9_]*)\s*\+=\s*(.+)$", line)
        if madd:
            vn, vexpr = madd.group(1), madd.group(2)
            v = safe_eval_num(vexpr, env)
            if isinstance(v, (int, float)):
                env[vn] = env.get(vn, 0) + v
            continue
        ma = re.match(r"^(?:var\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$", line)
        if ma and not line.startswith("set_"):
            vn, vexpr = ma.group(1), ma.group(2).strip()
            if re.match(r"^AT_[A-Z0-9_]+$", vexpr):
                env[vn] = vexpr
                detected_atk_const = vexpr
            else:
                val = safe_eval_num(vexpr, env)
                if isinstance(val, (int, float, str)):
                    env[vn] = val
            continue

        m1 = re.match(r"^set_attack_value\s*\((.+)\)$", line)
        if m1:
            args = split_args(m1.group(1))
            if len(args) >= 3:
                if args[0].startswith("AT_"):
                    detected_atk_const = args[0]
                atk_meta[args[1].strip()] = safe_eval_num(args[2], env)
            continue

        m2 = re.match(r"^set_window_value\s*\((.+)\)$", line)
        if m2:
            args = split_args(m2.group(1))
            if len(args) >= 4:
                if args[0].startswith("AT_"):
                    detected_atk_const = args[0]
                win = safe_eval_num(args[1], env)
                val = safe_eval_num(args[3], env)
                if isinstance(win, (int, float)):
                    windows.setdefault(int(win), {})[args[2].strip()] = val
            continue

        m3 = re.match(r"^set_hitbox_value\s*\((.+)\)$", line)
        if m3:
            args = split_args(m3.group(1))
            if len(args) >= 4:
                if args[0].startswith("AT_"):
                    detected_atk_const = args[0]
                hb = safe_eval_num(args[1], env)
                val = safe_eval_num(args[3], env)
                if isinstance(hb, (int, float)):
                    hitboxes.setdefault(int(hb), {})[args[2].strip()] = val
            continue

    num_windows = atk_meta.get("AG_NUM_WINDOWS")
    if not isinstance(num_windows, (int, float)):
        num_windows = max(windows.keys()) if windows else 0
    num_windows = int(num_windows)

    win_list = []
    cur_frame = 0
    for wi in range(1, num_windows + 1):
        wd = windows.get(wi, {})
        length = max(1, as_int(wd.get("AG_WINDOW_LENGTH"), 1))
        anim_frames = max(1, as_int(wd.get("AG_WINDOW_ANIM_FRAMES"), 1))
        anim_start = as_int(wd.get("AG_WINDOW_ANIM_FRAME_START"), 0)
        hspeed = as_float(wd.get("AG_WINDOW_HSPEED"), 0.0)
        vspeed = as_float(wd.get("AG_WINDOW_VSPEED"), 0.0)
        hspeed_type = as_int(wd.get("AG_WINDOW_HSPEED_TYPE"), 0)
        whiff = bool(as_int(wd.get("AG_WINDOW_HAS_WHIFFLAG"), 0))
        win_type = as_int(wd.get("AG_WINDOW_TYPE"), 0)
        win_list.append({
            "index": wi,
            "start_frame": cur_frame,
            "end_frame": cur_frame + length - 1,
            "length": length,
            "anim_frames": anim_frames,
            "anim_start": anim_start,
            "hspeed": hspeed,
            "vspeed": vspeed,
            "hspeed_type": hspeed_type,
            "has_whifflag": whiff,
            "window_type": win_type,
        })
        cur_frame += length

    total_frames = cur_frame
    win_by_idx = {w["index"]: w for w in win_list}

    hb_list = []
    first_active_frame = None
    max_x_reach = None
    min_x_reach = None
    max_up_reach = None
    max_damage = 0

    for hi in sorted(hitboxes.keys()):
        hd = hitboxes[hi]
        h_type = as_int(hd.get("HG_HITBOX_TYPE"), 1)
        h_win = hd.get("HG_WINDOW")
        h_win_i = as_int(h_win, None) if h_win is not None else None
        creation = as_int(hd.get("HG_WINDOW_CREATION_FRAME"), 0)
        lifetime = max(1, as_int(hd.get("HG_LIFETIME"), 1))
        hx = as_float(hd.get("HG_HITBOX_X"), 0.0)
        hy = as_float(hd.get("HG_HITBOX_Y"), 0.0)
        hw = as_float(hd.get("HG_WIDTH"), 0.0)
        hh = as_float(hd.get("HG_HEIGHT"), 0.0)
        shape = as_int(hd.get("HG_SHAPE"), 0)
        dmg = as_float(hd.get("HG_DAMAGE"), 0.0)
        angle = as_float(hd.get("HG_ANGLE"), 361.0)
        bkb = as_float(hd.get("HG_BASE_KNOCKBACK"), 0.0)
        kbs = as_float(hd.get("HG_KNOCKBACK_SCALING"), 0.0)
        bhp = as_float(hd.get("HG_BASE_HITPAUSE"), 0.0)
        prio = as_int(hd.get("HG_PRIORITY"), 1)
        group = as_int(hd.get("HG_HITBOX_GROUP"), 0)
        label = hd.get("HG_MUNO_HITBOX_NAME") if isinstance(hd.get("HG_MUNO_HITBOX_NAME"), str) else f"Hitbox #{hi}"

        start_f, end_f = None, None
        dynamic_only = False
        if h_win_i and h_win_i in win_by_idx:
            start_f = win_by_idx[h_win_i]["start_frame"] + creation
            end_f = start_f + max(1, lifetime) - 1
            if first_active_frame is None or start_f < first_active_frame:
                first_active_frame = start_f
        else:
            dynamic_only = True

        x_min = hx - hw / 2.0
        x_max = hx + hw / 2.0
        y_top = hy - hh / 2.0
        y_bot = hy + hh / 2.0

        if hw > 0 and hh > 0:
            if not dynamic_only:
                max_x_reach = x_max if max_x_reach is None else max(max_x_reach, x_max)
                min_x_reach = x_min if min_x_reach is None else min(min_x_reach, x_min)
                max_up_reach = -y_top if max_up_reach is None else max(max_up_reach, -y_top)
            if dmg > max_damage:
                max_damage = dmg

        hb_list.append({
            "index": hi,
            "name": label,
            "type": h_type,
            "window": h_win_i,
            "creation_frame": creation,
            "lifetime": lifetime,
            "start_frame": start_f,
            "end_frame": end_f,
            "dynamic_only": dynamic_only,
            "x": hx,
            "y": hy,
            "w": hw,
            "h": hh,
            "x_min": round(x_min, 1),
            "x_max": round(x_max, 1),
            "y_top": round(y_top, 1),
            "y_bot": round(y_bot, 1),
            "shape": shape,
            "damage": dmg,
            "angle": angle,
            "bkb": bkb,
            "kbs": kbs,
            "bhp": bhp,
            "priority": prio,
            "group": group,
        })

    sp_name = atk_meta.get("AG_SPRITE")
    if not isinstance(sp_name, str) or sp_name.lower() not in sprites:
        sp_name = stem if stem.lower() in sprites else None
    sp_info = sprites.get(sp_name.lower()) if sp_name else None
    sp_offset = offsets.get(sp_name.lower()) if sp_name else None
    if sp_info and sp_offset is None:
        sp_offset = [sp_info["frame_w"] / 2.0, sp_info["frame_h"] * 0.75]

    hb_sp_name = atk_meta.get("AG_HURTBOX_SPRITE")
    if not isinstance(hb_sp_name, str) or hb_sp_name.lower() not in sprites:
        cand = f"{stem}_hurt"
        hb_sp_name = cand if cand.lower() in sprites else None
    hb_sp_info = sprites.get(hb_sp_name.lower()) if hb_sp_name else None
    hb_sp_offset = offsets.get(hb_sp_name.lower()) if hb_sp_name else None
    if hb_sp_info and hb_sp_offset is None and sp_offset is not None:
        ratio = hb_sp_info["frame_h"] / max(1, sp_info["frame_h"]) if sp_info else 1.0
        hb_sp_offset = [sp_offset[0] * ratio, sp_offset[1] * ratio]

    cat, display_name = MOVE_CATEGORIES.get(stem.lower(), ("扩展/变体招式", stem))
    if cat == "扩展/变体招式" and sp_name and sp_name.lower() != stem.lower():
        display_name = f"{stem} ({sp_name})"
    has_dynamic = bool(detected_atk_const and detected_atk_const in attack_update_text)

    charge_win = atk_meta.get("AG_STRONG_CHARGE_WINDOW")
    charge_win = int(charge_win) if isinstance(charge_win, (int, float)) else None

    return {
        "id": stem,
        "name": display_name,
        "category": cat,
        "kind": "attack",
        "atk_const": detected_atk_const or f"AT_{stem.upper()}",
        "total_frames": total_frames,
        "startup": (first_active_frame + 1) if first_active_frame is not None else None,
        "charge_window": charge_win,
        "has_dynamic_logic": has_dynamic,
        "max_x_reach": round(max_x_reach, 1) if max_x_reach is not None else None,
        "min_x_reach": round(min_x_reach, 1) if min_x_reach is not None else None,
        "max_up_reach": round(max_up_reach, 1) if max_up_reach is not None else None,
        "max_damage": max_damage,
        "sprite": sp_info,
        "sprite_offset": sp_offset,
        "hurtbox_sprite": hb_sp_info,
        "hurtbox_offset": hb_sp_offset,
        "windows": win_list,
        "hitboxes": hb_list,
        "source_file": f"scripts/attacks/{os.path.basename(filepath)}",
    }


def parse_roa_mod(mod_id: str, mod_dir: str, is_self_mod: bool = False):
    cfg_path = os.path.join(mod_dir, "config.ini")
    init_path = os.path.join(mod_dir, "scripts", "init.gml")
    cfg_txt = open(cfg_path, "r", encoding="utf-8", errors="ignore").read() if os.path.isfile(cfg_path) else ""
    init_txt = open(init_path, "r", encoding="utf-8", errors="ignore").read() if os.path.isfile(init_path) else ""

    m_name = re.search(r'(?m)^name\s*=\s*"?([^"\r\n]+)"?', cfg_txt)
    m_author = re.search(r'(?m)^author\s*=\s*"?([^"\r\n]+)"?', cfg_txt)
    m_sm_cfg = re.search(r'(?m)^small sprites\s*=\s*"?(\d+)"?', cfg_txt)
    m_sm_init = re.search(r'(?m)^\s*small_sprites\s*=\s*(\d+)', init_txt)

    small_sprites = 1 if (
        (m_sm_cfg and m_sm_cfg.group(1) == "1") or
        (m_sm_init and m_sm_init.group(1) == "1")
    ) else 0
    draw_scale = 2 if small_sprites else 1

    static_prefix = make_static_prefix(mod_dir)
    sprites = index_sprites(mod_id, mod_dir, static_prefix)
    offsets = parse_load_gml(mod_dir, small_sprites)

    au_path = os.path.join(mod_dir, "scripts", "attack_update.gml")
    au_txt = open(au_path, "r", encoding="utf-8", errors="ignore").read() if os.path.isfile(au_path) else ""

    moves = []
    atk_dir = os.path.join(mod_dir, "scripts", "attacks")
    if os.path.isdir(atk_dir):
        for fn in sorted(os.listdir(atk_dir)):
            if not fn.lower().endswith(".gml"):
                continue
            mv = parse_attack_gml(os.path.join(atk_dir, fn), sprites, offsets, draw_scale, au_txt)
            if mv["total_frames"] > 0 or mv["sprite"]:
                moves.append(mv)

    for sp_key, disp in MOVEMENT_SPRITES:
        sp_info = sprites.get(sp_key)
        if not sp_info:
            continue
        sp_off = offsets.get(sp_key) or [sp_info["frame_w"] / 2.0, sp_info["frame_h"] * 0.75]
        n = sp_info["frames"]
        step = 5
        moves.append({
            "id": f"move_{sp_key}",
            "name": disp,
            "category": "基础移动",
            "kind": "movement",
            "atk_const": sp_key.upper(),
            "total_frames": n * step,
            "startup": None,
            "charge_window": None,
            "has_dynamic_logic": False,
            "max_x_reach": None,
            "min_x_reach": None,
            "max_up_reach": None,
            "max_damage": 0,
            "sprite": sp_info,
            "sprite_offset": sp_off,
            "hurtbox_sprite": None,
            "hurtbox_offset": None,
            "windows": [{
                "index": 1,
                "start_frame": 0,
                "end_frame": n * step - 1,
                "length": n * step,
                "anim_frames": n,
                "anim_start": 0,
                "hspeed": 0,
                "vspeed": 0,
                "hspeed_type": 0,
                "has_whifflag": False,
                "window_type": 0,
            }],
            "hitboxes": [],
            "source_file": f"sprites/{sp_info['file']}",
        })

    cat_order = {"地面普攻": 1, "地面重击": 2, "空中攻击": 3, "特殊技": 4, "扩展/变体招式": 5, "基础移动": 6}
    moves.sort(key=lambda x: (cat_order.get(x["category"], 9), x["id"]))

    return {
        "id": mod_id,
        "name": (m_name.group(1).strip() if m_name else mod_id) + (" (本项目)" if is_self_mod else ""),
        "author": m_author.group(1).strip() if m_author else "",
        "type": "roa",
        "small_sprites": small_sprites,
        "draw_scale": draw_scale,
        "move_count": len(moves),
        "sprite_count": len(sprites),
        "moves": moves,
    }


def parse_yomi_hustle(mod_id: str, mod_dir: str):
    sp_root = os.path.join(mod_dir, "sprites")
    if not os.path.isdir(sp_root):
        return None
    moves = []
    static_prefix = make_static_prefix(mod_dir)
    skip_pat = re.compile(r"(kritefile|dimension|blank)", re.I)

    for root, _, files in os.walk(sp_root):
        pngs = sorted(
            (f for f in files if f.lower().endswith(".png") and not skip_pat.search(f)),
            key=natural_key,
        )
        if not pngs:
            continue
        rel_dir = os.path.relpath(root, sp_root).replace("\\", "/")
        if rel_dir == "." or rel_dir.startswith("ui"):
            continue
        is_vfx = rel_dir.startswith("vfx")

        frames_info = []
        for fn in pngs:
            fp = os.path.join(root, fn)
            try:
                with Image.open(fp) as im:
                    w, h = im.size
                    bb = im.getbbox()
            except Exception:
                continue
            # YOMI Hustle standard 256x256 character sprites stand cleanly at (128, 145)!
            if w == 256 and h == 256 and not is_vfx:
                ox, oy = 128.0, 145.0
            elif is_vfx:
                ox, oy = w / 2.0, h * 0.60
            elif bb:
                ox, oy = (bb[0] + bb[2]) / 2.0, float(bb[3])
            else:
                ox, oy = w / 2.0, float(h)

            rel_p = f"sprites/{rel_dir}/{fn}"
            frames_info.append({
                "file": fn,
                "http_path": f"/img/{mod_id}/{rel_p}",
                "static_path": f"{static_prefix}/{rel_p}",
                "w": w,
                "h": h,
                "ox": ox,
                "oy": oy,
            })
        if not frames_info:
            continue
        step = 5
        cat = "YOMI VFX" if is_vfx else ("YOMI E.G.O" if "EGOSuper" in rel_dir else "YOMI 动作")
        moves.append({
            "id": "yomi_" + rel_dir.replace("/", "_"),
            "name": rel_dir.replace("Attacks/", "").replace("EGOSupers/", "EGO/"),
            "category": cat,
            "kind": "sequence",
            "atk_const": rel_dir,
            "total_frames": len(frames_info) * step,
            "startup": None,
            "charge_window": None,
            "has_dynamic_logic": False,
            "max_x_reach": None,
            "min_x_reach": None,
            "max_up_reach": None,
            "max_damage": 0,
            "sequence_frames": frames_info,
            "step_per_frame": step,
            "windows": [{
                "index": 1,
                "start_frame": 0,
                "end_frame": len(frames_info) * step - 1,
                "length": len(frames_info) * step,
                "anim_frames": len(frames_info),
                "anim_start": 0,
                "hspeed": 0,
                "vspeed": 0,
                "hspeed_type": 0,
                "has_whifflag": False,
                "window_type": 0,
            }],
            "hitboxes": [],
            "source_file": f"sprites/{rel_dir}/",
        })
    return {
        "id": mod_id,
        "name": "YOMI Red Mist (动作拆帧)",
        "author": "TheJokingHydra",
        "type": "yomi_seq",
        "small_sprites": 0,
        "draw_scale": 2,
        "move_count": len(moves),
        "sprite_count": sum(len(m["sequence_frames"]) for m in moves),
        "moves": sorted(moves, key=lambda x: (x["category"], x["name"])),
    }


def build_catalog(scan_dir: str = None):
    global ACTIVE_SCAN_DIR
    target = os.path.abspath(scan_dir or ACTIVE_SCAN_DIR)
    ACTIVE_SCAN_DIR = target
    mods = []

    if not os.path.isdir(target):
        return {"mods": mods, "scan_dir": target}

    # Support pointing directly at a single ROA mod folder
    if os.path.isfile(os.path.join(target, "config.ini")) and os.path.isdir(os.path.join(target, "scripts")):
        mod_id = os.path.basename(target)
        mods.append(parse_roa_mod(mod_id, target))
        return {"mods": mods, "scan_dir": target}

    for folder in sorted(os.listdir(target)):
        fp = os.path.join(target, folder)
        if not os.path.isdir(fp):
            continue
        if os.path.isfile(os.path.join(fp, "config.ini")) and os.path.isdir(os.path.join(fp, "scripts")):
            mods.append(parse_roa_mod(folder, fp))
        elif folder.startswith("YOMI_Hustle_"):
            ym = parse_yomi_hustle(folder, fp)
            if ym:
                mods.append(ym)
    return {"mods": mods, "scan_dir": target}


def write_static_catalog(scan_dir: str = None):
    cat = build_catalog(scan_dir=scan_dir)
    out_js = os.path.join(VIEWER_DIR, "catalog_data.js")
    payload = "window.ROA_CATALOG = " + json.dumps(cat, ensure_ascii=False) + ";\n"
    with open(out_js, "w", encoding="utf-8") as f:
        f.write(payload)
    return cat, out_js


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Legacy static catalog builder for ROA Frame Viewer.")
    ap.add_argument("--dir", dest="scan_dir", default=None, help="Directory of ROA mod(s) to scan (defaults to ../demo).")
    args = ap.parse_args()
    cat, out_js = write_static_catalog(scan_dir=args.scan_dir)
    print(f"Built static catalog from {cat['scan_dir']}: {out_js} ({len(cat['mods'])} packs)")
    if os.path.isdir(ATLAS_CACHE_DIR):
        atlases = sorted(os.listdir(ATLAS_CACHE_DIR))
        print(f"2D Atlas cache ({len(atlases)} oversized strips converted):")
        for a in atlases:
            print(" ", a)
