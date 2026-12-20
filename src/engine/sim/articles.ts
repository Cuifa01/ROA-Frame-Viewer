import { gmlBool, toNum, extractSpriteRefName } from '../gml/evaluator';
import { type SimContext, type Layer, MAX_INSTANCES, num, assign, spriteKey } from './context';
import type { RunDraw } from './draw';

export function createArticles(ctx: SimContext, runDraw: RunDraw) {
  const {
    mod, scripts, scene, vm, entities, players, articles, floor, simFloorLeft, simFloorRight,
    simFloorY, originX, originY, onFloor, run, initialize, entity, resolveMoves,
  } = ctx;
  vm.setBuiltin('instance_create', ([x, y, obj]) => {
    if (entities.size >= MAX_INSTANCES) { scene.limited = true; return 0; }
    const kind = extractSpriteRefName(obj)?.name ?? String(obj);
    if (kind === 'oPlayer') {
      if (players.size >= 4) return 0;
      const v = entity(kind, toNum(x), toNum(y), vm.instanceVars);
      players.set(v, mod.moves);
      initialize(v, 'init');
      players.set(v, resolveMoves(v));
      return v.get('id');
    }
    if (!/^obj_article(\d+|_solid|_platform)$/.test(kind)) return 0;
    const ax = toNum(x), ay = toNum(y);
    const v = entity(kind, ax, ay, vm.instanceVars);
    assign(v, {
      free: Number(!onFloor(ax, ay)),
      image_xscale: 1,
      image_yscale: 1,
      image_alpha: 1,
      uses_shader: 0,
      depth: 0,
    });
    const rawPrefix = kind.slice(4);
    const roaPrefix = kind === 'obj_article_solid' ? 'articlesolid'
      : kind === 'obj_article_platform' ? 'articleplatform'
      : rawPrefix;
    const scriptPrefix = (scripts?.[roaPrefix + '_init'] || scripts?.[roaPrefix + '_update']) ? roaPrefix : rawPrefix;
    articles.set(v, scriptPrefix);
    initialize(v, scriptPrefix + '_init');
    const initSpr = mod.sprites[spriteKey(v.get('sprite_index')) ?? ''];
    if (initSpr) v.set('image_number', initSpr.frames);
    return v.get('id');
  });

  return function updateArticles(layers: Layer[]) {
    for (const [v, key] of [...articles]) {
      if (v.get('destroyed')) { articles.delete(v); continue; }
      const preSpr = mod.sprites[spriteKey(v.get('sprite_index')) ?? ''];
      if (preSpr) v.set('image_number', preSpr.frames);
      run(v, key + '_update');
      const sprite = mod.sprites[spriteKey(v.get('sprite_index')) ?? ''];
      if (sprite) v.set('image_number', sprite.frames);
      const x = num(v, 'x'), y = num(v, 'y');
      if (v.get('visible') && !v.get('destroyed')) {
        const behindArt = num(v, 'depth') > 0;
        runDraw(v, key + '_pre_draw', layers, sprite?.key ?? '', 'article', behindArt);
        if (sprite) {
          const rawIdx = Math.floor(num(v, 'image_index'));
          const idx = ((rawIdx % sprite.frames) + sprite.frames) % sprite.frames;
          const dir = num(v, 'spr_dir') < 0 ? -1 : 1;
          layers.push({
            sprite,
            index: idx,
            x: x - originX,
            y: y - originY,
            offset: mod.offsets[sprite.key],
            scaleX: toNum(v.get('image_xscale'), 1) * dir,
            scaleY: toNum(v.get('image_yscale'), 1),
            angle: num(v, 'image_angle'),
            alpha: toNum(v.get('image_alpha'), 1),
            behind: behindArt,
            applyPalette: Boolean(v.get('uses_shader')),
            kind: 'article',
          });
        }
        runDraw(v, key + '_post_draw', layers, sprite?.key ?? '', 'article', behindArt);
      }
      const nextX = x + num(v, 'hsp');
      const next = y + num(v, 'vsp');
      assign(v, { x: nextX, y: next });
      const canGround = Boolean(v.get('can_be_grounded')) || (v.has('ignores_walls') && !gmlBool(v.get('ignores_walls')));
      if (canGround) {
        if (floor && nextX >= simFloorLeft && nextX <= simFloorRight && next >= simFloorY && num(v, 'vsp') >= 0) {
          assign(v, { free: 0, y: simFloorY, vsp: 0 });
        } else {
          v.set('free', 1);
        }
      }
    }
  };
}
