# ROA Frame Viewer

[**简体中文**](README.md) | **English** · **Created by Nanami**

An open-source, 100% client-side **Rivals of Aether (ROA) Workshop** character frame data, hitbox, hurtbox, projectile, and `colors.gml` palette inspector.

- **Zero backend, zero plugins, zero uploads** — runs entirely inside your local browser (Edge / Chrome / Firefox / Safari).
- **Works with finished & WIP characters** — drop a single mod folder, a `.zip` archive, or your entire Steam Workshop `383980` folder to browse, search, favorite, and batch-import locally.
- **No third-party character assets are hosted in this repository** — only the community template `Tester_the_Template_Man` (by Bar-Kun) is bundled as the default demo.

![ROA Frame Viewer English UI — Roland FStrong Palette 2](docs/screenshots/roland-main-en.png)
*Example: Inspecting Workshop character **Roland** (`FStrong`, Alt Palette 2) showing Charge, Startup, Active, Recovery, and Whiff Lag (1.5×) phases, multi-shape hitboxes, knockback vectors, and `colors.gml` + `init_shader.gml` recoloring.*

---

## Quick Start (For Mod Authors & Players)

### Option 1: Online Web App (Instant Access, Zero Install)
- Open directly in your browser: **https://cuifa01.github.io/ROA-Frame-Viewer/**
- Your local mods are still parsed **100% locally in your browser** — nothing is ever uploaded.

### Option 2: Offline Single-File HTML (No Internet, No Node.js, No Server)
1. Go to the [**Releases**](https://github.com/Cuifa01/ROA-Frame-Viewer/releases) page and download the latest offline bundle **[`ROA-Frame-Viewer-v1.5.1.zip`](https://github.com/Cuifa01/ROA-Frame-Viewer/releases/latest/download/ROA-Frame-Viewer-v1.5.1.zip)** (containing `ROA-Frame-Viewer.html` and a quick-start `使用说明.txt`).
2. Unzip and **double-click `ROA-Frame-Viewer.html`** to open it directly in Edge, Chrome, or Firefox.
3. Click **Open Folder** or drag & drop your local ROA character folder / `.zip` onto the window.

### Option 3: Run from Source (For Developers)
Requires Node.js 18+:

```bash
npm install
npm run dev            # Start local dev server (http://localhost:5173)
npm test               # Run unit tests
npm run build          # Build static web bundle into dist/
npm run build:offline  # Build standalone double-click dist-offline/ROA-Frame-Viewer.html
```

---

## How to Use

### 1. Loading Characters & Workshop Folders
- **Single Character / WIP Folder**: Click **Open Folder** (or drag the folder onto the window). Works even if `config.ini`, `load.gml`, `colors.gml`, sprites, or attack windows are still unfinished!
- **Entire Steam Workshop Folder (`383980`)**: Click **Open Folder** and select `<SteamLibrary>/steamapps/workshop/content/383980`.
  - > **Note**: Chrome/Edge's folder picker dialog says *"Upload X files to this site"* by default — this is standard browser wording for local folder access; **zero files are uploaded over the network**.
  - The app scans `config.ini` files in parallel and opens the **Select Character** library modal displaying every character's **real name** on top and **numeric Workshop ID** underneath.
  - **One-by-one**: Click any character card to open it immediately.
  - **Batch import**: Tick checkboxes on multiple cards → **Import Selected**, or click **Import All Shown** (supports cancelling mid-way while keeping everything already loaded).
- **ZIP Archives**: Click **Import ZIP** (supports selecting multiple `.zip` files at once) or drag `.zip` files directly onto the page.

### 2. Search, Favorites (`★`) & Two-Tier Local Cache
- Press **`Ctrl + K`** (or click the top-left character switcher) to open the **Select Character** modal.
- Search by **character name**, **author**, **numeric ID**, or **`config.ini` description keywords** (multi-word and space-tolerant).
- **All imported characters automatically persist locally in browser `IndexedDB`** using a two-tier lazy cache:
  - Startup loads only a tiny metadata index plus the **single last-viewed character**, keeping boot instant even with 700+ cached characters.
  - Every other imported character stays listed under **Imported** and loads on demand in ~15 ms when clicked (with per-card delete and Clear Imported).
- Click the **star (`☆ / ★`)** on the left sidebar banner or any character card to favorite it, pinning it to the top and filtering via **`★ Favorites`** (with **Export ★ / Import ★** JSON backup).

### 3. Frame Data Summary Table & Exports

![ROA Frame Viewer Frame Table — Roland](docs/screenshots/roland-frame-table-en.png)
*Full-character sortable **Frame Table** for Roland with one-click Markdown & CSV export.*

- Click **Frame Table** to view all attacks sorted by Startup, Active, Hit/Whiff Total, Recovery, Landing Lag, Peak Damage, `+X` Reach, `-Y` Reach, or Hitbox count. Click any row to jump directly to that move.
- Click **Export ▾** to:
  - **Export Frame PNG**: Save the current canvas snapshot (with hitboxes, hurtbox, and ruler).
  - **Export Move GIF**: Render the move's full animation with hitboxes to an animated `.gif` locally.
  - **Copy Markdown Table** / **Download CSV Table**: Export full character frame data for Discord, wikis, or spreadsheets.

### Keyboard Shortcuts
| Shortcut | Action |
| --- | --- |
| `Space` | Play / Pause animation |
| `←` / `→` or `,` / `.` | Step backward / forward 1 frame |
| `Mouse Wheel` / `Drag` | Zoom / Pan canvas |
| `0` | Reset zoom & pan to center |
| `Ctrl + K` | Open / Close Character Selector & Search |
| `Esc` | Close open modal |

---

## Complete UI Tags, Badges & Field Reference

### Header & Character Banner Badges
| Tag / Badge | Meaning |
| --- | --- |
| **`ID: 3232004081`** | Steam Workshop numeric ID (from folder name or `config.ini` `url`). |
| **`25 atk`** | Number of attack scripts parsed for this character. |
| **`1x→2x`** / **`1x`** | Pixel scaling mode: `1x→2x` means `small_sprites = 1` (sprites drawn at 2× world scale); `1x` means native 1× resolution. |
| **`v1.35`** | Character version from `config.ini` (`major version.minor version`). |
| **`4 >8K`** | Number of oversized horizontal sprite strips (`width > 8192 px`) automatically decoded and repacked via `UPNG.js` into GPU-safe 2D grid atlases so they never render blank. |
| **`★` / `☆`** | Favorite toggle. Filled gold `★` pins the character to the top and caches it locally in `IndexedDB`. |
| **`Demo`** / **`WIP`** | `Demo` = bundled sample character; `WIP` = `finished="0"` in `config.ini` (unfinished / in-development character). |
| **`shader`** | Shown on the Palette Bar when `scripts/init_shader.gml` overrides palette colors or shading (`set_character_color_slot` / `set_character_color_shading`). |
| **`Raw Mask`** | Disables `colors.gml` HSV recoloring so you can inspect the raw unmodified sprite PNG palette mask. |

### Left Sidebar — Move Categories & Row Icons
| Category / Icon | Meaning |
| --- | --- |
| **Normals** | Ground normal attacks: `Jab`, `Dash Attack`, `FTilt`, `UTilt`, `DTilt`. |
| **Strongs** | Smash / strong attacks: `FStrong`, `UStrong`, `DStrong` (and `_2` variants). |
| **Aerials** | Aerial attacks: `NAir`, `FAir`, `BAir`, `UAir`, `DAir`. |
| **Specials** | Special moves & taunts: `NSpecial`, `FSpecial`, `USpecial`, `DSpecial` (plus Air/Ground/`_2` variants) and `Taunt`. |
| **Extra / Variants** | Throws (`AT_*THROW`) and custom/extra attacks (`AT_EXTRA_1..3`, custom IDs). |
| **Movement** | Standard locomotion strips (`Idle`, `Walk`, `Dash`, `Jump`, `Parry`, `Roll`, `Air Dodge`, `Hurt`, etc.). |
| **Unbound Sprites** | PNG strips in `sprites/` not yet referenced by any `.gml` script (great for previewing WIP art before coding). |
| **Possibly Unused** | Optional slots (`_2`, `_AIR`, `_GROUND`, `AT_EXTRA_*`) with no detected script entry. Expand this group or search by filename to preview them. Static analysis can miss computed attack IDs. |
| **Form / Variant Switcher** | Automatically appears below the character banner whenever a character's attack scripts branch on a shared flag/mode variable (`if (is_the_world)`, `get_synced_var(...) == ...`, `alt_cur == ...`, etc. — 100% generic AST detection), switching the full moveset, character stats, and Frame Table in place. |
| **`F11`** (blue pill) | Startup frame — 1-indexed first frame an attack hitbox becomes active. |
| **`29f`** (gray pill) | Total move duration in gameplay frames (at 60 FPS, on hit). |
| Cyan sparkle icon | Move spawns one or more **Projectiles** (`HG_HITBOX_TYPE == 2`). |
| Amber `</>` icon | Move has **dynamic script logic** referencing its `AT_*` constant in `attack_update.gml`, `set_attack.gml`, `hit_player.gml`, etc. |
| Gold crosshair icon | Move has a **chargeable Strong window** (`AG_STRONG_CHARGE_WINDOW`). |

### Stage Toolbar Controls
| Toggle | Meaning |
| --- | --- |
| **Script Sim** | Runs the frame-by-frame GML simulator (including auto follow-up, dynamic projectiles, articles, and base-game VFX); turn off to inspect raw static frame data. |
| **Ground On / Off** | Controls both floor collision and grounded/aerial start (Ground On = grounded start with floor; Ground Off = aerial start without floor; defaults to Off for aerials and On for ground moves). |
| **Hold / Charge** | Shown on demand when a move reads held inputs or has a charge window (Tap / 15f / 45f / 90f / 180f). |
| **Sprite** | Show / hide the character sprite layer. |
| **Hitboxes** | Show / hide active melee & projectile attack hitboxes. |
| **Hurtbox** | Show / hide the character's translucent hurtbox mask (always drawn at 1× world scale). |
| **KB Angle** | Show / hide knockback angle arrows on hitboxes. Solid white = fixed angle; dashed gold at 45° = **Sakurai angle (`361°`)**. |
| **Projectiles** | Show / hide projectile flight trajectory curves (with 5-frame tick dots) and projectile sprites. |
| **Ruler Grid** | Show / hide the 20px minor / 50px major coordinate grid and `(0, 0)` foot-origin crosshair. |
| **Sim Motion** | Simulate window horizontal/vertical velocity displacement (`AG_WINDOW_HSPEED` / `VSPEED`), gravity, and friction. |
| **Flip** | Horizontally mirror the character & hitboxes to face left. |
| **Whiff (1.5×)** | Switch timeline & duration preview between **Hit** and **Whiff** (multiplies windows with `AG_WINDOW_HAS_WHIFFLAG` by `ceil(length × 1.5)`). |
| **Air / Alt Sprite** | Automatically appears when a move defines `AG_AIR_SPRITE` / `AG_HURTBOX_AIR_SPRITE` or dynamically swaps `AG_SPRITE` in `set_attack.gml` / `attack_update.gml` / `animation.gml`, switching sprite + paired hurtbox layers (and carrying into GIF exports). |
| **Dummy** | Toggle an interactive hit dummy (official RoA hurtbox sizes: Zetterburn `42×59`, Ori, Orcane, Kragg, Etalus) with Idle/Crouch pose, `(0,0)` overlap comparison, and direct canvas dragging; in Script Sim mode, dragging it into hitboxes triggers `hit_player.gml`, hit follow-ups, and base-game hit VFX. |

### Timeline Phase Colors
| Color | Phase | Meaning |
| --- | --- | --- |
| **Blue** | `Startup` | Pre-active startup frames before the first hitbox appears. |
| **Amber** | `Charge` | Strong attack charge window (`AG_STRONG_CHARGE_WINDOW`). |
| **Crimson** | `Active` | Frames with at least one active hitbox. |
| **Dark Slate** | `Recovery` | Endlag / recovery frames after hitboxes end (on hit). |
| **Violet Hatched** | `Whiff Lag` | Extra recovery frames added when a move whiffs (`AG_WINDOW_HAS_WHIFFLAG` 1.5× extension). |
| **Cyan** | `Branch` | Conditional follow-up windows defined past `AG_NUM_WINDOWS` (e.g., grapple/grab/counter follow-ups). Toggle **`+ Branch Win`** on the timeline to inspect them without altering base frame-table totals. |
| **`W1`, `W2`, ...** | Window markers | Exact start frame of each attack window (`AG_WINDOW_*`). |

### Right Inspector — Overview, Hitbox Cards & Windows Flags
| Label | Meaning |
| --- | --- |
| **Startup** | First active frame (`F1` = frame 1). |
| **Active** | Merged 1-indexed active frame ranges (e.g. `14-15, 42-43` for multi-hit moves). |
| **Total (Hit / Whiff)** | Total frames on hit vs. total frames when whiffing (`1.5×` whifflag windows applied). |
| **Recovery** | Frames remaining after the last active frame (Hit / Whiff). |
| **Landing Lag** | Aerial landing lag (`AG_LANDING_LAG`) on hit / whiff (`1.5×`). |
| **Max Reach (`+X`)** | Furthest forward horizontal reach of static melee hitboxes from `(0, 0)` in pixels. |
| **Max Up (`-Y`)** | Highest upward vertical reach above ground `Y = 0` in pixels. |
| **Peak Damage** | Highest single-hitbox damage percentage on this move. |
| **`DMG`** | Damage dealt (`HG_DAMAGE`). |
| **`BKB + KBS`** | Base Knockback (`HG_BASE_KNOCKBACK`) + Knockback Scaling (`HG_KNOCKBACK_SCALING`). |
| **`Hitpause`** | `Base (+Extra)` hitpause frames & hitpause scaling (`HG_BASE_HITPAUSE`, `HG_EXTRA_HITPAUSE`, `HG_HITPAUSE_SCALING`). |
| **`Hitstun`** | Hitstun multiplier (`HG_HITSTUN_MULTIPLIER`, default `1×`). |
| **`Angle`** | Launch angle in degrees (`HG_ANGLE`) + flipper behavior (`HG_ANGLE_FLIPPER`, e.g. away from hitbox center). |
| **`Prio / Group / Shape`** | `P#` = Priority (`HG_PRIORITY`), `G#` = Hitbox Group (`HG_HITBOX_GROUP`), Shape = `Ellipse` (`0`), `Rect` (`1`), or `Rounded` (`2`). |
| **`#N` branch badge** | Indicates properties inherited via **`HG_PARENT_HITBOX`** from Hitbox `#N`. |
| **`Dynamic` badge** | Hitbox is not bound to a static window (spawned conditionally via `create_hitbox()` in scripts); **click or hover its card** to preview its dashed hitbox shape, knockback angle, and dummy hit check on the canvas. |
| **`Projectile` badge** | Hitbox is a projectile (`HG_HITBOX_TYPE == 2`) with initial `(hspeed, vspeed)`, gravity, and projectile sprite. |
| **`Fallback offset`** | Sprite has no `sprite_change_offset` in `load.gml` yet; using centered approximation (WIP-friendly). |
| **`Default hurtbox fallback`** | Move has no custom `*_hurt` sprite; falling back to `hurtbox_spr`. |
| **`Off-ledge`** | `AG_OFF_LEDGE = 1` — move can carry the character off a ledge without stopping. |
| **Windows flags** | `Branch` (conditional follow-up window; click to auto-expand & jump), `Charge` (charge window), `Whiff 1.5×` (whifflag enabled), `Cancel @f#` (`AG_WINDOW_CANCEL_TYPE` / `CANCEL_FRAME`), `Invuln / Super Armor` (`AG_WINDOW_INVINCIBILITY`), `Goto W#` (`AG_WINDOW_GOTO`). |

---

## Architecture & Developer Docs

- **Frontend**: Vite + TypeScript + React 19 + HTML5 Canvas 2D
- **Engine**: Custom lightweight GML subset lexer/parser/VM (`src/engine/gml/`) and modular frame-by-frame simulator (`src/engine/sim/`) with step-limit infinite-loop protection, battle-tested read-only against 800+ community Workshop characters (0 crashes, 98%+ attack extraction yield)
- **Client-side codecs**: `fflate` (ZIP), `upng-js` (oversized >8192px PNG strip repacking), `gifenc` (animated GIF export), `IndexedDB` (persistent local favorite caching)
- **Docs**: [Roadmap](docs/ROADMAP.md) · [Simulation Architecture](docs/DYNAMIC_PREVIEW_DESIGN.md) · [Backlog](docs/BACKLOG.md) · [Projectile Baseline](docs/baselines/README.md) · [Verification Log](docs/VERIFICATION_LOG.md)

### Local Verification Commands

```bash
npm test                                                                     # Run unit tests
npm run check:projectiles                                                    # Run local projectile regression baseline
npm run stress-test -- --dir "<SteamLibrary>/steamapps/workshop/content/383980"  # Read-only parser stress test
```

---

## Attribution & License

- Created by **Nanami** ([@Cuifa01](https://github.com/Cuifa01))
- `demo/Tester_the_Template_Man` is the community character template [Tester the Template Man](https://steamcommunity.com/sharedfiles/filedetails/?id=2859046287) by Bar-Kun (Steam Workshop ID `2859046287`), freely reusable for learning and development, bundled as the default demo.
- Screenshots feature Workshop character **Roland** (by `roboshyguy`, Steam Workshop ID `3232004081`) solely for UI demonstration — no third-party character assets are included in this repository.
- *Rivals of Aether* is a trademark of Aether Studios. This is an independent open-source community tool licensed under the [MIT License](LICENSE).
