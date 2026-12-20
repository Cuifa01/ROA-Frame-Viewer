import { gmlBool, toNum, type GmlValue } from '../gml/evaluator';
import { type SimContext, type Vars, type Layer, type PrimitiveShape, num, spriteKey } from './context';

export function createDraw(ctx: SimContext) {
  const { mod, scripts, scene, vm, originX, originY, run } = ctx;
  vm.setBuiltin('sprite_get_number', ([spr]) => {
    const key = spriteKey(spr);
    return key ? (mod.sprites[key]?.frames ?? 1) : 1;
  });
  vm.setBuiltin('sprite_get_width', ([spr]) => {
    const key = spriteKey(spr);
    return key ? (mod.sprites[key]?.frameW ?? 0) : 0;
  });
  vm.setBuiltin('sprite_get_height', ([spr]) => {
    const key = spriteKey(spr);
    return key ? (mod.sprites[key]?.frameH ?? 0) : 0;
  });
  const HUD_SPRITE_RE = /(^|_)(hud|offscreen|arrow_cd|cooldown_arrow|parrow|origgui|origbar|meter)$|^(light|_pho_)/i;
  let drawTarget: Layer[] | null = null;
  let drawKind: 'draw' | 'article' = 'draw';
  let drawBehind = false;
  let drawOwnerX = 0;
  let drawOwnerY = 0;
  let drawOwnerSpriteKey = '';
  let shaderActive = false;
  let fogActive = false;
  let fogColorVal = 0xffffff;
  let colorWriteOff = false;
  let blendMaskActive = false;
  let blendAdditive = false;
  let blendDisabled = false;
  let surfaceDepth = 0;
  let drawAlpha = 1;
  let drawColor = 0xffffff;
  vm.setBuiltin('shader_start', () => { shaderActive = true; return 0; });
  vm.setBuiltin('shader_end', () => { shaderActive = false; return 0; });
  vm.setBuiltin('gpu_set_fog', ([enable, col]) => {
    fogActive = gmlBool(enable);
    if (fogActive) fogColorVal = Math.trunc(toNum(col, 0xffffff)) & 0xffffff;
    return 0;
  });
  vm.setBuiltin('gpu_set_colorwriteenable', ([r, g, b]) => {
    colorWriteOff = !(gmlBool(r) && gmlBool(g) && gmlBool(b));
    return 0;
  });
  vm.setBuiltin('gpu_set_blendmode_ext', () => { blendMaskActive = true; blendAdditive = false; return 0; });
  vm.setBuiltin('gpu_set_blendmode', ([mode]) => {
    const m = Math.trunc(toNum(mode, 0));
    if (m === 1) {
      blendAdditive = true;
      blendMaskActive = false;
    } else if (m === 0) {
      blendAdditive = false;
      blendMaskActive = false;
    } else {
      blendAdditive = false;
      blendMaskActive = true;
    }
    return 0;
  });
  vm.setBuiltin('gpu_set_blendenable', ([enable]) => { blendDisabled = !gmlBool(enable); return 0; });
  vm.setBuiltin('surface_set_target', () => { surfaceDepth++; return 0; });
  vm.setBuiltin('surface_reset_target', () => { surfaceDepth = Math.max(0, surfaceDepth - 1); return 0; });
  vm.setBuiltin('draw_set_alpha', ([a]) => { drawAlpha = toNum(a, 1); return 0; });
  const setDrawColor = ([c]: GmlValue[]) => { drawColor = Math.trunc(toNum(c, 0xffffff)) & 0xffffff; return 0; };
  vm.setBuiltin('draw_set_color', setDrawColor);
  vm.setBuiltin('draw_set_colour', setDrawColor);
  const pushDrawSprite = (
    sprVal: GmlValue,
    subimg: GmlValue,
    xVal: GmlValue,
    yVal: GmlValue,
    sxVal: GmlValue,
    syVal: GmlValue,
    rotVal: GmlValue,
    alphaVal: GmlValue,
    crop?: { left: number; top: number; width: number; height: number },
    colVal?: GmlValue,
  ) => {
    if (!drawTarget || colorWriteOff || blendMaskActive || blendDisabled || surfaceDepth > 0) return 0;
    const key = spriteKey(sprVal);
    if (!key || HUD_SPRITE_RE.test(key)) return 0;
    const sprite = mod.sprites[key];
    if (!sprite) return 0;
    const alpha = toNum(alphaVal, 1) * drawAlpha;
    if (alpha <= 0.01) return 0;
    const sx = toNum(sxVal, 1);
    const sy = toNum(syVal, 1);
    if (Math.abs(sx) < 0.01 || Math.abs(sy) < 0.01 || Math.abs(sx) > 30 || Math.abs(sy) > 30) return 0;
    const x = toNum(xVal, drawOwnerX);
    const y = toNum(yVal, drawOwnerY);
    if (Math.abs(x - drawOwnerX) > 1200 || Math.abs(y - drawOwnerY) > 1200) return 0;
    if (crop && (crop.width <= 0 || crop.height <= 0)) return 0;
    // Skip redundant opaque re-draw of the exact same main body sprite at the same spot
    if (!crop && drawKind === 'draw' && key === drawOwnerSpriteKey && alpha >= 0.99 && Math.abs(x - drawOwnerX) < 0.5 && Math.abs(y - drawOwnerY) < 0.5) return 0;
    const rawIdx = Math.floor(toNum(subimg, 0));
    const idx = ((rawIdx % sprite.frames) + sprite.frames) % sprite.frames;
    const colNum = colVal !== undefined ? (Math.trunc(toNum(colVal, 0xffffff)) & 0xffffff) : 0xffffff;
    drawTarget.push({
      sprite,
      index: idx,
      x: x - originX,
      y: y - originY,
      offset: crop ? [0, 0] : (mod.offsets[sprite.key] ?? [0, 0]),
      crop,
      scaleX: sx,
      scaleY: sy,
      angle: toNum(rotVal, 0),
      alpha,
      tint: colNum !== 0xffffff ? colNum : undefined,
      fogColor: fogActive ? fogColorVal : undefined,
      additive: blendAdditive || undefined,
      behind: drawBehind,
      applyPalette: shaderActive,
      kind: drawKind,
    });
    return 0;
  };
  const pushPrimitive = (shape: PrimitiveShape) => {
    if (!drawTarget || colorWriteOff || blendMaskActive || blendDisabled || surfaceDepth > 0) return 0;
    if (shape.alpha <= 0.01) return 0;
    if (!scene.primitives) scene.primitives = [];
    const list = (scene.primitives[ctx.clock.frame] ??= []);
    if (list.length >= 200) return 0;
    list.push(shape);
    return 0;
  };
  const nearOwner = (px: number, py: number) => Math.abs(px - drawOwnerX) <= 1200 && Math.abs(py - drawOwnerY) <= 1200;
  vm.setBuiltin('draw_sprite', ([spr, sub, x, y]) => pushDrawSprite(spr, sub, x, y, 1, 1, 0, 1));
  vm.setBuiltin('draw_sprite_ext', ([spr, sub, x, y, sx, sy, rot, col, alpha]) => pushDrawSprite(spr, sub, x, y, sx, sy, rot, alpha, undefined, col));
  vm.setBuiltin('draw_sprite_part', ([spr, sub, left, top, w, h, x, y]) =>
    pushDrawSprite(spr, sub, x, y, 1, 1, 0, 1, { left: toNum(left), top: toNum(top), width: toNum(w), height: toNum(h) }));
  vm.setBuiltin('draw_sprite_part_ext', ([spr, sub, left, top, w, h, x, y, sx, sy, col, alpha]) =>
    pushDrawSprite(spr, sub, x, y, sx, sy, 0, alpha, { left: toNum(left), top: toNum(top), width: toNum(w), height: toNum(h) }, col));
  vm.setBuiltin('draw_sprite_general', ([spr, sub, left, top, w, h, x, y, sx, sy, rot, c1, , , , alpha]) =>
    pushDrawSprite(spr, sub, x, y, sx, sy, rot, alpha, { left: toNum(left), top: toNum(top), width: toNum(w), height: toNum(h) }, c1));
  vm.setBuiltin('draw_sprite_stretched', ([spr, sub, x, y, w, h]) => {
    const key = spriteKey(spr);
    const sprite = key ? mod.sprites[key] : undefined;
    if (!sprite || sprite.frameW <= 0 || sprite.frameH <= 0) return 0;
    return pushDrawSprite(spr, sub, x, y, toNum(w) / sprite.frameW, toNum(h) / sprite.frameH, 0, 1, {
      left: 0, top: 0, width: sprite.frameW, height: sprite.frameH,
    });
  });
  vm.setBuiltin('draw_sprite_stretched_ext', ([spr, sub, x, y, w, h, col, alpha]) => {
    const key = spriteKey(spr);
    const sprite = key ? mod.sprites[key] : undefined;
    if (!sprite || sprite.frameW <= 0 || sprite.frameH <= 0) return 0;
    return pushDrawSprite(spr, sub, x, y, toNum(w) / sprite.frameW, toNum(h) / sprite.frameH, 0, alpha, {
      left: 0, top: 0, width: sprite.frameW, height: sprite.frameH,
    }, col);
  });
  const emitLine = (x1: number, y1: number, x2: number, y2: number, width: number, col: number) => {
    if (!nearOwner(x1, y1) && !nearOwner(x2, y2)) return 0;
    return pushPrimitive({
      kind: 'line', x1: x1 - originX, y1: y1 - originY, x2: x2 - originX, y2: y2 - originY, width: Math.max(0.5, Math.min(80, width)),
      color: col & 0xffffff, alpha: drawAlpha, additive: blendAdditive || undefined, behind: drawBehind || undefined,
    });
  };
  vm.setBuiltin('draw_line', ([x1, y1, x2, y2]) => emitLine(toNum(x1), toNum(y1), toNum(x2), toNum(y2), 1, drawColor));
  vm.setBuiltin('draw_line_width', ([x1, y1, x2, y2, w]) => emitLine(toNum(x1), toNum(y1), toNum(x2), toNum(y2), toNum(w, 1), drawColor));
  const emitLineCol = ([x1, y1, x2, y2, c1]: GmlValue[]) => emitLine(toNum(x1), toNum(y1), toNum(x2), toNum(y2), 1, Math.trunc(toNum(c1, drawColor)));
  vm.setBuiltin('draw_line_color', emitLineCol);
  vm.setBuiltin('draw_line_colour', emitLineCol);
  const emitLineWCol = ([x1, y1, x2, y2, w, c1]: GmlValue[]) => emitLine(toNum(x1), toNum(y1), toNum(x2), toNum(y2), toNum(w, 1), Math.trunc(toNum(c1, drawColor)));
  vm.setBuiltin('draw_line_width_color', emitLineWCol);
  vm.setBuiltin('draw_line_width_colour', emitLineWCol);
  const emitCircle = (x: number, y: number, r: number, col: number, outline: boolean) => {
    if (!nearOwner(x, y) || r <= 0 || r > 800) return 0;
    return pushPrimitive({
      kind: 'circle', x: x - originX, y: y - originY, r, outline, color: col & 0xffffff,
      alpha: drawAlpha, additive: blendAdditive || undefined, behind: drawBehind || undefined,
    });
  };
  vm.setBuiltin('draw_circle', ([x, y, r, outline]) => emitCircle(toNum(x), toNum(y), toNum(r), drawColor, gmlBool(outline)));
  const emitCircleCol = ([x, y, r, c1, , outline]: GmlValue[]) => emitCircle(toNum(x), toNum(y), toNum(r), Math.trunc(toNum(c1, drawColor)), gmlBool(outline));
  vm.setBuiltin('draw_circle_color', emitCircleCol);
  vm.setBuiltin('draw_circle_colour', emitCircleCol);
  const emitRect = (x1: number, y1: number, x2: number, y2: number, col: number, outline: boolean) => {
    const rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);
    if ((!nearOwner(x1, y1) && !nearOwner(x2, y2)) || rw <= 0 || rh <= 0 || rw > 1200 || rh > 1200) return 0;
    return pushPrimitive({
      kind: 'rect', x1: x1 - originX, y1: y1 - originY, x2: x2 - originX, y2: y2 - originY, outline, color: col & 0xffffff,
      alpha: drawAlpha, additive: blendAdditive || undefined, behind: drawBehind || undefined,
    });
  };
  vm.setBuiltin('draw_rectangle', ([x1, y1, x2, y2, outline]) => emitRect(toNum(x1), toNum(y1), toNum(x2), toNum(y2), drawColor, gmlBool(outline)));
  const emitRectCol = ([x1, y1, x2, y2, c1, , , , outline]: GmlValue[]) => emitRect(toNum(x1), toNum(y1), toNum(x2), toNum(y2), Math.trunc(toNum(c1, drawColor)), gmlBool(outline));
  vm.setBuiltin('draw_rectangle_color', emitRectCol);
  vm.setBuiltin('draw_rectangle_colour', emitRectCol);
  const emitTri = (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, col: number, outline: boolean) => {
    if (!nearOwner(x1, y1) && !nearOwner(x2, y2) && !nearOwner(x3, y3)) return 0;
    return pushPrimitive({
      kind: 'triangle', x1: x1 - originX, y1: y1 - originY, x2: x2 - originX, y2: y2 - originY, x3: x3 - originX, y3: y3 - originY, outline, color: col & 0xffffff,
      alpha: drawAlpha, additive: blendAdditive || undefined, behind: drawBehind || undefined,
    });
  };
  vm.setBuiltin('draw_triangle', ([x1, y1, x2, y2, x3, y3, outline]) => emitTri(toNum(x1), toNum(y1), toNum(x2), toNum(y2), toNum(x3), toNum(y3), drawColor, gmlBool(outline)));
  const emitTriCol = ([x1, y1, x2, y2, x3, y3, c1, , , outline]: GmlValue[]) => emitTri(toNum(x1), toNum(y1), toNum(x2), toNum(y2), toNum(x3), toNum(y3), Math.trunc(toNum(c1, drawColor)), gmlBool(outline));
  vm.setBuiltin('draw_triangle_color', emitTriCol);
  vm.setBuiltin('draw_triangle_colour', emitTriCol);
  function runDraw(
    v: Vars,
    key: string,
    target: Layer[],
    mainSprKey: string,
    kind: 'draw' | 'article' = 'draw',
    behindOverride?: boolean,
  ) {
    if (!scripts?.[key] || ctx.exhausted) return;
    drawTarget = target;
    drawKind = kind;
    drawBehind = behindOverride ?? key.endsWith('pre_draw');
    drawOwnerX = num(v, 'x');
    drawOwnerY = num(v, 'y');
    drawOwnerSpriteKey = mainSprKey;
    shaderActive = false;
    fogActive = false;
    fogColorVal = 0xffffff;
    colorWriteOff = false;
    blendMaskActive = false;
    blendAdditive = false;
    blendDisabled = false;
    surfaceDepth = 0;
    drawAlpha = 1;
    drawColor = 0xffffff;
    try {
      run(v, key);
    } finally {
      drawTarget = null;
    }
  }
  return runDraw;
}

export type RunDraw = ReturnType<typeof createDraw>;
