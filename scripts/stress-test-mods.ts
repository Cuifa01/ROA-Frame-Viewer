import fs from 'node:fs';
import path from 'node:path';
import { parseRoAMod, type ModFileSource } from '../src/engine/modParser';

class NodeFsModSource implements ModFileSource {
  public readonly id: string;
  public readonly sourceKind = 'folder' as const;
  public readonly canReload = false;
  private rootDir: string;
  private relPaths: string[];

  constructor(id: string, rootDir: string) {
    this.id = id;
    this.rootDir = rootDir;
    this.relPaths = this.scanFiles(rootDir, '');
  }

  private scanFiles(dir: string, relBase: string): string[] {
    const out: string[] = [];
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return out;
    }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const rel = relBase ? `${relBase}/${e.name}` : e.name;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        // Only need top-level, scripts/, sprites/ for stress test speed
        if (!relBase && !['scripts', 'sprites'].includes(e.name.toLowerCase())) continue;
        out.push(...this.scanFiles(full, rel));
      } else if (e.isFile()) {
        out.push(rel);
      }
    }
    return out;
  }

  public listPaths(): string[] {
    return this.relPaths;
  }

  public async readText(relPath: string): Promise<string | null> {
    try {
      return fs.readFileSync(path.join(this.rootDir, relPath), 'utf-8');
    } catch {
      return null;
    }
  }

  public async readBytes(relPath: string): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(fs.readFileSync(path.join(this.rootDir, relPath)));
    } catch {
      return null;
    }
  }

  public async readHeaderBytes(relPath: string, maxBytes: number): Promise<Uint8Array | null> {
    try {
      const fd = fs.openSync(path.join(this.rootDir, relPath), 'r');
      const buf = Buffer.alloc(maxBytes);
      const bytesRead = fs.readSync(fd, buf, 0, maxBytes, 0);
      fs.closeSync(fd);
      return new Uint8Array(buf.buffer, buf.byteOffset, bytesRead);
    } catch {
      return null;
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  let targetDir = path.resolve(process.cwd(), 'demo');
  let limit = Infinity;
  let onlyCharacters = true;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dir' && args[i + 1]) targetDir = path.resolve(args[++i]);
    else if (args[i] === '--limit' && args[i + 1]) limit = parseInt(args[++i], 10) || Infinity;
    else if (args[i] === '--all-types') onlyCharacters = false;
  }

  if (!fs.existsSync(targetDir)) {
    console.error(`Directory not found: ${targetDir}`);
    process.exit(1);
  }

  // Collect candidate mod directories
  const modDirs: Array<{ id: string; dir: string }> = [];
  if (fs.existsSync(path.join(targetDir, 'config.ini'))) {
    modDirs.push({ id: path.basename(targetDir), dir: targetDir });
  } else {
    for (const entry of fs.readdirSync(targetDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const full = path.join(targetDir, entry.name);
      if (fs.existsSync(path.join(full, 'config.ini')) && fs.existsSync(path.join(full, 'scripts'))) {
        modDirs.push({ id: entry.name, dir: full });
      }
    }
  }

  let testedChars = 0;
  let skippedNonChars = 0;
  let crashed = 0;
  let totalAttackFiles = 0;
  let totalAttacksExtracted = 0;
  let totalHitboxes = 0;
  let totalInheritedHitboxes = 0;
  let totalProjectiles = 0;
  let totalOversizedSprites = 0;
  let modsWithColors = 0;
  let modsWithZeroAttacks = 0;
  let totalDiagWarnings = 0;

  const warningHistogram = new Map<string, number>();
  const zeroAttackMods: Array<{ id: string; name: string; atkFiles: number }> = [];
  const lowYieldMods: Array<{ id: string; name: string; atkFiles: number; extracted: number; sampleWarn: string }> = [];

  const tStart = performance.now();

  for (const item of modDirs) {
    if (testedChars >= limit) break;
    // Fast pre-check config.ini type="0" for characters
    if (onlyCharacters) {
      try {
        const cfg = fs.readFileSync(path.join(item.dir, 'config.ini'), 'utf-8');
        const m = cfg.match(/^\s*type\s*=\s*"?(\d+)"?/im);
        if (m && m[1] !== '0') {
          skippedNonChars++;
          continue;
        }
      } catch {
        continue;
      }
    }

    testedChars++;
    try {
      const source = new NodeFsModSource(item.id, item.dir);
      const mod = await parseRoAMod(source);
      totalAttackFiles += mod.parseStats.attackFilesTotal;
      totalAttacksExtracted += mod.parseStats.attacksExtracted;
      totalOversizedSprites += mod.parseStats.oversizedSprites;
      if (mod.colorData) modsWithColors++;
      totalDiagWarnings += mod.diagnostics.length;

      for (const mv of mod.moves) {
        if (mv.kind === 'attack') {
          totalHitboxes += mv.hitboxes.length;
          for (const hb of mv.hitboxes) {
            if (hb.inheritedFrom !== null) totalInheritedHitboxes++;
            if (hb.type === 2) totalProjectiles++;
          }
        }
      }

      for (const d of mod.diagnostics) {
        const normMsg = d.message.replace(/Line \d+:/g, 'Line N:');
        warningHistogram.set(normMsg, (warningHistogram.get(normMsg) ?? 0) + 1);
      }

      if (mod.parseStats.attackFilesTotal > 0 && mod.parseStats.attacksExtracted === 0) {
        modsWithZeroAttacks++;
        zeroAttackMods.push({ id: item.id, name: mod.name, atkFiles: mod.parseStats.attackFilesTotal });
      } else if (
        mod.parseStats.attackFilesTotal >= 6 &&
        mod.parseStats.attacksExtracted < mod.parseStats.attackFilesTotal * 0.6
      ) {
        lowYieldMods.push({
          id: item.id,
          name: mod.name,
          atkFiles: mod.parseStats.attackFilesTotal,
          extracted: mod.parseStats.attacksExtracted,
          sampleWarn: mod.diagnostics[0]?.message ?? '(no syntax errors)',
        });
      }
    } catch (err) {
      crashed++;
      console.error(`CRASH on ${item.id}:`, err);
    }
  }

  const elapsedSec = ((performance.now() - tStart) / 1000).toFixed(2);
  const attackYield = totalAttackFiles > 0 ? ((totalAttacksExtracted / totalAttackFiles) * 100).toFixed(1) : '0.0';
  const charSuccess =
    testedChars > 0 ? (((testedChars - crashed - modsWithZeroAttacks) / testedChars) * 100).toFixed(1) : '0.0';

  console.log('\n================ ROA PARSER STRESS TEST ================');
  console.log(`Target directory      : ${targetDir}`);
  console.log(`Characters tested     : ${testedChars} (skipped non-chars: ${skippedNonChars})`);
  console.log(`Time elapsed          : ${elapsedSec}s`);
  console.log(`Crashes               : ${crashed}`);
  console.log(`Mods w/ 0 attacks     : ${modsWithZeroAttacks}`);
  console.log(`Character success     : ${charSuccess}%`);
  console.log(`Attack files scanned  : ${totalAttackFiles}`);
  console.log(`Attacks extracted     : ${totalAttacksExtracted} (${attackYield}% yield)`);
  console.log(`Hitboxes extracted    : ${totalHitboxes} (parent-inherited: ${totalInheritedHitboxes}, projectiles: ${totalProjectiles})`);
  console.log(`Oversized strips >8K  : ${totalOversizedSprites}`);
  console.log(`Mods with colors.gml  : ${modsWithColors}/${testedChars}`);
  console.log(`Total parser warnings : ${totalDiagWarnings}`);

  if (zeroAttackMods.length > 0) {
    console.log('\n--- Zero-Attack Mods (Top 15) ---');
    for (const m of zeroAttackMods.slice(0, 15)) {
      console.log(`  [${m.id}] ${m.name} (${m.atkFiles} attack files)`);
    }
  }

  if (lowYieldMods.length > 0) {
    console.log('\n--- Low-Yield Mods (<60% attacks extracted, Top 15) ---');
    for (const m of lowYieldMods.slice(0, 15)) {
      console.log(`  [${m.id}] ${m.name}: ${m.extracted}/${m.atkFiles} — ${m.sampleWarn}`);
    }
  }

  const topWarnings = Array.from(warningHistogram.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20);
  if (topWarnings.length > 0) {
    console.log('\n--- Most Frequent Parser Diagnostics ---');
    for (const [msg, cnt] of topWarnings) {
      console.log(`  (${cnt}x) ${msg}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
