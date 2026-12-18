# ROA Frame Viewer

An open-source, client-side **Rivals of Aether (ROA) Workshop** character frame data, animation, hurtbox, and hitbox viewer.

开源、纯前端的 **《Rivals of Aether》（以太之战）创意工坊角色** 招式帧数、动画、受击框与攻击判定框可视化工具。

> **Status / 当前状态**：已从原角色开发工作区独立迁出。`legacy_prototype/` 保留了最初的本地 Python + Canvas 原型；接下来将在本仓库构建**零后端、拖拽即可解析任意 ROA 角色**的公开网页版（详见 [docs/ROADMAP.md](docs/ROADMAP.md)）。

## Repository Layout / 目录结构

```text
ROA-Frame-Viewer/
├── demo/
│   └── ROA_Character_Template/   # Built-in open-source sample character (Rivals Assistant Character Template)
├── docs/
│   └── ROADMAP.md                # Public release architecture & engineering checklist (P0–P2)
├── legacy_prototype/             # Migrated local prototype (Python static scanner + HTML5 Canvas)
│   ├── parser.py                 # Decoupled scanner (defaults to ../demo, supports --dir <path>)
│   ├── server.py                 # Optional local HTTP server
│   ├── index.html                # Canvas viewer prototype
│   └── start_viewer.bat          # Windows quick launcher
├── LICENSE                       # MIT License
└── README.md
```

## Quick Test (Legacy Prototype) / 快速体验当前原型

```powershell
# Scan the bundled open-source template character
python legacy_prototype/parser.py

# Or scan any local ROA Workshop mod folder (or parent folder containing multiple mods)
python legacy_prototype/parser.py --dir "D:\SteamLibrary\steamapps\workshop\content\383980\<workshop_id>"
```

Then open `legacy_prototype/index.html` in your browser. Generated `catalog_data.js` and `_atlas_cache/` are ignored by `.gitignore` and never committed.

## Attribution / 致谢

- `demo/ROA_Character_Template` is based on the community-maintained [Rivals Assistant Character Template](https://github.com/Rivals-Workshop-Community-Projects/rivals-character-template) (Zetterburn stats/normals + Sandbert animations/specials), bundled solely as a copyright-safe default demo character.
- *Rivals of Aether* is a trademark of Aether Studios. This is an independent community tool.
