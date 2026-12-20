import {
  computeProjectileFullPath,
  getActiveMeleeHitboxes,
  getActiveProjectiles,
  getPoseAtFrame,
  getSimulatedOffset,
  getSpriteFrameIndex,
  getWindowAtFrame,
} from '../engine/frameMath';
import {
  getDummyDimensions,
  type DummyPose,
  type DummyPresetId,
} from '../engine/roaConstants';
import { DEFAULT_FLOOR_LEFT, DEFAULT_FLOOR_RIGHT } from '../engine/simulation';

export const FLOOR_THICKNESS = 36;
export const MIN_FLOOR_WIDTH = 40;
import type { HitboxData, MoveData, RoAMod, SpriteAsset } from '../engine/types';
import type { SpriteSurface, SpriteSurfaceCache } from './paletteRenderer';

export const HITBOX_COLORS = [
  { fill: 'rgba(244, 63, 94, 0.30)', stroke: '#fb7185', glow: 'rgba(244, 63, 94, 0.65)' },
  { fill: 'rgba(245, 158, 11, 0.30)', stroke: '#fbbf24', glow: 'rgba(245, 158, 11, 0.65)' },
  { fill: 'rgba(56, 189, 248, 0.30)', stroke: '#38bdf8', glow: 'rgba(56, 189, 248, 0.65)' },
  { fill: 'rgba(168, 85, 247, 0.30)', stroke: '#c084fc', glow: 'rgba(168, 85, 247, 0.65)' },
  { fill: 'rgba(52, 211, 153, 0.30)', stroke: '#34d399', glow: 'rgba(52, 211, 153, 0.65)' },
  { fill: 'rgba(251, 113, 133, 0.30)', stroke: '#f472b6', glow: 'rgba(251, 113, 133, 0.65)' },
];

export const PROJECTILE_COLOR = {
  fill: 'rgba(34, 211, 238, 0.26)',
  stroke: '#22d3ee',
  glow: 'rgba(34, 211, 238, 0.65)',
};

export interface StageRenderOptions {
  zoom: number;
  panX: number;
  panY: number;
  showSprite: boolean;
  showHitbox: boolean;
  showHurtbox: boolean;
  showAngle: boolean;
  showProjectile: boolean;
  showGrid: boolean;
  simMove: boolean;
  staticOnly?: boolean;
  floor?: boolean;
  floorLeft?: number;
  floorRight?: number;
  focus?: 'main'|'extra';
  hold?: number;
  strongCharge?: number;
  flip: boolean;
  whiffMode: boolean;
  useAirSprite: boolean;
  activeAltSpriteId?: string | null;
  showDummy: boolean;
  dummyPreset: DummyPresetId;
  dummyPose: DummyPose;
  dummyX: number;
  dummyY: number;
  showWall: boolean;
  wallX: number;
  wallY: number;
  wallW: number;
  wallH: number;
  paletteIndex: number;
  rawMask: boolean;
  hoveredHitboxIndex: number | null;
  selectedHitboxIndex: number | null;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

let flashScratchCanvas: HTMLCanvasElement | null = null;
let flashScratchCtx: CanvasRenderingContext2D | null = null;
let rimScratchCanvas: HTMLCanvasElement | null = null;
let rimScratchCtx: CanvasRenderingContext2D | null = null;

interface SpriteOverlayOpts {
  strongFlash?: boolean;
  /** 0 = none, 1 = soft armor, 2 = super armor */
  armor?: number;
  /** 0 = none, 1 = full invincible, 2 = projectile invincible */
  invincibility?: number;
  frame?: number;
}

function drawSpriteFrame(
  ctx: CanvasRenderingContext2D,
  surface: SpriteSurface,
  sprite: SpriteAsset,
  frameIdx: number,
  offset: [number, number],
  scale: number,
  overlay: SpriteOverlayOpts = {},
): void {
  const fi = Math.max(0, Math.min(sprite.frames - 1, frameIdx));
  const fw = surface.frameW;
  const fh = surface.frameH;
  const cols = Math.max(1, surface.cols);
  const sx = (fi % cols) * fw;
  const sy = Math.floor(fi / cols) * fh;
  const strongFlash = Boolean(overlay.strongFlash);
  const armor = overlay.armor ?? 0;
  const invincibility = overlay.invincibility ?? 0;
  const simFrame = overlay.frame ?? 0;

  if ((!strongFlash && armor === 0 && invincibility === 0) || typeof document === 'undefined') {
    ctx.drawImage(
      surface.canvas,
      sx,
      sy,
      fw,
      fh,
      -offset[0] * scale,
      -offset[1] * scale,
      fw * scale,
      fh * scale,
    );
    return;
  }
  if (!flashScratchCanvas) {
    flashScratchCanvas = document.createElement('canvas');
    flashScratchCtx = flashScratchCanvas.getContext('2d');
  }
  if (!flashScratchCtx || fw <= 0 || fh <= 0) {
    ctx.drawImage(surface.canvas, sx, sy, fw, fh, -offset[0] * scale, -offset[1] * scale, fw * scale, fh * scale);
    return;
  }
  if (flashScratchCanvas.width !== fw || flashScratchCanvas.height !== fh) {
    flashScratchCanvas.width = fw;
    flashScratchCanvas.height = fh;
  }
  flashScratchCtx.save();
  flashScratchCtx.globalCompositeOperation = 'source-over';
  flashScratchCtx.clearRect(0, 0, fw, fh);
  flashScratchCtx.imageSmoothingEnabled = false;
  flashScratchCtx.drawImage(surface.canvas, sx, sy, fw, fh, 0, 0, fw, fh);

  flashScratchCtx.globalCompositeOperation = 'source-atop';
  if (armor > 0) {
    // ROA Super Armor / Soft Armor: translucent pale icy-white membrane film across sprite pixels
    const isSuper = armor >= 2;
    const pulse = 0.5 + 0.5 * Math.sin(simFrame * 0.28);
    const grad = flashScratchCtx.createLinearGradient(0, 0, fw, fh);
    if (isSuper) {
      const aEdge = 0.34 + pulse * 0.08;
      const aMid = 0.54 + pulse * 0.10;
      grad.addColorStop(0, `rgba(220, 242, 255, ${aEdge.toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(255, 255, 255, ${aMid.toFixed(3)})`);
      grad.addColorStop(1, `rgba(196, 232, 255, ${aEdge.toFixed(3)})`);
    } else {
      const aEdge = 0.22 + pulse * 0.06;
      const aMid = 0.36 + pulse * 0.08;
      grad.addColorStop(0, `rgba(205, 232, 255, ${aEdge.toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(242, 249, 255, ${aMid.toFixed(3)})`);
      grad.addColorStop(1, `rgba(186, 220, 250, ${aEdge.toFixed(3)})`);
    }
    flashScratchCtx.fillStyle = grad;
    flashScratchCtx.fillRect(0, 0, fw, fh);
  }
  if (invincibility > 0) {
    const pulse = 0.5 + 0.5 * Math.sin(simFrame * 0.65);
    if (invincibility === 1) {
      // ROA full invincibility: bright white translucent shimmer over sprite pixels
      flashScratchCtx.fillStyle = `rgba(255, 255, 255, ${(0.40 + pulse * 0.22).toFixed(3)})`;
    } else {
      // Projectile invincibility: cool sky-cyan tint
      flashScratchCtx.fillStyle = `rgba(125, 211, 252, ${(0.32 + pulse * 0.14).toFixed(3)})`;
    }
    flashScratchCtx.fillRect(0, 0, fw, fh);
  }
  if (strongFlash) {
    // ROA strong_flashing overlay: crisp golden-yellow tint clipped strictly to sprite pixels
    flashScratchCtx.fillStyle = 'rgba(255, 234, 52, 0.72)';
    flashScratchCtx.fillRect(0, 0, fw, fh);
  }
  flashScratchCtx.restore();

  const dx = -offset[0] * scale;
  const dy = -offset[1] * scale;
  const dw = fw * scale;
  const dh = fh * scale;

  // Draw a crisp 1px translucent pale-white membrane rim hugging the sprite silhouette when armored
  if (armor > 0) {
    if (!rimScratchCanvas) {
      rimScratchCanvas = document.createElement('canvas');
      rimScratchCtx = rimScratchCanvas.getContext('2d');
    }
    if (rimScratchCtx) {
      if (rimScratchCanvas.width !== fw || rimScratchCanvas.height !== fh) {
        rimScratchCanvas.width = fw;
        rimScratchCanvas.height = fh;
      }
      rimScratchCtx.save();
      rimScratchCtx.globalCompositeOperation = 'source-over';
      rimScratchCtx.clearRect(0, 0, fw, fh);
      rimScratchCtx.imageSmoothingEnabled = false;
      rimScratchCtx.drawImage(surface.canvas, sx, sy, fw, fh, 0, 0, fw, fh);
      rimScratchCtx.globalCompositeOperation = 'source-in';
      rimScratchCtx.fillStyle = armor >= 2 ? 'rgba(232, 247, 255, 0.78)' : 'rgba(208, 234, 255, 0.55)';
      rimScratchCtx.fillRect(0, 0, fw, fh);
      rimScratchCtx.restore();

      const rim = Math.max(1, scale * 0.75);
      ctx.save();
      ctx.globalAlpha = armor >= 2 ? 0.72 : 0.48;
      ctx.drawImage(rimScratchCanvas, 0, 0, fw, fh, dx - rim, dy, dw, dh);
      ctx.drawImage(rimScratchCanvas, 0, 0, fw, fh, dx + rim, dy, dw, dh);
      ctx.drawImage(rimScratchCanvas, 0, 0, fw, fh, dx, dy - rim, dw, dh);
      ctx.drawImage(rimScratchCanvas, 0, 0, fw, fh, dx, dy + rim, dw, dh);
      ctx.restore();
    }
  }

  ctx.save();
  if (invincibility === 1) {
    const pulse = 0.5 + 0.5 * Math.sin(simFrame * 0.65);
    ctx.globalAlpha = 0.70 + pulse * 0.16;
  }
  if (strongFlash) {
    ctx.shadowColor = 'rgba(255, 224, 48, 0.65)';
    ctx.shadowBlur = 10;
  } else if (invincibility === 1) {
    ctx.shadowColor = 'rgba(255, 255, 255, 0.78)';
    ctx.shadowBlur = 9;
  } else if (invincibility === 2) {
    ctx.shadowColor = 'rgba(56, 189, 248, 0.65)';
    ctx.shadowBlur = 6;
  } else if (armor > 0) {
    ctx.shadowColor = armor >= 2 ? 'rgba(220, 244, 255, 0.75)' : 'rgba(190, 225, 255, 0.5)';
    ctx.shadowBlur = armor >= 2 ? 7 : 4;
  }
  ctx.drawImage(flashScratchCanvas, 0, 0, fw, fh, dx, dy, dw, dh);
  ctx.restore();
}

function drawHitboxShape(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  shape: number,
): void {
  if (shape === 1) {
    ctx.beginPath();
    ctx.rect(x - w / 2, y - h / 2, w, h);
  } else if (shape === 2) {
    drawRoundedRectPath(ctx, x - w / 2, y - h / 2, w, h, Math.min(w, h) * 0.35);
  } else {
    ctx.beginPath();
    ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2);
  }
}

function drawKnockbackArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  hb: HitboxData,
  zoom: number,
): void {
  const isSakurai = hb.angle === 361;
  const angDeg = isSakurai ? 45 : hb.angle;
  const rad = (-angDeg * Math.PI) / 180;
  const len = Math.max(14, Math.min(36, 12 + hb.bkb * 2.1));
  const tx = x + Math.cos(rad) * len;
  const ty = y + Math.sin(rad) * len;

  ctx.save();
  ctx.strokeStyle = isSakurai ? '#fde68a' : '#ffffff';
  ctx.lineWidth = 1.6 / zoom;
  if (isSakurai) {
    ctx.setLineDash([3 / zoom, 2 / zoom]);
  }
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(tx, ty);
  ctx.stroke();

  ctx.setLineDash([]);
  const ah = 5;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx - Math.cos(rad - 0.5) * ah, ty - Math.sin(rad - 0.5) * ah);
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx - Math.cos(rad + 0.5) * ah, ty - Math.sin(rad + 0.5) * ah);
  ctx.stroke();

  // Origin dot
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, 1.8 / zoom, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function hitboxIntersectsRect(
  hx: number,
  hy: number,
  hw: number,
  hh: number,
  shape: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
): boolean {
  if (hw <= 0 || hh <= 0) return false;
  const rx = hw / 2;
  const ry = hh / 2;
  if (shape === 1 || shape === 2) {
    return hx + rx >= left && hx - rx <= right && hy + ry >= top && hy - ry <= bottom;
  }
  const closestX = Math.max(left, Math.min(hx, right));
  const closestY = Math.max(top, Math.min(hy, bottom));
  const dx = closestX - hx;
  const dy = closestY - hy;
  return (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1;
}

function getPreviewDynamicHitbox(
  move: MoveData,
  opts: StageRenderOptions,
  frame: number,
): HitboxData | null {
  const preview = (h: HitboxData) => {
    if(move.scene?.cards?.some(c=>c.index===h.index && c.sourcePlayer) ||
      move.scene?.melee.some(row=>row.some(c=>c.index===h.index))) return null;
    if (!h.projectile) return h;
    const path=computeProjectileFullPath(h,480);
    return {...h,...path[frame%path.length]};
  };
  if (opts.hoveredHitboxIndex !== null) {
    const hovered = move.hitboxes.find(
      (h) => h.index === opts.hoveredHitboxIndex && h.dynamicOnly,
    );
    if (hovered && !move.scene?.shots.some(s=>s.hitbox.index===hovered.index)) return preview(hovered);
  }
  if (opts.selectedHitboxIndex !== null) {
    const selected = move.hitboxes.find(
      (h) => h.index === opts.selectedHitboxIndex && h.dynamicOnly,
    );
    if (selected && !move.scene?.shots.some(s=>s.hitbox.index===selected.index)) return preview(selected);
  }
  return null;
}

/** Returns indices of active hitboxes intersecting the reference dummy on the current frame. */
export function getHitboxesHittingDummy(
  move: MoveData | null,
  frame: number,
  opts: StageRenderOptions,
): number[] {
  if (!move || !opts.showDummy) return [];
  const { w, h } = getDummyDimensions(opts.dummyPreset, opts.dummyPose);
  const left = opts.dummyX - w / 2;
  const right = opts.dummyX + w / 2;
  const top = opts.dummyY - h;
  const bottom = opts.dummyY;

  const flip = opts.flip ? -1 : 1;
  const sim = getSimulatedOffset(move, frame, opts.simMove, opts.whiffMode, opts);
  const hits: number[] = [];

  if (opts.showHitbox) {
    const melee = getActiveMeleeHitboxes(move, frame, opts.whiffMode);
    for (const hb of melee) {
      const hx = (sim.dx + hb.x) * flip;
      const hy = sim.dy + hb.y;
      if (hitboxIntersectsRect(hx, hy, hb.w, hb.h, hb.shape, left, top, right, bottom)) {
        hits.push(hb.index);
      }
    }
    if (opts.showProjectile) {
      const projs = getActiveProjectiles(move, frame, opts.whiffMode);
      for (const p of projs) {
        const px = (sim.dx + p.x) * flip;
        const py = sim.dy + p.y;
        if (
          hitboxIntersectsRect(px, py, p.hitbox.w, p.hitbox.h, p.hitbox.shape, left, top, right, bottom)
        ) {
          if (!hits.includes(p.hitbox.index)) hits.push(p.hitbox.index);
        }
      }
    }
    const dynHb = getPreviewDynamicHitbox(move, opts, frame);
    if (dynHb && dynHb.w > 0 && dynHb.h > 0) {
      const hx = (sim.dx + dynHb.x) * flip;
      const hy = sim.dy + dynHb.y;
      if (hitboxIntersectsRect(hx, hy, dynHb.w, dynHb.h, dynHb.shape, left, top, right, bottom)) {
        if (!hits.includes(dynHb.index)) hits.push(dynHb.index);
      }
    }
  }
  return hits;
}

function drawReferenceDummy(
  ctx: CanvasRenderingContext2D,
  originX: number,
  originY: number,
  z: number,
  opts: StageRenderOptions,
  hittingHbIndices: number[],
): void {
  const { w, h, preset } = getDummyDimensions(opts.dummyPreset, opts.dummyPose);
  const isHit = hittingHbIndices.length > 0;
  const isCrouch = opts.dummyPose === 'crouch';

  const left = opts.dummyX - w / 2;
  const right = opts.dummyX + w / 2;
  const top = opts.dummyY - h;
  const bottom = opts.dummyY;

  const strokeColor = isHit ? '#fb7185' : preset.accent;
  const fillColor = isHit ? 'rgba(244, 63, 94, 0.24)' : 'rgba(251, 146, 60, 0.13)';

  ctx.save();
  ctx.translate(originX, originY);
  ctx.scale(z, z);

  // Subtle horizontal height-comparison guide line across to character center X=0
  const guideMinX = Math.min(0, left) - 14;
  const guideMaxX = Math.max(0, right) + 14;
  ctx.save();
  ctx.strokeStyle = isHit ? 'rgba(251, 113, 133, 0.45)' : 'rgba(251, 191, 36, 0.34)';
  ctx.lineWidth = 1 / z;
  ctx.setLineDash([4 / z, 4 / z]);
  ctx.beginPath();
  ctx.moveTo(guideMinX, top);
  ctx.lineTo(guideMaxX, top);
  ctx.stroke();
  ctx.restore();

  // Vertical drop line when airborne
  if (Math.abs(opts.dummyY) > 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.38)';
    ctx.lineWidth = 1 / z;
    ctx.setLineDash([2 / z, 3 / z]);
    ctx.beginPath();
    ctx.moveTo(opts.dummyX, bottom);
    ctx.lineTo(opts.dummyX, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Hurtbox proportion rectangle (exact official world-pixel W x H)
  ctx.save();
  ctx.fillStyle = fillColor;
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = (isHit ? 2.2 : 1.5) / z;
  if (isHit) {
    ctx.shadowColor = 'rgba(244, 63, 94, 0.55)';
    ctx.shadowBlur = 10;
  } else {
    ctx.setLineDash([5 / z, 3 / z]);
  }
  ctx.fillRect(left, top, w, h);
  ctx.strokeRect(left, top, w, h);
  ctx.restore();

  // Minimalist geometric scarecrow / training dummy figure inside the box
  ctx.save();
  ctx.strokeStyle = isHit ? 'rgba(255, 228, 230, 0.75)' : 'rgba(248, 250, 252, 0.46)';
  ctx.fillStyle = isHit ? 'rgba(251, 113, 133, 0.32)' : 'rgba(251, 146, 60, 0.20)';
  ctx.lineWidth = 1.4 / z;
  ctx.lineCap = 'round';

  const headR = Math.max(4, Math.min(w * 0.21, h * (isCrouch ? 0.22 : 0.155)));
  const headY = top + headR + h * 0.08;
  const shoulderY = headY + headR + h * 0.09;
  const armHalf = Math.min(w * 0.40, isCrouch ? w * 0.42 : w * 0.38);

  // Center post
  ctx.beginPath();
  ctx.moveTo(opts.dummyX, bottom - 1);
  ctx.lineTo(opts.dummyX, headY + headR);
  ctx.stroke();

  // Crossbar arms
  ctx.beginPath();
  ctx.moveTo(opts.dummyX - armHalf, shoulderY);
  ctx.lineTo(opts.dummyX + armHalf, shoulderY);
  ctx.stroke();

  // Torso block
  const torsoTop = shoulderY;
  const torsoBot = bottom - h * 0.22;
  const torsoHalf = Math.max(4, w * 0.16);
  if (torsoBot > torsoTop + 3) {
    ctx.beginPath();
    ctx.moveTo(opts.dummyX - torsoHalf, torsoTop);
    ctx.lineTo(opts.dummyX + torsoHalf, torsoTop);
    ctx.lineTo(opts.dummyX + torsoHalf * 0.78, torsoBot);
    ctx.lineTo(opts.dummyX - torsoHalf * 0.78, torsoBot);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Head
  ctx.beginPath();
  ctx.arc(opts.dummyX, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Base stand tick
  ctx.beginPath();
  ctx.moveTo(opts.dummyX - 6, bottom);
  ctx.lineTo(opts.dummyX + 6, bottom);
  ctx.stroke();
  ctx.restore();

  // Crisp unscaled dimension & HIT badge above dummy
  ctx.save();
  ctx.translate(opts.dummyX, top);
  ctx.scale(1 / z, 1 / z);
  ctx.font = '600 10px "JetBrains Mono", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const poseTag = isCrouch ? ' crouch' : '';
  const dimLabel = `${preset.shortEn} · ${w}×${h}${poseTag}`;
  const labelW = Math.max(106, ctx.measureText(dimLabel).width + 12);
  drawRoundedRectPath(ctx, -labelW / 2, -20, labelW, 15, 4);
  ctx.fillStyle = 'rgba(9, 11, 16, 0.84)';
  ctx.fill();
  ctx.strokeStyle = isHit ? 'rgba(251, 113, 133, 0.7)' : 'rgba(251, 146, 60, 0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = isHit ? '#fda4af' : preset.accent;
  ctx.fillText(dimLabel, 0, -12.5);

  if (isHit) {
    const hitText = `HIT! ${hittingHbIndices.map((i) => `#${i}`).join(' ')}`;
    const hitW = Math.max(54, ctx.measureText(hitText).width + 12);
    drawRoundedRectPath(ctx, -hitW / 2, -39, hitW, 16, 4);
    ctx.fillStyle = 'rgba(225, 29, 72, 0.92)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(hitText, 0, -31);
  }
  ctx.restore();

  ctx.restore();
}

/** Hit-tests whether a stage-world cursor coordinate lies inside the reference dummy box. */
export function hitTestReferenceDummy(
  opts: StageRenderOptions,
  worldX: number,
  worldY: number,
): boolean {
  if (!opts.showDummy) return false;
  const { w, h } = getDummyDimensions(opts.dummyPreset, opts.dummyPose);
  const pad = 4 / Math.max(1, opts.zoom);
  return (
    worldX >= opts.dummyX - w / 2 - pad &&
    worldX <= opts.dummyX + w / 2 + pad &&
    worldY >= opts.dummyY - h - pad &&
    worldY <= opts.dummyY + pad
  );
}

export function resolveShowFloor(
  move: MoveData | null,
  opts: Pick<StageRenderOptions, 'floor'>,
): boolean {
  if (move?.scene) return !!move.scene.floor;
  return opts.floor ?? true;
}

export function resolveVisualFloorBounds(
  move: MoveData | null,
  opts: Pick<StageRenderOptions, 'floorLeft' | 'floorRight' | 'flip'>,
): { left: number; right: number; simLeft: number; simRight: number } {
  const rawL = move?.scene?.floorLeft ?? opts.floorLeft ?? DEFAULT_FLOOR_LEFT;
  const rawR = move?.scene?.floorRight ?? opts.floorRight ?? DEFAULT_FLOOR_RIGHT;
  const simLeft = Math.min(rawL, rawR);
  const simRight = Math.max(rawL, rawR);
  return opts.flip
    ? { left: -simRight, right: -simLeft, simLeft, simRight }
    : { left: simLeft, right: simRight, simLeft, simRight };
}

export function hitTestStageWall(
  opts: Pick<StageRenderOptions, 'showWall' | 'wallX' | 'wallY' | 'wallW' | 'wallH' | 'zoom'>,
  worldX: number,
  worldY: number,
): boolean {
  if (!opts.showWall) return false;
  const pad = 4 / Math.max(0.75, opts.zoom);
  return (
    worldX >= opts.wallX - opts.wallW / 2 - pad &&
    worldX <= opts.wallX + opts.wallW / 2 + pad &&
    worldY >= opts.wallY - opts.wallH / 2 - pad &&
    worldY <= opts.wallY + opts.wallH / 2 + pad
  );
}

function drawStageWall(
  ctx: CanvasRenderingContext2D,
  originX: number,
  originY: number,
  z: number,
  opts: Pick<StageRenderOptions, 'wallX' | 'wallY' | 'wallW' | 'wallH' | 'flip'>,
): void {
  const left = opts.wallX - opts.wallW / 2;
  const top = opts.wallY - opts.wallH / 2;
  const w = opts.wallW;
  const h = opts.wallH;

  ctx.save();
  ctx.translate(originX, originY);
  ctx.scale(z, z);

  // Solid block body
  ctx.fillStyle = 'rgba(99, 102, 241, 0.22)';
  ctx.fillRect(left, top, w, h);

  // Subtle diagonal hatch inside wall block
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, w, h);
  ctx.clip();
  ctx.strokeStyle = 'rgba(129, 140, 248, 0.22)';
  ctx.lineWidth = 1 / z;
  const step = 12;
  for (let d = -h; d <= w + h; d += step) {
    ctx.beginPath();
    ctx.moveTo(left + d, top);
    ctx.lineTo(left + d - h, top + h);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp wall outline
  ctx.strokeStyle = '#818cf8';
  ctx.lineWidth = 1.6 / z;
  ctx.strokeRect(left, top, w, h);

  // Unscaled label above wall
  ctx.save();
  ctx.translate(opts.wallX, top);
  ctx.scale(1 / z, 1 / z);
  ctx.font = '600 10px "JetBrains Mono", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const simX = Math.round(opts.flip ? -opts.wallX : opts.wallX);
  const label = `WALL · (${simX >= 0 ? '+' : ''}${simX}, ${Math.round(opts.wallY)})`;
  const lw = Math.max(88, ctx.measureText(label).width + 12);
  drawRoundedRectPath(ctx, -lw / 2, -19, lw, 15, 4);
  ctx.fillStyle = 'rgba(9, 11, 16, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(129, 140, 248, 0.65)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#c7d2fe';
  ctx.fillText(label, 0, -11.5);
  ctx.restore();

  ctx.restore();
}

export function hitTestFloorPlatform(
  move: MoveData | null,
  opts: Pick<StageRenderOptions, 'floor' | 'floorLeft' | 'floorRight' | 'flip' | 'zoom'>,
  worldX: number,
  worldY: number,
): 'left' | 'right' | 'body' | null {
  if (!resolveShowFloor(move, opts)) return null;
  const { left, right } = resolveVisualFloorBounds(move, opts);
  const z = Math.max(0.75, opts.zoom);
  const edgePadX = 8 / z;
  const padY = 5 / z;
  if (worldY < -padY || worldY > FLOOR_THICKNESS + padY) return null;
  if (Math.abs(worldX - left) <= edgePadX) return 'left';
  if (Math.abs(worldX - right) <= edgePadX) return 'right';
  if (worldX > left && worldX < right && worldY >= 0 && worldY <= FLOOR_THICKNESS) return 'body';
  return null;
}

function drawStageFloor(
  ctx: CanvasRenderingContext2D,
  originX: number,
  originY: number,
  z: number,
  left: number,
  right: number,
  simLeft: number,
  simRight: number,
): void {
  const w = right - left;
  if (w <= 0) return;
  const h = FLOOR_THICKNESS;

  ctx.save();
  ctx.translate(originX, originY);
  ctx.scale(z, z);

  // Colored solid platform body with subtle rounded bottom corners
  const r = Math.min(4 / z, w / 4, h / 4);
  const tracePlatformPath = () => {
    ctx.beginPath();
    ctx.moveTo(left, 0);
    ctx.lineTo(right, 0);
    ctx.lineTo(right, h - r);
    ctx.arcTo(right, h, right - r, h, r);
    ctx.lineTo(left + r, h);
    ctx.arcTo(left, h, left, h - r, r);
    ctx.closePath();
  };

  tracePlatformPath();
  const fillGrad = ctx.createLinearGradient(0, 0, 0, h);
  fillGrad.addColorStop(0, 'rgba(16, 185, 129, 0.13)');
  fillGrad.addColorStop(0.32, 'rgba(16, 185, 129, 0.06)');
  fillGrad.addColorStop(1, 'rgba(15, 23, 42, 0.22)');
  ctx.fillStyle = fillGrad;
  ctx.fill();

  // Diagonal terrain hatching clipped strictly inside the platform block
  ctx.save();
  tracePlatformPath();
  ctx.clip();
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.09)';
  ctx.lineWidth = 1 / z;
  const hatchStep = 12;
  ctx.beginPath();
  for (let x = left - h; x <= right; x += hatchStep) {
    ctx.moveTo(x, h);
    ctx.lineTo(x + h, 0);
  }
  ctx.stroke();
  ctx.restore();

  // Bottom & side borders (re-trace platform outline because restore() does not restore path)
  tracePlatformPath();
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.36)';
  ctx.lineWidth = 1.4 / z;
  ctx.stroke();

  // Crisp top walkable surface bar (Y = 0)
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.78)';
  ctx.lineWidth = 2.0 / z;
  ctx.beginPath();
  ctx.moveTo(left, 0);
  ctx.lineTo(right, 0);
  ctx.stroke();

  // Left & right ledge accent bars + resize grip ticks
  const gripInset = Math.min(5 / z, w * 0.12);
  const gripTop = h * 0.28;
  const gripBot = h * 0.72;
  ctx.strokeStyle = 'rgba(167, 243, 208, 0.52)';
  ctx.lineWidth = 1.5 / z;
  ctx.beginPath();
  ctx.moveTo(left, 0);
  ctx.lineTo(left, h);
  ctx.moveTo(right, 0);
  ctx.lineTo(right, h);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(167, 243, 208, 0.30)';
  ctx.lineWidth = 1.0 / z;
  ctx.beginPath();
  ctx.moveTo(left + gripInset, gripTop);
  ctx.lineTo(left + gripInset, gripBot);
  ctx.moveTo(right - gripInset, gripTop);
  ctx.lineTo(right - gripInset, gripBot);
  ctx.stroke();

  // Crisp unscaled width/bounds label centered inside the floor block
  const screenW = w * z;
  if (screenW >= 48) {
    ctx.save();
    ctx.translate((left + right) / 2, h / 2);
    ctx.scale(1 / z, 1 / z);
    ctx.font = '600 10px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fmt = (n: number) => (n > 0 ? '+' + Math.round(n) : String(Math.round(n)));
    const label = screenW >= 180
      ? `GROUND · ${Math.round(w)}px  [${fmt(simLeft)} ~ ${fmt(simRight)}]`
      : `${Math.round(w)}px`;
    const pillW = ctx.measureText(label).width + 12;
    drawRoundedRectPath(ctx, -pillW / 2, -8, pillW, 16, 4);
    ctx.fillStyle = 'rgba(9, 11, 16, 0.42)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.26)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = 'rgba(110, 231, 183, 0.78)';
    ctx.fillText(label, 0, 0.5);
    ctx.restore();
  }

  ctx.restore();
}

/** Resolves the active sprite & hurtbox for a move (default, AG_AIR_SPRITE, or script alt sprite). */
export function resolveActiveMoveVisuals(
  move: MoveData,
  opts: Pick<StageRenderOptions, 'useAirSprite' | 'activeAltSpriteId' | 'staticOnly' | 'floor'>,
): {
  sprite: SpriteAsset | null;
  spriteOffset: [number, number] | null;
  hurtboxSprite: SpriteAsset | null;
  hurtboxOffset: [number, number] | null;
  usesCustomHurtbox: boolean;
  activeVariantLabel: string | null;
} {
  if (opts.activeAltSpriteId && move.altSprites?.length) {
    const found = move.altSprites.find((v) => v.id === opts.activeAltSpriteId);
    if (found) {
      return {
        sprite: found.sprite,
        spriteOffset: found.spriteOffset,
        hurtboxSprite: found.hurtboxSprite ?? move.hurtboxSprite,
        hurtboxOffset: found.hurtboxSprite ? (found.hurtboxOffset ?? null) : move.hurtboxOffset,
        usesCustomHurtbox: Boolean(found.hurtboxSprite),
        activeVariantLabel: found.kind === 'air' ? 'air' : found.label,
      };
    }
  }
  if ((opts.useAirSprite || (!opts.staticOnly && opts.floor === false)) && move.airSprite) {
    return {
      sprite: move.airSprite,
      spriteOffset: move.airSpriteOffset,
      hurtboxSprite: move.airHurtboxSprite ?? move.hurtboxSprite,
      hurtboxOffset: move.airHurtboxSprite ? (move.airHurtboxOffset ?? null) : move.hurtboxOffset,
      usesCustomHurtbox: Boolean(move.airHurtboxSprite),
      activeVariantLabel: 'air',
    };
  }
  return {
    sprite: move.sprite,
    spriteOffset: move.spriteOffset,
    hurtboxSprite: move.hurtboxSprite,
    hurtboxOffset: move.hurtboxOffset,
    usesCustomHurtbox: false,
    activeVariantLabel: null,
  };
}

export function renderStage(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  mod: RoAMod | null,
  move: MoveData | null,
  frame: number,
  opts: StageRenderOptions,
  surfaceCache: SpriteSurfaceCache,
  onSpriteReady?: () => void,
): void {
  // 1. Studio background with subtle radial depth
  ctx.clearRect(0, 0, width, height);
  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    20,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.75,
  );
  bgGrad.addColorStop(0, '#131722');
  bgGrad.addColorStop(1, '#090b10');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const z = opts.zoom;
  const originX = width / 2 + opts.panX;
  const originY = height / 2 + opts.panY;

  const showFloor = resolveShowFloor(move, opts);

  // 2. Pixel Ruler Grid
  if (opts.showGrid) {
    const step = 20;
    const major = 50;
    const minWX = Math.floor(-originX / z / step) * step;
    const maxWX = Math.ceil((width - originX) / z / step) * step;
    const minWY = Math.floor(-originY / z / step) * step;
    const maxWY = Math.ceil((height - originY) / z / step) * step;

    ctx.lineWidth = 1;
    for (let gx = minWX; gx <= maxWX; gx += step) {
      const sx = Math.round(originX + gx * z) + 0.5;
      ctx.strokeStyle = gx === 0 ? 'rgba(148, 163, 184, 0.30)' : 'rgba(148, 163, 184, 0.05)';
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.stroke();
    }
    for (let gy = minWY; gy <= maxWY; gy += step) {
      const sy = Math.round(originY + gy * z) + 0.5;
      ctx.strokeStyle = gy === 0 ? 'rgba(226, 232, 240, 0.45)' : 'rgba(148, 163, 184, 0.05)';
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
      ctx.stroke();
    }

    // Major 50px ruler ticks & coordinates
    ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
    ctx.font = '10px "JetBrains Mono", Consolas, monospace';
    for (let gx = Math.floor(minWX / major) * major; gx <= maxWX; gx += major) {
      if (gx === 0) continue;
      const sx = Math.round(originX + gx * z) + 0.5;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.13)';
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
      ctx.stroke();
      ctx.fillText((gx > 0 ? '+' : '') + gx, sx + 3, originY + 13);
    }
    for (let gy = Math.floor(minWY / major) * major; gy <= maxWY; gy += major) {
      if (gy === 0) continue;
      const sy = Math.round(originY + gy * z) + 0.5;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.13)';
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
      ctx.stroke();
      ctx.fillText(String(gy), originX + 4, sy - 3);
    }
  }

  // Faint horizontal Y=0 ruler axis across the viewport
  ctx.save();
  ctx.setLineDash([4, 6]);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, originY);
  ctx.lineTo(width, originY);
  ctx.stroke();
  ctx.restore();

  // Finite colored stage floor block when floor is enabled
  if (showFloor) {
    const bounds = resolveVisualFloorBounds(move, opts);
    drawStageFloor(ctx, originX, originY, z, bounds.left, bounds.right, bounds.simLeft, bounds.simRight);
  }
  if (opts.showWall) {
    drawStageWall(ctx, originX, originY, z, opts);
  }

  if (!mod || !move) {
    if (opts.showDummy) {
      drawReferenceDummy(ctx, originX, originY, z, opts, []);
    }
    return;
  }

  const dummyHits = opts.showDummy ? getHitboxesHittingDummy(move, frame, opts) : [];

  const flip = opts.flip ? -1 : 1;
  const sim = getSimulatedOffset(move, frame, opts.simMove, opts.whiffMode, opts);
  const drawOriginX = originX + sim.dx * flip * z;
  const drawOriginY = originY + sim.dy * z;
  const sprFrameIdx = getSpriteFrameIndex(move, frame, opts.whiffMode);

  ctx.save();
  ctx.translate(drawOriginX, drawOriginY);
  ctx.scale(flip * z, z);
  ctx.imageSmoothingEnabled = false;

  if (opts.simMove && move.scene && move.scene.focus!=='extra') {
    ctx.save();
    ctx.translate(-sim.dx,-sim.dy);
    ctx.strokeStyle='#fbbf24';
    ctx.lineWidth=1.6/z;
    ctx.setLineDash([5/z,3/z]);
    ctx.beginPath();
    ctx.moveTo(0,0);
    for(const p of move.scene.positions) ctx.lineTo(p.dx,p.dy);
    ctx.stroke();
    ctx.fillStyle='#fbbf24';
    const end=move.scene.positions.at(-1);
    if(end) for(const p of [{dx:0,dy:0},end]) {
      ctx.beginPath();
      ctx.arc(p.dx,p.dy,3/z,0,Math.PI*2);
      ctx.fill();
    }
    ctx.restore();
  }
  // 3. Character Sprite & Pre/Post/Article/VFX Layers
  const pose = getPoseAtFrame(move, frame);
  const visuals = resolveActiveMoveVisuals(pose, opts);
  const activeSprite = visuals.sprite;
  const activeSpriteOffset = visuals.spriteOffset;
  const frameLayers = move.scene?.layers[frame] ?? [];
  const gmlColorToCss = (bgr: number) => {
    const r = bgr & 0xff;
    const g = (bgr >> 8) & 0xff;
    const b = (bgr >> 16) & 0xff;
    return `rgb(${r},${g},${b})`;
  };

  const drawSceneLayer = (layer: (typeof frameLayers)[number]) => {
    const surface = surfaceCache.getSurfaceSync(
      layer.sprite,
      {
        colorData: mod.colorData,
        paletteIndex: opts.paletteIndex,
        rawMask: opts.rawMask,
        applyPalette: layer.applyPalette ?? true,
      },
      onSpriteReady,
    );
    if (!surface) return;
    const sx = layer.scaleX ?? mod.drawScale;
    const sy = layer.scaleY ?? mod.drawScale;
    ctx.save();
    ctx.translate(layer.x - sim.dx, layer.y - sim.dy);
    if (layer.angle) ctx.rotate((-layer.angle * Math.PI) / 180);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    if (layer.additive) ctx.globalCompositeOperation = 'lighter';
    if (layer.alpha !== undefined && layer.alpha < 1) ctx.globalAlpha *= Math.max(0, layer.alpha);

    const hasColorEffect = layer.fogColor !== undefined || (layer.tint !== undefined && layer.tint !== 0xffffff);
    const fi = Math.max(0, Math.min(layer.sprite.frames - 1, layer.index));
    const fw = surface.frameW;
    const fh = surface.frameH;
    const cols = Math.max(1, surface.cols);
    const baseSx = (fi % cols) * fw;
    const baseSy = Math.floor(fi / cols) * fh;

    let srcX = baseSx, srcY = baseSy, srcW = fw, srcH = fh;
    let dstX = -(layer.offset ?? [layer.sprite.frameW / 2, layer.sprite.frameH])[0];
    let dstY = -(layer.offset ?? [layer.sprite.frameW / 2, layer.sprite.frameH])[1];
    if (layer.crop) {
      const cLeft = Math.max(0, Math.min(fw, layer.crop.left));
      const cTop = Math.max(0, Math.min(fh, layer.crop.top));
      srcX = baseSx + cLeft;
      srcY = baseSy + cTop;
      srcW = Math.max(0, Math.min(fw - cLeft, layer.crop.width));
      srcH = Math.max(0, Math.min(fh - cTop, layer.crop.height));
      dstX = 0;
      dstY = 0;
    }

    if (srcW > 0 && srcH > 0) {
      if (hasColorEffect && typeof document !== 'undefined') {
        if (!flashScratchCanvas) {
          flashScratchCanvas = document.createElement('canvas');
          flashScratchCtx = flashScratchCanvas.getContext('2d');
        }
        if (flashScratchCtx) {
          const sw = Math.ceil(srcW), sh = Math.ceil(srcH);
          if (flashScratchCanvas.width < sw || flashScratchCanvas.height < sh) {
            flashScratchCanvas.width = Math.max(flashScratchCanvas.width, sw);
            flashScratchCanvas.height = Math.max(flashScratchCanvas.height, sh);
          }
          flashScratchCtx.save();
          flashScratchCtx.globalCompositeOperation = 'source-over';
          flashScratchCtx.clearRect(0, 0, sw, sh);
          flashScratchCtx.imageSmoothingEnabled = false;
          flashScratchCtx.drawImage(surface.canvas, srcX, srcY, srcW, srcH, 0, 0, srcW, srcH);
          if (layer.fogColor !== undefined) {
            flashScratchCtx.globalCompositeOperation = 'source-in';
            flashScratchCtx.fillStyle = gmlColorToCss(layer.fogColor);
            flashScratchCtx.fillRect(0, 0, sw, sh);
          } else if (layer.tint !== undefined) {
            flashScratchCtx.globalCompositeOperation = 'multiply';
            flashScratchCtx.fillStyle = gmlColorToCss(layer.tint);
            flashScratchCtx.fillRect(0, 0, sw, sh);
            flashScratchCtx.globalCompositeOperation = 'destination-in';
            flashScratchCtx.drawImage(surface.canvas, srcX, srcY, srcW, srcH, 0, 0, srcW, srcH);
          }
          flashScratchCtx.restore();
          ctx.drawImage(flashScratchCanvas, 0, 0, srcW, srcH, dstX, dstY, srcW, srcH);
        } else {
          ctx.drawImage(surface.canvas, srcX, srcY, srcW, srcH, dstX, dstY, srcW, srcH);
        }
      } else {
        ctx.drawImage(surface.canvas, srcX, srcY, srcW, srcH, dstX, dstY, srcW, srcH);
      }
    }
    ctx.restore();
  };

  const framePrimitives = move.scene?.primitives?.[frame] ?? [];
  const drawPrimitive = (p: (typeof framePrimitives)[number]) => {
    ctx.save();
    if (p.additive) ctx.globalCompositeOperation = 'lighter';
    if (p.alpha < 1) ctx.globalAlpha *= Math.max(0, p.alpha);
    const col = gmlColorToCss(p.color);
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    if (p.kind === 'line') {
      ctx.lineWidth = p.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x1 - sim.dx, p.y1 - sim.dy);
      ctx.lineTo(p.x2 - sim.dx, p.y2 - sim.dy);
      ctx.stroke();
    } else if (p.kind === 'circle') {
      ctx.beginPath();
      ctx.arc(p.x - sim.dx, p.y - sim.dy, p.r, 0, Math.PI * 2);
      if (p.outline) { ctx.lineWidth = 1.5; ctx.stroke(); }
      else ctx.fill();
    } else if (p.kind === 'rect') {
      const rx = Math.min(p.x1, p.x2) - sim.dx;
      const ry = Math.min(p.y1, p.y2) - sim.dy;
      const rw = Math.abs(p.x2 - p.x1);
      const rh = Math.abs(p.y2 - p.y1);
      if (p.outline) { ctx.lineWidth = 1.5; ctx.strokeRect(rx, ry, rw, rh); }
      else ctx.fillRect(rx, ry, rw, rh);
    } else if (p.kind === 'triangle') {
      ctx.beginPath();
      ctx.moveTo(p.x1 - sim.dx, p.y1 - sim.dy);
      ctx.lineTo(p.x2 - sim.dx, p.y2 - sim.dy);
      ctx.lineTo(p.x3 - sim.dx, p.y3 - sim.dy);
      ctx.closePath();
      if (p.outline) { ctx.lineWidth = 1.5; ctx.stroke(); }
      else ctx.fill();
    }
    ctx.restore();
  };

  if (opts.showSprite) {
    for (const p of framePrimitives) {
      if (p.behind) drawPrimitive(p);
    }
    for (const layer of frameLayers) {
      if (layer.behind) drawSceneLayer(layer);
    }
  }

  if (opts.showSprite && activeSprite && move.scene?.focus !== 'extra') {
    const sprSurface = surfaceCache.getSurfaceSync(
      activeSprite,
      {
        colorData: mod.colorData,
        paletteIndex: opts.paletteIndex,
        rawMask: opts.rawMask,
        applyPalette: true,
      },
      onSpriteReady,
    );
    if (sprSurface) {
      const off = activeSpriteOffset ?? [activeSprite.frameW / 2, activeSprite.frameH * 0.75];
      const strongFlash = Boolean(move.scene?.strongFlashing?.[frame]);
      const winInv = getWindowAtFrame(move, frame, opts.whiffMode)?.invincibility ?? 0;
      const armor =
        move.scene?.armorState?.[frame] ??
        (winInv === 3 ? 2 : winInv === 4 ? 1 : 0);
      const invincibility =
        move.scene?.invincibilityState?.[frame] ??
        (winInv === 1 ? 1 : winInv === 2 ? 2 : 0);
      drawSpriteFrame(ctx, sprSurface, activeSprite, sprFrameIdx, off, mod.drawScale, {
        strongFlash,
        armor,
        invincibility,
        frame,
      });
    }
  }

  if (opts.showSprite) {
    for (const layer of frameLayers) {
      if (!layer.behind) drawSceneLayer(layer);
    }
    for (const p of framePrimitives) {
      if (!p.behind) drawPrimitive(p);
    }
  }

  // 4. Hurtbox overlay — drawn ON TOP of character sprite at 1x world scale so it is always visible!
  const activeHurtboxSpr = visuals.hurtboxSprite;
  const activeHurtboxOff = visuals.hurtboxOffset;

  if (opts.showHurtbox && move.scene?.focus!=='extra') {
    if (activeHurtboxSpr) {
      const hurtSurface = surfaceCache.getSurfaceSync(
        activeHurtboxSpr,
        { colorData: null, paletteIndex: 0, rawMask: true, applyPalette: false },
        onSpriteReady,
      );
      if (hurtSurface) {
        const off = activeHurtboxOff ?? [activeHurtboxSpr.frameW / 2, activeHurtboxSpr.frameH];
        const hFrame = pose.hurtboxIsFallback && !visuals.usesCustomHurtbox ? 0 : sprFrameIdx;
        ctx.save();
        ctx.globalAlpha = opts.showSprite ? 0.45 : 0.78;
        drawSpriteFrame(ctx, hurtSurface, activeHurtboxSpr, hFrame, off, 1);
        ctx.restore();
      }
    } else if (pose.builtinHurtbox) {
      const { w, h } = pose.builtinHurtbox;
      ctx.save();
      ctx.fillStyle = opts.showSprite ? 'rgba(0, 255, 85, 0.34)' : 'rgba(0, 255, 85, 0.56)';
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.5 / z;
      ctx.fillRect(-w / 2, -h, w, h);
      ctx.strokeRect(-w / 2, -h, w, h);
      ctx.restore();
    }
  }

  // 4.5 Scale Reference Dummy (drawn cleanly in stage-world coordinates right above sprite, below hitboxes)
  if (opts.showDummy) {
    ctx.restore();
    drawReferenceDummy(ctx, originX, originY, z, opts, dummyHits);
    ctx.save();
    ctx.translate(drawOriginX, drawOriginY);
    ctx.scale(flip * z, z);
    ctx.imageSmoothingEnabled = false;
  }

  // 5. Projectile trajectories & active projectiles
  if (opts.showProjectile && move.hasProjectile) {
    // Draw clear trajectory preview for all projectile hitboxes on this move
    const paths: { x: number; y: number }[][] = move.scene ? move.scene.shots.map(s=>s.points)
      : move.hitboxes.filter(h=>h.type===2 && h.projectile).map(h=>computeProjectileFullPath(h,65));
    const manual = move.hitboxes.find(h=>h.dynamicOnly && h.projectile &&
      h.index===(opts.hoveredHitboxIndex??opts.selectedHitboxIndex));
    if(move.scene && manual && !move.scene.shots.some(s=>s.hitbox.index===manual.index))
      paths.push(computeProjectileFullPath(manual,480).map(p=>({x:p.x+sim.dx,y:p.y+sim.dy})));
    for (const path of paths) {
      if (path.length >= 2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.58)';
        ctx.lineWidth = 1.8 / z;
        ctx.setLineDash([4 / z, 4 / z]);
        ctx.beginPath();
        ctx.moveTo(path[0].x-(move.scene?sim.dx:0), path[0].y-(move.scene?sim.dy:0));
        for (let i = 1; i < path.length; i++) {
          ctx.lineTo(path[i].x-(move.scene?sim.dx:0), path[i].y-(move.scene?sim.dy:0));
        }
        ctx.stroke();
        ctx.setLineDash([]);
        // Draw crisp frame-tick markers every 5 frames along flight path
        ctx.fillStyle = 'rgba(34, 211, 238, 0.78)';
        for (let i = 0; i < path.length; i += 5) {
          ctx.beginPath();
          ctx.arc(path[i].x, path[i].y, 2.2 / z, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Draw currently active projectile instances
    const activeProjs = getActiveProjectiles(move, frame, opts.whiffMode);
    for (const proj of activeProjs) {
      const hb = proj.hitbox;
      // Draw projectile sprite if available
      if (hb.projectile?.sprite) {
        const pSurf = surfaceCache.getSurfaceSync(
          hb.projectile.sprite,
          {
            colorData: mod.colorData,
            paletteIndex: opts.paletteIndex,
            rawMask: opts.rawMask,
            applyPalette: true,
          },
          onSpriteReady,
        );
        if (pSurf) {
          const pOff = hb.projectile.spriteOffset ?? [
            hb.projectile.sprite.frameW / 2,
            hb.projectile.sprite.frameH / 2,
          ];
          ctx.save();
          ctx.translate(proj.x, proj.y);
          // GML's positive angles turn counterclockwise. Rotate the artwork
          // around its configured origin independently of knockback and collision.
          if (proj.spriteAngle) ctx.rotate(-proj.spriteAngle * Math.PI / 180);
          const psx = (proj.scaleX ?? 1) * (proj.facing < 0 ? -1 : 1);
          const psy = proj.scaleY ?? 1;
          if (psx !== 1 || psy !== 1) ctx.scale(psx, psy);
          if (proj.alpha !== undefined && proj.alpha < 1) ctx.globalAlpha *= Math.max(0, proj.alpha);
          drawSpriteFrame(ctx, pSurf, hb.projectile.sprite, proj.animFrame, pOff, 1);
          ctx.restore();
        }
      }

      // Draw projectile hitbox overlay
      if (opts.showHitbox && hb.w > 0 && hb.h > 0) {
        const isFocus =
          opts.hoveredHitboxIndex === hb.index || opts.selectedHitboxIndex === hb.index;
        ctx.save();
        ctx.fillStyle = PROJECTILE_COLOR.fill;
        ctx.strokeStyle = PROJECTILE_COLOR.stroke;
        ctx.lineWidth = (isFocus ? 2.6 : 1.6) / z;
        if (isFocus) {
          ctx.shadowColor = PROJECTILE_COLOR.glow;
          ctx.shadowBlur = 10;
        }
        drawHitboxShape(ctx, proj.x, proj.y, hb.w, hb.h, hb.shape);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        if (opts.showAngle) {
          drawKnockbackArrow(ctx, proj.x, proj.y, hb, z);
        }
      }
    }
  }

  // 6. Active Melee Hitboxes
  if (opts.showHitbox) {
    const activeHbs = getActiveMeleeHitboxes(move, frame, opts.whiffMode);
    for (const hb of activeHbs) {
      if (hb.w <= 0 || hb.h <= 0) continue;
      const col = HITBOX_COLORS[(hb.index - 1) % HITBOX_COLORS.length];
      const isFocus =
        opts.hoveredHitboxIndex === hb.index || opts.selectedHitboxIndex === hb.index;

      ctx.save();
      ctx.fillStyle = col.fill;
      ctx.strokeStyle = isFocus ? '#ffffff' : col.stroke;
      ctx.lineWidth = (isFocus ? 2.6 : 1.6) / z;
      if (isFocus) {
        ctx.shadowColor = col.glow;
        ctx.shadowBlur = 12;
      }
      drawHitboxShape(ctx, hb.x, hb.y, hb.w, hb.h, hb.shape);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      if (opts.showAngle) {
        drawKnockbackArrow(ctx, hb.x, hb.y, hb, z);
      }

      // Crisp hitbox index label (unflipped so text is always readable!)
      if (z >= 1.8) {
        ctx.save();
        ctx.translate(hb.x, hb.y);
        ctx.scale(flip / z, 1 / z);
        ctx.font = 'bold 10px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tag = `#${hb.index}`;
        ctx.fillStyle = 'rgba(9, 11, 16, 0.72)';
        ctx.fillRect(-11, -18, 22, 13);
        ctx.fillStyle = col.stroke;
        ctx.fillText(tag, 0, -11.5);
        ctx.restore();
      }
    }

    // 6.5 Dynamic-only hitbox preview when clicked/hovered in the right inspector panel
    const dynHb = getPreviewDynamicHitbox(move, opts, frame);
    if (dynHb && dynHb.w > 0 && dynHb.h > 0) {
        const isProj = dynHb.type === 2;
        const col = isProj ? PROJECTILE_COLOR : HITBOX_COLORS[(dynHb.index - 1) % HITBOX_COLORS.length];

        if (isProj && dynHb.projectile?.sprite) {
          const pSurf = surfaceCache.getSurfaceSync(
            dynHb.projectile.sprite,
            {
              colorData: mod.colorData,
              paletteIndex: opts.paletteIndex,
              rawMask: opts.rawMask,
              applyPalette: true,
            },
            onSpriteReady,
          );
          if (pSurf) {
            const pOff = dynHb.projectile.spriteOffset ?? [
              dynHb.projectile.sprite.frameW / 2,
              dynHb.projectile.sprite.frameH / 2,
            ];
            ctx.save();
            ctx.globalAlpha = 0.85;
            ctx.translate(dynHb.x, dynHb.y);
            drawSpriteFrame(ctx, pSurf, dynHb.projectile.sprite, Math.floor(frame*(dynHb.projectile.animSpeed||0.2))%Math.max(1,dynHb.projectile.sprite.frames), pOff, 1);
            ctx.restore();
          }
        }

        ctx.save();
        ctx.fillStyle = col.fill;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2 / z;
        ctx.setLineDash([5 / z, 3 / z]);
        ctx.shadowColor = col.glow;
        ctx.shadowBlur = 12;
        drawHitboxShape(ctx, dynHb.x, dynHb.y, dynHb.w, dynHb.h, dynHb.shape);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        if (opts.showAngle) {
          drawKnockbackArrow(ctx, dynHb.x, dynHb.y, dynHb, z);
        }

        ctx.save();
        ctx.translate(dynHb.x, dynHb.y);
        ctx.scale(flip / z, 1 / z);
        ctx.font = 'bold 10px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tag = `#${dynHb.index} DYN`;
        const tw = Math.max(46, ctx.measureText(tag).width + 10);
        drawRoundedRectPath(ctx, -tw / 2, -22, tw, 15, 3);
        ctx.fillStyle = 'rgba(9, 11, 16, 0.88)';
        ctx.fill();
        ctx.strokeStyle = col.stroke;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#fde68a';
        ctx.fillText(tag, 0, -14.5);
        ctx.restore();
    }
  }

  // 7. Foot origin crosshair at (0, 0)
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 1.5 / z;
  ctx.beginPath();
  ctx.moveTo(-6, 0);
  ctx.lineTo(6, 0);
  ctx.moveTo(0, -6);
  ctx.lineTo(0, 6);
  ctx.stroke();

  ctx.restore();
}

/** Hit-tests active hitboxes (melee + projectile) under cursor world coordinates. */
export function hitTestActiveHitbox(
  move: MoveData | null,
  frame: number,
  opts: StageRenderOptions,
  worldX: number,
  worldY: number,
): HitboxData | null {
  if (!move || !opts.showHitbox) return null;
  const flip = opts.flip ? -1 : 1;
  const sim = getSimulatedOffset(move, frame, opts.simMove, opts.whiffMode, opts);
  const lx = worldX * flip - sim.dx;
  const ly = worldY - sim.dy;

  const testShape = (cx: number, cy: number, w: number, h: number, shape: number): boolean => {
    if (w <= 0 || h <= 0) return false;
    const dx = lx - cx;
    const dy = ly - cy;
    if (shape === 1 || shape === 2) {
      return Math.abs(dx) <= w / 2 && Math.abs(dy) <= h / 2;
    }
    const rx = w / 2;
    const ry = h / 2;
    return (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1;
  };

  // Check melee hitboxes in reverse draw order (top-most first)
  const melee = getActiveMeleeHitboxes(move, frame, opts.whiffMode);
  for (let i = melee.length - 1; i >= 0; i--) {
    const hb = melee[i];
    if (testShape(hb.x, hb.y, hb.w, hb.h, hb.shape)) return hb;
  }

  // Check projectiles
  if (opts.showProjectile) {
    const projs = getActiveProjectiles(move, frame, opts.whiffMode);
    for (let i = projs.length - 1; i >= 0; i--) {
      const p = projs[i];
      if (testShape(p.x, p.y, p.hitbox.w, p.hitbox.h, p.hitbox.shape)) return p.hitbox;
    }
  }
  return null;
}
