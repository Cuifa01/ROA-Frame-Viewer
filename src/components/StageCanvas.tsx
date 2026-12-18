import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Feather,
  FlipHorizontal2,
  Grid3X3,
  Layers,
  Move,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  User,
  Wind,
  AlertTriangle,
} from 'lucide-react';
import {
  getActiveHitboxes,
  getEffectiveTotalFrames,
  getSpriteFrameIndex,
  getWindowAtFrame,
} from '../engine/frameMath';
import {
  ANGLE_FLIPPER_LABELS,
  DUMMY_PRESETS,
  getDummyDimensions,
  type DummyPresetId,
} from '../engine/roaConstants';
import type { HitboxData, MoveData, RoAMod } from '../engine/types';
import { useI18n } from '../i18n';
import type { SpriteSurfaceCache } from '../render/paletteRenderer';
import {
  hitTestActiveHitbox,
  hitTestReferenceDummy,
  renderStage,
  resolveActiveMoveVisuals,
  type StageRenderOptions,
} from '../render/stageRenderer';

interface StageCanvasProps {
  mod: RoAMod | null;
  activeFormLabel?: string | null;
  move: MoveData | null;
  frame: number;
  renderOpts: StageRenderOptions;
  onUpdateOpts: (patch: Partial<StageRenderOptions>) => void;
  onResetView: () => void;
  onSelectHitbox: (hbIndex: number | null) => void;
  surfaceCache: SpriteSurfaceCache;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

export const StageCanvas: React.FC<StageCanvasProps> = ({
  mod,
  activeFormLabel,
  move,
  frame,
  renderOpts,
  onUpdateOpts,
  onResetView,
  onSelectHitbox,
  surfaceCache,
  canvasRef,
}) => {
  const { locale, t } = useI18n();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{ hb: HitboxData; sx: number; sy: number } | null>(
    null,
  );
  const [hoverDummy, setHoverDummy] = useState(false);
  const [draggingDummy, setDraggingDummy] = useState(false);
  const [redrawNonce, setRedrawNonce] = useState(0);

  const dragRef = useRef<{
    mode: 'none' | 'pan' | 'dummy';
    startX: number;
    startY: number;
    moved: boolean;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    moved: false,
  });

  const drawNow = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const rect = wrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.max(1, Math.floor(rect.width * dpr));
    const targetH = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderStage(ctx, rect.width, rect.height, mod, move, frame, renderOpts, surfaceCache, () => {
      setRedrawNonce((n) => n + 1);
    });
  }, [canvasRef, mod, move, frame, renderOpts, surfaceCache]);

  useEffect(() => {
    drawNow();
  }, [drawNow, redrawNonce]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => drawNow());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [drawNow]);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const wrap = wrapRef.current;
    if (wrap && renderOpts.showDummy) {
      const rect = wrap.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const cx = rect.width / 2 + renderOpts.panX;
      const cy = rect.height / 2 + renderOpts.panY;
      const wx = (sx - cx) / renderOpts.zoom;
      const wy = (sy - cy) / renderOpts.zoom;
      if (hitTestReferenceDummy(renderOpts, wx, wy)) {
        dragRef.current = {
          mode: 'dummy',
          startX: wx - renderOpts.dummyX,
          startY: wy - renderOpts.dummyY,
          moved: false,
        };
        setDraggingDummy(true);
        setHoverInfo(null);
        return;
      }
    }
    dragRef.current = {
      mode: 'pan',
      startX: e.clientX - renderOpts.panX,
      startY: e.clientY - renderOpts.panY,
      moved: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const cx = rect.width / 2 + renderOpts.panX;
    const cy = rect.height / 2 + renderOpts.panY;
    const wx = (sx - cx) / renderOpts.zoom;
    const wy = (sy - cy) / renderOpts.zoom;

    if (dragRef.current.mode === 'dummy') {
      dragRef.current.moved = true;
      let nextX = Math.round(wx - dragRef.current.startX);
      let nextY = Math.round(wy - dragRef.current.startY);
      if (Math.abs(nextX) <= 4) nextX = 0;
      if (Math.abs(nextY) <= 6) nextY = 0;
      onUpdateOpts({ dummyX: nextX, dummyY: nextY });
      setHoverInfo(null);
      return;
    }

    if (dragRef.current.mode === 'pan') {
      dragRef.current.moved = true;
      onUpdateOpts({
        panX: e.clientX - dragRef.current.startX,
        panY: e.clientY - dragRef.current.startY,
      });
      setHoverInfo(null);
      return;
    }

    const flip = renderOpts.flip ? -1 : 1;
    setCursorWorld({ x: Math.round(wx * flip), y: Math.round(wy) });

    const overDummy = hitTestReferenceDummy(renderOpts, wx, wy);
    if (overDummy !== hoverDummy) setHoverDummy(overDummy);

    const hit = hitTestActiveHitbox(move, frame, renderOpts, wx, wy);
    if (hit) {
      setHoverInfo({ hb: hit, sx, sy });
      if (renderOpts.hoveredHitboxIndex !== hit.index) {
        onUpdateOpts({ hoveredHitboxIndex: hit.index });
      }
    } else {
      setHoverInfo(null);
      if (renderOpts.hoveredHitboxIndex !== null) {
        onUpdateOpts({ hoveredHitboxIndex: null });
      }
    }
  };

  const handleMouseUp = () => {
    dragRef.current.mode = 'none';
    setDraggingDummy(false);
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const cx = rect.width / 2 + renderOpts.panX;
    const cy = rect.height / 2 + renderOpts.panY;
    const wx = (sx - cx) / renderOpts.zoom;
    const wy = (sy - cy) / renderOpts.zoom;
    const hit = hitTestActiveHitbox(move, frame, renderOpts, wx, wy);
    onSelectHitbox(hit ? hit.index : null);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    const nextZoom = Math.max(0.75, Math.min(8, Number((renderOpts.zoom * factor).toFixed(2))));
    onUpdateOpts({ zoom: nextZoom });
  };

  const curWin = getWindowAtFrame(move, frame, renderOpts.whiffMode);
  const sprIdx = getSpriteFrameIndex(move, frame, renderOpts.whiffMode);
  const activeHbs = getActiveHitboxes(move, frame, renderOpts.whiffMode);
  const totalF = getEffectiveTotalFrames(move, renderOpts.whiffMode, renderOpts.showBranchWindows);
  const altSprites = move?.altSprites ?? [];
  const onlyAirAlt = altSprites.length === 1 && altSprites[0].kind === 'air';
  const activeVisuals = move ? resolveActiveMoveVisuals(move, renderOpts) : null;
  const activeAltId = renderOpts.activeAltSpriteId ?? (renderOpts.useAirSprite && move?.airSprite ? 'air' : '');

  return (
    <div className="stage-shell">
      <div className="stage-toolbar">
        <div className="toolbar-group">
          <button
            className={`toggle-chip ${renderOpts.showSprite ? 'on' : ''}`}
            onClick={() => onUpdateOpts({ showSprite: !renderOpts.showSprite })}
          >
            <Layers size={13} />
            <span>{t.toolbar.sprite}</span>
          </button>
          <button
            className={`toggle-chip red ${renderOpts.showHitbox ? 'on' : ''}`}
            onClick={() => onUpdateOpts({ showHitbox: !renderOpts.showHitbox })}
          >
            <Swords size={13} />
            <span>{t.toolbar.hitbox}</span>
          </button>
          <button
            className={`toggle-chip emerald ${renderOpts.showHurtbox ? 'on' : ''}`}
            onClick={() => onUpdateOpts({ showHurtbox: !renderOpts.showHurtbox })}
          >
            <Shield size={13} />
            <span>{t.toolbar.hurtbox}</span>
          </button>
          <button
            className={`toggle-chip ${renderOpts.showAngle ? 'on' : ''}`}
            onClick={() => onUpdateOpts({ showAngle: !renderOpts.showAngle })}
          >
            <Crosshair size={13} />
            <span>{t.toolbar.angle}</span>
          </button>
          {move?.hasProjectile && (
            <button
              className={`toggle-chip cyan ${renderOpts.showProjectile ? 'on' : ''}`}
              onClick={() => onUpdateOpts({ showProjectile: !renderOpts.showProjectile })}
            >
              <Sparkles size={13} />
              <span>{t.toolbar.projectile}</span>
            </button>
          )}
        </div>

        <div className="toolbar-sep" />

        <div className="toolbar-group">
          <button
            className={`toggle-chip ${renderOpts.showGrid ? 'on' : ''}`}
            onClick={() => onUpdateOpts({ showGrid: !renderOpts.showGrid })}
          >
            <Grid3X3 size={13} />
            <span>{t.toolbar.grid}</span>
          </button>
          <button
            className={`toggle-chip ${renderOpts.simMove ? 'on' : ''}`}
            onClick={() => onUpdateOpts({ simMove: !renderOpts.simMove })}
          >
            <Move size={13} />
            <span>{t.toolbar.simMove}</span>
          </button>
          <button
            className={`toggle-chip ${renderOpts.flip ? 'on' : ''}`}
            onClick={() => onUpdateOpts({ flip: !renderOpts.flip })}
          >
            <FlipHorizontal2 size={13} />
            <span>{t.toolbar.flip}</span>
          </button>
          <button
            className={`toggle-chip violet ${renderOpts.whiffMode ? 'on' : ''}`}
            onClick={() => onUpdateOpts({ whiffMode: !renderOpts.whiffMode })}
            title={t.toolbar.whiff}
          >
            <Wind size={13} />
            <span>{t.toolbar.whiff}</span>
          </button>
          {onlyAirAlt ? (
            <button
              className={`toggle-chip cyan ${activeAltId === 'air' ? 'on' : ''}`}
              onClick={() => {
                const nextAir = activeAltId !== 'air';
                onUpdateOpts({ useAirSprite: nextAir, activeAltSpriteId: nextAir ? 'air' : null });
              }}
              title={t.toolbar.airSprite}
            >
              <Feather size={13} />
              <span>{t.toolbar.airSprite}</span>
            </button>
          ) : altSprites.length > 0 ? (
            <label
              className={`alt-sprite-chip ${activeAltId ? 'on' : ''}`}
              title={t.toolbar.altSprite}
            >
              <Feather size={13} />
              <select
                className="alt-sprite-select"
                value={activeAltId}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdateOpts({
                    activeAltSpriteId: val || null,
                    useAirSprite: val === 'air',
                  });
                }}
                aria-label={t.toolbar.altSprite}
              >
                <option value="">{t.toolbar.defaultSprite}</option>
                {altSprites.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.kind === 'air' ? t.toolbar.airSprite : v.label}
                  </option>
                ))}
              </select>
            </label>
          ) : move?.airSprite ? (
            <button
              className={`toggle-chip cyan ${renderOpts.useAirSprite ? 'on' : ''}`}
              onClick={() => onUpdateOpts({ useAirSprite: !renderOpts.useAirSprite })}
              title={t.toolbar.airSprite}
            >
              <Feather size={13} />
              <span>{t.toolbar.airSprite}</span>
            </button>
          ) : null}
          <button
            className={`toggle-chip amber ${renderOpts.showDummy ? 'on' : ''}`}
            onClick={() => onUpdateOpts({ showDummy: !renderOpts.showDummy })}
            title={t.toolbar.dummyTitle}
          >
            <User size={13} />
            <span>{t.toolbar.dummy}</span>
          </button>
        </div>

        <div className="toolbar-right">
          <select
            className="zoom-select"
            value={
              [1, 1.5, 2, 2.5, 3, 4, 5].includes(renderOpts.zoom) ? String(renderOpts.zoom) : 'custom'
            }
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (Number.isFinite(v)) onUpdateOpts({ zoom: v });
            }}
            aria-label={t.toolbar.zoom}
          >
            {![1, 1.5, 2, 2.5, 3, 4, 5].includes(renderOpts.zoom) && (
              <option value="custom">{renderOpts.zoom.toFixed(2)}×</option>
            )}
            <option value="1">1×</option>
            <option value="1.5">1.5×</option>
            <option value="2">2×</option>
            <option value="2.5">2.5×</option>
            <option value="3">3×</option>
            <option value="4">4×</option>
            <option value="5">5×</option>
          </select>
          <button className="btn btn-xs" onClick={onResetView} title={t.toolbar.resetView}>
            <RotateCcw size={12} />
            <span>{t.toolbar.resetView}</span>
          </button>
        </div>
      </div>

      {renderOpts.showDummy && (
        <div className="dummy-bar">
          <span className="dummy-bar-label">{t.dummyBar.label}</span>
          <select
            className="dummy-select"
            value={renderOpts.dummyPreset}
            onChange={(e) => onUpdateOpts({ dummyPreset: e.target.value as DummyPresetId })}
            aria-label={t.dummyBar.label}
          >
            {DUMMY_PRESETS.map((p) => {
              const d = getDummyDimensions(p.id, renderOpts.dummyPose);
              return (
                <option key={p.id} value={p.id}>
                  {locale === 'zh' ? p.shortZh : p.shortEn} · {d.w}×{d.h}
                </option>
              );
            })}
          </select>

          <div className="dummy-seg">
            <button
              type="button"
              className={`dummy-btn ${renderOpts.dummyPose === 'idle' ? 'on' : ''}`}
              onClick={() => onUpdateOpts({ dummyPose: 'idle' })}
            >
              {t.dummyBar.stand}
            </button>
            <button
              type="button"
              className={`dummy-btn ${renderOpts.dummyPose === 'crouch' ? 'on' : ''}`}
              onClick={() => onUpdateOpts({ dummyPose: 'crouch' })}
            >
              {t.dummyBar.crouch}
            </button>
          </div>

          <div className="dummy-seg">
            <button
              type="button"
              className={`dummy-btn ${renderOpts.dummyX === 0 && renderOpts.dummyY === 0 ? 'on' : ''}`}
              onClick={() => onUpdateOpts({ dummyX: 0, dummyY: 0 })}
            >
              {t.dummyBar.overlap}
            </button>
            <button
              type="button"
              className={`dummy-btn ${renderOpts.dummyX === 56 && renderOpts.dummyY === 0 ? 'on' : ''}`}
              onClick={() => onUpdateOpts({ dummyX: 56, dummyY: 0 })}
            >
              {t.dummyBar.inFront}
            </button>
          </div>

          <span className="dummy-coords">
            X {renderOpts.dummyX >= 0 ? '+' : ''}
            {renderOpts.dummyX}, Y {renderOpts.dummyY}
          </span>
          <span className="dummy-hint">{t.dummyBar.dragHint}</span>
        </div>
      )}

      <div className="canvas-viewport" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className={`stage-canvas ${draggingDummy ? 'grabbing-dummy' : hoverDummy ? 'grab-dummy' : ''}`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            dragRef.current.mode = 'none';
            setDraggingDummy(false);
            setHoverDummy(false);
            setHoverInfo(null);
            if (renderOpts.hoveredHitboxIndex !== null) {
              onUpdateOpts({ hoveredHitboxIndex: null });
            }
          }}
          onClick={handleClick}
          onWheel={handleWheel}
        />

        {mod && move ? (
          <div className="hud-card">
            <div className="hud-title">
              <strong>{mod.name}</strong>
              {activeFormLabel && <span className="hud-form-pill">{activeFormLabel}</span>}
              <span className="hud-dot">·</span>
              <span>{move.displayName}</span>
              <span className="hud-const">{move.atkConst}</span>
            </div>
            <div className="hud-row">
              <span>
                {t.hud.frame}: <b>{frame + 1}/{Math.max(1, totalF)}</b>
              </span>
              <span>
                {t.hud.window}: <b>{curWin ? `W${curWin.index}` : '-'}</b>
              </span>
              {curWin?.isBranch && (
                <span className="hud-branch-pill">{t.timeline.branchPhase}</span>
              )}
              {activeVisuals?.activeVariantLabel && (
                <span className="hud-branch-pill">
                  {activeVisuals.activeVariantLabel === 'air'
                    ? t.toolbar.airSprite
                    : activeVisuals.activeVariantLabel}
                </span>
              )}
              <span>
                {t.hud.spriteFrame}: <b>#{sprIdx}</b>
              </span>
              {renderOpts.whiffMode && <span className="hud-whiff-pill">{t.timeline.whiffMode}</span>}
            </div>
            <div className={`hud-hb ${activeHbs.length > 0 ? 'hot' : ''}`}>
              {t.hud.activeHb}:{' '}
              {activeHbs.length > 0
                ? activeHbs
                    .map((h) => `#${h.index} (${h.damage}% · ${h.angle}°)`)
                    .join('  |  ')
                : t.hud.none}
            </div>
          </div>
        ) : (
          <div className="canvas-empty">
            <h3>{t.hud.emptyStateTitle}</h3>
            <p>{t.hud.emptyStateDesc}</p>
          </div>
        )}

        {move?.sprite?.oversized && (
          <div className="stage-badge-bl">
            <AlertTriangle size={12} />
            <span>
              {t.stats.oversizedRepacked} ({move.sprite.width}px → {move.sprite.cols}×{move.sprite.rows})
            </span>
          </div>
        )}

        {hoverInfo && (
          <div
            className="hitbox-tooltip"
            style={{
              left: Math.min(hoverInfo.sx + 14, (wrapRef.current?.clientWidth ?? 600) - 220),
              top: Math.max(10, hoverInfo.sy - 10),
            }}
          >
            <div className="tt-head">
              <strong>{hoverInfo.hb.name}</strong>
              <span>{hoverInfo.hb.type === 2 ? t.hitboxTable.projectileTag : `P${hoverInfo.hb.priority}`}</span>
            </div>
            <div className="tt-grid">
              <span>DMG</span>
              <b>{hoverInfo.hb.damage}%</b>
              <span>KB</span>
              <b>
                {hoverInfo.hb.bkb} + {hoverInfo.hb.kbs}x
              </b>
              <span>Angle</span>
              <b>
                {hoverInfo.hb.angle}° ({ANGLE_FLIPPER_LABELS[hoverInfo.hb.angleFlipper]?.[locale] ?? hoverInfo.hb.angleFlipper})
              </b>
              <span>Hitpause</span>
              <b>
                {hoverInfo.hb.baseHitpause}
                {hoverInfo.hb.extraHitpause ? ` (+${hoverInfo.hb.extraHitpause})` : ''}f
              </b>
              <span>Bounds</span>
              <b>
                X[{hoverInfo.hb.xMin}, {hoverInfo.hb.xMax}] Y[{hoverInfo.hb.yTop}, {hoverInfo.hb.yBot}]
              </b>
            </div>
          </div>
        )}

        <div className="cursor-pill">
          {cursorWorld
            ? `X ${cursorWorld.x >= 0 ? '+' : ''}${cursorWorld.x}, Y ${cursorWorld.y} px  ·  `
            : ''}
          {t.hud.cursorHint}
        </div>
      </div>
    </div>
  );
};
