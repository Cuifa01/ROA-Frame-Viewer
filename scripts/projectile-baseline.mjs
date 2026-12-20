// Characterization checks, including known bugs. Never overwrite the reference on a check.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';

const { values } = parseArgs({ options: {
  dir: { type: 'string', default: process.env.ROA_WORKSHOP_DIR || 'D:/SteamLibrary/steamapps/workshop/content/383980' },
  baseline: { type: 'string', default: 'docs/baselines/projectiles.json' },
  record: { type: 'string' },
} });
const expected = values.record ? null : JSON.parse(fs.readFileSync(values.baseline, 'utf8'));
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 24);
const suite = {
  '3232004081': [
    ['fspecial', { target: [90, 0] }], ['fspecial', { target: [175, 0] }],
    ['dspecial', { target: [110, -90] }], ['dspecial', { target: [110, 0] }],
  ],
  '2811386719': [['dstrong'], ['dstrong', { strongCharge: 60 }]],
  '2802424939': [['dspecial'], ['dspecial', { floor: false }]],
  '2940069199': [
    ['nspecial'], ['nspecial', { hold: 90 }], ['nspecial', { floor: false }],
    ...[0, 15, 26, 27, 45, 46, 47, 66, 67, 86, 87, 90, 106, 107, 126, 127, 180]
      .map(hold => ['dspecial', { hold }]),
    ['dspecial', { followUp: 'special' }], ['dspecial', { floor: false, hold: 45 }],
    ['dspecial', { strongCharge: 60 }],
  ],
};

function source(id) {
  const base = path.join(values.dir, id);
  const files = ['config.ini'];
  function collect(dir) {
    for (const e of fs.readdirSync(path.join(base, dir), { withFileTypes: true })) {
      const rel = dir + '/' + e.name;
      if (e.isDirectory()) collect(rel);
      else if (e.isFile()) files.push(rel);
    }
  }
  collect('scripts');
  collect('sprites');
  files.sort();
  const read = rel => fs.readFileSync(path.join(base, rel));
  const hash = createHash('sha256');
  for (const f of files) {
    hash.update(f).update('\0').update(createHash('sha256').update(read(f)).digest());
  }
  return {
    fingerprint: hash.digest('hex'),
    input: {
      id, sourceKind: 'folder', canReload: false, listPaths: () => files,
      readText: async f => read(f).toString('utf8'), readBytes: async f => new Uint8Array(read(f)),
    },
  };
}

// Compare observable frames only. Do not hash VM internals, file URLs or object identities.
function summarize(result, opts, getHits) {
  const s = result.scene;
  if (!s?.action || s.action !== s.sourceFrames.length || s.positions.length !== s.duration)
    throw new Error('Missing or incomplete scene');
  const frames = s.positions.map((_, i) => i);
  const hits = opts.dummy ? frames.map(f => getHits(result, f, {
    dummyPreset: 'zetterburn', dummyPose: 'idle', dummyX: opts.dummy.x, dummyY: opts.dummy.y,
    showDummy: true, showHitbox: true, showProjectile: true, simMove: true, flip: false,
    hoveredHitboxIndex: null, selectedHitboxIndex: null, whiffMode: false,
  })) : [];
  const shots = s.shots.map(sh => {
    const first = sh.points.findIndex((p, i) => hits[sh.start + i]?.includes(p.hitbox.index));
    const last = sh.points.at(-1);
    return {
      box: sh.hitbox.index, sprite: sh.points[0]?.hitbox.projectile?.sprite?.key ?? null,
      enemy: sh.hitbox.projectile?.enemyBehavior, start: sh.start + 1,
      end: last ? sh.start + sh.points.length : null,
      contact: first < 0 ? null : sh.start + first + 1,
      framesAfterContact: first < 0 ? null : sh.points.length - first - 1,
      lastXY: last ? [last.x, last.y] : null,
    };
  });
  const sprites = {};
  const layers = frames.map(i => s.layers[i].map(l => {
    if ((l.alpha ?? 1) > 0 && l.scaleX !== 0 && l.scaleY !== 0) {
      const name = l.kind + '/' + l.sprite.key;
      const stats = sprites[name] ??= { first: i + 1, last: i + 1, draws: 0 };
      stats.last = i + 1;
      stats.draws++;
    }
    return [l.kind, l.sprite.key, l.index, l.x, l.y, l.angle, l.scaleX, l.scaleY, l.alpha,
      l.behind, l.offset, l.crop, l.tint, l.fogColor, l.additive, l.applyPalette];
  }));
  const paths = s.shots.map(sh => sh.points.map(p => [p.x, p.y, p.hitbox.w, p.hitbox.h,
    p.hitbox.projectile?.sprite?.key, p.anim, p.spriteAngle, p.facing, p.scaleX, p.scaleY, p.alpha]));
  const boxes = frames.map(i => [...s.ownerMelee[i] ?? [], ...s.melee[i] ?? []]
    .map(h => [h.index, h.x, h.y, h.w, h.h, h.damage]));
  return {
    action: s.action, duration: s.duration, limited: s.limited, shots, sprites,
    hashes: {
      motion: digest([s.positions.map(p => [p.dx, p.dy]), s.sourceFrames, s.spriteFrames, s.strongCharge]),
      collision: digest([hits, boxes]), projectile: digest(paths), draw: digest([layers, s.primitives]),
    },
  };
}

function differences(a, b, key = '') {
  if (a === b) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])]
      .flatMap(k => differences(a[k], b[k], key ? key + '.' + k : k));
  }
  return [key + ': ' + JSON.stringify(a) + ' -> ' + JSON.stringify(b)];
}

// Use Vite's existing asset transforms for base-vfx PNG imports without serving a UI.
const server = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }, appType: 'custom', logLevel: 'error',
});
const actual = { sources: {}, cases: {} };
let errors = 0, changed = 0, sourceChanges = 0;
try {
  const { parseRoAMod } = await server.ssrLoadModule('/src/engine/modParser.ts');
  const { simulate } = await server.ssrLoadModule('/src/engine/simulation.ts');
  const { getDummyDimensions } = await server.ssrLoadModule('/src/engine/roaConstants.ts');
  const { getHitboxesHittingDummy } = await server.ssrLoadModule('/src/render/stageRenderer.ts');
  const { w, h } = getDummyDimensions('zetterburn', 'idle');
  for (const [id, scenarios] of Object.entries(suite)) {
    let mod;
    try {
      const { input, fingerprint } = source(id);
      mod = await parseRoAMod(input);
      actual.sources[id] = { name: mod.name, fingerprint };
      if (expected && expected.sources[id]?.fingerprint !== fingerprint) {
        console.error(id, mod.name, '模组文件发生变化或缺少基线，结果变化不能直接归因于引擎');
        sourceChanges++;
      }
    } catch (err) {
      console.error(id, err.message);
      errors++;
      continue;
    }
    for (const [moveId, { target, ...options } = {}] of scenarios) {
      const key = [id, moveId, target ? 'dummy=' + target.join(',') : 'solo',
        ...Object.entries(options).map(([k, v]) => k + '=' + v)].join('/');
      try {
        const move = mod.moves.find(m => m.id === moveId);
        if (!move) throw new Error('Missing move ' + moveId);
        const opts = { floor: true, movement: true, hold: 0, strongCharge: 0, whiff: false,
          followUp: 'off', ...options, dummy: target ? { x: target[0], y: target[1], w, h } : undefined };
        const replay = () => summarize(simulate(mod, move, opts), opts, getHitboxesHittingDummy);
        const current = replay();
        if (differences(current, replay()).length) throw new Error('相同输入重复模拟不一致');
        actual.cases[key] = current;
      } catch (err) {
        console.error(key, err.message);
        errors++;
      }
    }
  }
} finally {
  await server.close();
}

if (expected) {
  for (const key of new Set([...Object.keys(expected.cases), ...Object.keys(actual.cases)])) {
    const changes = differences(expected.cases[key], actual.cases[key]);
    if (changes.length) {
      changed++;
      console.error(key, changes.length, '处变化', changes.slice(0, 8).join('\n  '));
    }
  }
} else if (!errors) {
  fs.writeFileSync(values.record, JSON.stringify(actual, null, 2) + '\n', { flag: 'wx' });
}
const rows = Object.values(actual.cases);
console.log({ cases: rows.length, limited: rows.filter(r => r.limited).length, errors, changed, sourceChanges });
if (errors || sourceChanges) process.exitCode = 2;
else if (changed) process.exitCode = 1;
