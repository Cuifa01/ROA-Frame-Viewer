import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import { formatActiveSpans, getEffectiveTotalFrames } from '../engine/frameMath';
import type { MoveData, RoAMod } from '../engine/types';
import type { Locale } from '../i18n/locales';
import type { SpriteSurfaceCache } from './paletteRenderer';
import {
  renderStage,
  resolveActiveMoveVisuals,
  type StageRenderOptions,
} from './stageRenderer';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeFileName(s: string): string {
  return s.replace(/[^A-Za-z0-9_.-]+/g, '_').replace(/^_+|_+$/g, '') || 'export';
}

export function exportCanvasPng(canvas: HTMLCanvasElement, mod: RoAMod, move: MoveData, frame: number): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const fn = `${sanitizeFileName(mod.name)}_${sanitizeFileName(move.id)}_f${frame + 1}.png`;
    triggerDownload(blob, fn);
  }, 'image/png');
}

/**
 * Renders every frame of a move to a crisp animated GIF (pure client-side via gifenc).
 */
export async function exportMoveGif(
  mod: RoAMod,
  move: MoveData,
  baseOpts: StageRenderOptions,
  surfaceCache: SpriteSurfaceCache,
  playbackSpeed = 0.5,
): Promise<void> {
  // Ensure all required sprites are decoded into surfaceCache first!
  const palOpts = {
    colorData: mod.colorData,
    paletteIndex: baseOpts.paletteIndex,
    rawMask: baseOpts.rawMask,
    applyPalette: true,
  };
  for (const pose of [move, move.scene?.restPose]) {
    if (!pose) continue;
    const visuals = resolveActiveMoveVisuals(pose, baseOpts);
    await surfaceCache.getSurfaceAsync(visuals.sprite, palOpts);
    await surfaceCache.getSurfaceAsync(visuals.hurtboxSprite, {
      colorData: null,
      paletteIndex: 0,
      rawMask: true,
      applyPalette: false,
    });
  }
  const extras = new Set(move.scene?.layers.flat().map(l=>l.sprite));
  for (const sprite of extras) await surfaceCache.getSurfaceAsync(sprite, palOpts);
  for (const hb of move.scene?.shots.map(s=>s.hitbox) ?? move.hitboxes) {
    if (hb.projectile?.sprite) {
      await surfaceCache.getSurfaceAsync(hb.projectile.sprite, palOpts);
    }
  }

  const totalFrames = Math.max(
    1,
    Math.min(180, getEffectiveTotalFrames(move, baseOpts.whiffMode)),
  );
  const width = 480;
  const height = 360;
  const offCanvas = document.createElement('canvas');
  offCanvas.width = width;
  offCanvas.height = height;
  const ctx = offCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not acquire offscreen canvas context');

  const gif = GIFEncoder();
  // GIF frame delay is in centiseconds (1/100s) for gifenc `delay` in ms!
  // gifenc `delay` is in milliseconds (e.g., 16.67ms / speed -> min 20ms for browser GIF compatibility)
  const delayMs = Math.max(20, Math.round((1000 / 60) / Math.max(0.1, playbackSpeed)));

  const renderOpts: StageRenderOptions = {
    ...baseOpts,
    panX: 0,
    panY: 54,
    zoom: Math.min(3, Math.max(1.5, baseOpts.zoom)),
    hoveredHitboxIndex: null,
    selectedHitboxIndex: null,
  };

  for (let f = 0; f < totalFrames; f++) {
    renderStage(ctx, width, height, mod, move, f, renderOpts, surfaceCache);
    // Small frame counter watermark in top-left corner of GIF
    ctx.fillStyle = 'rgba(9, 11, 16, 0.78)';
    ctx.fillRect(8, 8, 132, 22);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 11px "JetBrains Mono", Consolas, monospace';
    ctx.fillText(`${move.displayName}  F${f + 1}/${totalFrames}`, 14, 23);

    const imgData = ctx.getImageData(0, 0, width, height).data;
    const palette = quantize(imgData, 128, { format: 'rgb565' });
    const index = applyPalette(imgData, palette, 'rgb565');
    gif.writeFrame(index, width, height, { palette, delay: delayMs, repeat: 0 });
  }

  gif.finish();
  const outBytes = gif.bytes();
  const copy = new Uint8Array(outBytes.byteLength);
  copy.set(outBytes);
  const fn = `${sanitizeFileName(mod.name)}_${sanitizeFileName(move.id)}.gif`;
  triggerDownload(new Blob([copy], { type: 'image/gif' }), fn);
}

export function generateMarkdownFrameTable(mod: RoAMod, locale: Locale): string {
  const attacks = mod.moves.filter((m) => m.kind === 'attack');
  const headers =
    locale === 'zh'
      ? ['招式', '常量', '首发', '持续', '总帧(命)', '总帧(挥)', '收招', '着陆硬直', '最高伤害', '前伸(+X)', '上触(-Y)', '判定数']
      : ['Move', 'Const', 'Startup', 'Active', 'Total (Hit)', 'Total (Whiff)', 'Recovery', 'Landing Lag', 'Max Dmg', '+X Reach', '-Y Reach', 'Hitboxes'];

  const lines: string[] = [
    `## ${mod.name} — Frame Data`,
    '',
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
  ];

  for (const mv of attacks) {
    const row = [
      mv.displayName,
      `\`${mv.atkConst}\``,
      mv.startup !== null ? `${mv.startup}f` : '-',
      formatActiveSpans(mv.activeSpans),
      `${mv.totalFrames}f`,
      `${mv.totalFramesWhiff}f`,
      mv.recovery !== null ? `${mv.recovery}f` : '-',
      mv.landingLag !== null ? `${mv.landingLag}f (${mv.landingLagWhiff}f)` : '-',
      mv.maxDamage > 0 ? `${mv.maxDamage}%` : '-',
      mv.maxXReach !== null ? `${mv.maxXReach}px` : '-',
      mv.maxUpReach !== null ? `${mv.maxUpReach}px` : '-',
      String(mv.hitboxes.length),
    ];
    lines.push(`| ${row.join(' | ')} |`);
  }

  return lines.join('\n');
}

function csvCell(v: string | number | null): string {
  const s = v === null || v === undefined ? '' : String(v);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function generateCsvFrameTable(mod: RoAMod): string {
  const attacks = mod.moves.filter((m) => m.kind === 'attack');
  const header = [
    'Move',
    'AT_Const',
    'Category',
    'Startup',
    'Active_Spans',
    'Active_Count',
    'Total_Hit',
    'Total_Whiff',
    'Recovery_Hit',
    'Recovery_Whiff',
    'Landing_Lag_Hit',
    'Landing_Lag_Whiff',
    'Max_Damage',
    'Max_X_Reach',
    'Min_X_Reach',
    'Max_Up_Reach',
    'Hitbox_Count',
    'Has_Projectile',
    'Has_Dynamic_Logic',
  ];

  const rows = [header.join(',')];
  for (const mv of attacks) {
    rows.push(
      [
        mv.displayName,
        mv.atkConst,
        mv.category,
        mv.startup,
        formatActiveSpans(mv.activeSpans),
        mv.activeFrameCount,
        mv.totalFrames,
        mv.totalFramesWhiff,
        mv.recovery,
        mv.recoveryWhiff,
        mv.landingLag,
        mv.landingLagWhiff,
        mv.maxDamage,
        mv.maxXReach,
        mv.minXReach,
        mv.maxUpReach,
        mv.hitboxes.length,
        mv.hasProjectile ? 1 : 0,
        mv.hasDynamicLogic ? 1 : 0,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return '\uFEFF' + rows.join('\r\n');
}

export function downloadCsvFrameTable(mod: RoAMod): void {
  const csv = generateCsvFrameTable(mod);
  const fn = `${sanitizeFileName(mod.name)}_frame_data.csv`;
  triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8' }), fn);
}
