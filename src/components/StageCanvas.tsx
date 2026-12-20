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
  getPoseAtFrame,
  getWindowAtFrame,
} from '../engine/frameMath';
import {
  ANGLE_FLIPPER_LABELS,
  DUMMY_PRESETS,
  STANDARD_MOVES,
  getDummyDimensions,
  type DummyPresetId,
} from '../engine/roaConstants';
import type { Button } from '../engine/followUp';
import type { HoldProbeResult } from '../engine/holdProbe';
import type { HitboxData, MoveData, RoAMod } from '../engine/types';
import { useI18n } from '../i18n';
import type { SpriteSurfaceCache } from '../render/paletteRenderer';
import {
  MIN_FLOOR_WIDTH,
  hitTestActiveHitbox,
  hitTestFloorPlatform,
  hitTestReferenceDummy,
  hitTestStageWall,
  renderStage,
  resolveActiveMoveVisuals,
  resolveShowFloor,
  resolveVisualFloorBounds,
  type StageRenderOptions,
} from '../render/stageRenderer';

interface StageCanvasProps {
  mod: RoAMod | null;
  activeFormLabel?: string | null;
  move: MoveData | null;
  frame: number;
  renderOpts: StageRenderOptions;
  holdProbe?: HoldProbeResult | null;
  onUpdateOpts: (patch: Partial<StageRenderOptions>) => void;
  onResetView: () => void;
  onSelectHitbox: (hbIndex: number | null) => void;
  onSelectMove?: (moveId: string) => void;
  surfaceCache: SpriteSurfaceCache;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

export const StageCanvas: React.FC<StageCanvasProps> = ({
  mod,
  activeFormLabel,
  move,
  frame,
  renderOpts,
  holdProbe,
  onUpdateOpts,
  onResetView,
  onSelectHitbox,
  onSelectMove,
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
  const [hoverWall, setHoverWall] = useState(false);
  const [draggingWall, setDraggingWall] = useState(false);
  const [hoverFloor, setHoverFloor] = useState<'left' | 'right' | 'body' | null>(null);
  const [draggingFloor, setDraggingFloor] = useState<'left' | 'right' | 'body' | null>(null);
  const [redrawNonce, setRedrawNonce] = useState(0);

  const dragRef = useRef<{
    mode: 'none' | 'pan' | 'dummy' | 'wall' | 'floor-left' | 'floor-right' | 'floor-body';
    startX: number;
    startY: number;
    origLeft: number;
    origRight: number;
    moved: boolean;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    origLeft: 0,
    origRight: 0,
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
    if (wrap) {
      const rect = wrap.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const cx = rect.width / 2 + renderOpts.panX;
      const cy = rect.height / 2 + renderOpts.panY;
      const wx = (sx - cx) / renderOpts.zoom;
      const wy = (sy - cy) / renderOpts.zoom;
      if (renderOpts.showDummy && hitTestReferenceDummy(renderOpts, wx, wy)) {
        dragRef.current = {
          mode: 'dummy',
          startX: wx - renderOpts.dummyX,
          startY: wy - renderOpts.dummyY,
          origLeft: 0,
          origRight: 0,
          moved: false,
        };
        setDraggingDummy(true);
        setHoverInfo(null);
        return;
      }
      if (renderOpts.showWall && hitTestStageWall(renderOpts, wx, wy)) {
        dragRef.current = {
          mode: 'wall',
          startX: wx - renderOpts.wallX,
          startY: wy - renderOpts.wallY,
          origLeft: 0,
          origRight: 0,
          moved: false,
        };
        setDraggingWall(true);
        setHoverInfo(null);
        return;
      }
      const floorHit = hitTestFloorPlatform(move, renderOpts, wx, wy);
      if (floorHit) {
        const bounds = resolveVisualFloorBounds(move, renderOpts);
        dragRef.current = {
          mode: floorHit === 'left' ? 'floor-left' : floorHit === 'right' ? 'floor-right' : 'floor-body',
          startX: wx,
          startY: wy,
          origLeft: bounds.left,
          origRight: bounds.right,
          moved: false,
        };
        setDraggingFloor(floorHit);
        setHoverInfo(null);
        return;
      }
    }
    dragRef.current = {
      mode: 'pan',
      startX: e.clientX - renderOpts.panX,
      startY: e.clientY - renderOpts.panY,
      origLeft: 0,
      origRight: 0,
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

    if (dragRef.current.mode === 'wall') {
      dragRef.current.moved = true;
      let nextX = Math.round(wx - dragRef.current.startX);
      let nextY = Math.round(wy - dragRef.current.startY);
      if (Math.abs(nextX) <= 4) nextX = 0;
      if (Math.abs(nextY) <= 4) nextY = 0;
      onUpdateOpts({ wallX: nextX, wallY: nextY });
      setHoverInfo(null);
      return;
    }

    if (
      dragRef.current.mode === 'floor-left' ||
      dragRef.current.mode === 'floor-right' ||
      dragRef.current.mode === 'floor-body'
    ) {
      dragRef.current.moved = true;
      let nextVLeft = dragRef.current.origLeft;
      let nextVRight = dragRef.current.origRight;
      if (dragRef.current.mode === 'floor-left') {
        nextVLeft = Math.round(wx);
        if (Math.abs(nextVLeft) <= 4) nextVLeft = 0;
        nextVLeft = Math.min(nextVLeft, nextVRight - MIN_FLOOR_WIDTH);
      } else if (dragRef.current.mode === 'floor-right') {
        nextVRight = Math.round(wx);
        if (Math.abs(nextVRight) <= 4) nextVRight = 0;
        nextVRight = Math.max(nextVRight, nextVLeft + MIN_FLOOR_WIDTH);
      } else {
        const delta = Math.round(wx - dragRef.current.startX);
        nextVLeft = dragRef.current.origLeft + delta;
        nextVRight = dragRef.current.origRight + delta;
        const mid = (nextVLeft + nextVRight) / 2;
        if (Math.abs(mid) <= 4) {
          nextVLeft -= Math.round(mid);
          nextVRight -= Math.round(mid);
        }
      }
      const nextSimLeft = renderOpts.flip ? -nextVRight : nextVLeft;
      const nextSimRight = renderOpts.flip ? -nextVLeft : nextVRight;
      onUpdateOpts({ floorLeft: nextSimLeft, floorRight: nextSimRight });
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
    const overWall = overDummy ? false : hitTestStageWall(renderOpts, wx, wy);
    if (overWall !== hoverWall) setHoverWall(overWall);
    const overFloor = overDummy || overWall ? null : hitTestFloorPlatform(move, renderOpts, wx, wy);
    if (overFloor !== hoverFloor) setHoverFloor(overFloor);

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
    setDraggingWall(false);
    setDraggingFloor(null);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const cx = rect.width / 2 + renderOpts.panX;
    const cy = rect.height / 2 + renderOpts.panY;
    const wx = (sx - cx) / renderOpts.zoom;
    const wy = (sy - cy) / renderOpts.zoom;
    if (hitTestFloorPlatform(move, renderOpts, wx, wy)) {
      onUpdateOpts({ floorLeft: undefined, floorRight: undefined });
    }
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
  const totalF = getEffectiveTotalFrames(move, renderOpts.whiffMode);
  const zh = locale === 'zh';
  const buttonNames: Record<Button, string> = zh
    ? { attack: '攻击', shield: '防御', special: '特殊', jump: '跳跃' }
    : { attack: 'Attack', shield: 'Shield', special: 'Special', jump: 'Jump' };
  const input = move?.scene?.input;
  const autoLabel = input && move?.scene?.automatic
    ? (input.kind === 'hold'
      ? buttonNames[input.button] + ' ' + input.duration + 'f'
      : input.kind === 'repeat' ? (zh ? '连按' : 'Repeat ') + buttonNames[input.button]
      : buttonNames[input.button] + ' F' + (input.frame + 1))
    : '';
  const altSprites = move?.altSprites ?? [];
  const onlyAirAlt = altSprites.length === 1 && altSprites[0].kind === 'air';
  const pose = move && getPoseAtFrame(move, frame);
  const activeVisuals = pose ? resolveActiveMoveVisuals(pose, renderOpts) : null;
  const restLabel = pose && pose !== move && move?.scene?.focus !== 'extra'
    ? (zh ? (pose.nameKey === 'idle' ? '待机' : '空中') : pose.displayName)
    : null;
  const activeAltId = renderOpts.activeAltSpriteId ?? (renderOpts.useAirSprite && move?.airSprite ? 'air' : '');
  const floorActive = resolveShowFloor(move, renderOpts);

  return (
    <div className="stage-shell">
      <div className="stage-toolbar">
        {move && <div className="toolbar-group">
          {move.kind === 'attack' && (
            <button className={`toggle-chip ${!renderOpts.staticOnly ? 'on' : ''}`}
              title={zh ? '开启后自动运行招式脚本、弹道与追击；关闭可查看原始静态帧数据。' : 'Run move scripts, projectiles, and automatic follow-ups. Turn off for raw static frame data.'}
              onClick={() => onUpdateOpts({ staticOnly: !renderOpts.staticOnly })}>
              {zh ? '脚本模拟' : 'Simulate'}
            </button>
          )}
          <button type="button" role="switch" aria-checked={floorActive}
            aria-label={zh ? '地面' : 'Floor'}
            title={zh ? '开关有色地面台面（地面开 = 地面起手有地板，地面关 = 空中起手无地板）。可在画布上拖拽台面左右边缘或本体调整区域，双击台面复位。' : 'Toggle colored floor platform (on = grounded start with floor; off = airborne start without floor). Drag edges or body on canvas to adjust, double-click to reset.'}
            className={`toggle-chip emerald floor-switch ${floorActive ? 'on' : ''}`}
            onClick={() => onUpdateOpts({ floor: !floorActive })}>
            <span className="floor-track" aria-hidden="true" />
            {zh ? (floorActive ? '地面开' : '地面关') : (floorActive ? 'Floor on' : 'Floor off')}
          </button>
          {move.kind === 'attack' && !renderOpts.staticOnly && <>
            {move.chargeWindow !== null && (() => {
              const chargeVal = renderOpts.strongCharge ?? 0;
              return (
                <div className={`strong-charge-bar ${chargeVal > 0 ? 'active' : ''}`}
                  title={zh ? '重击蓄力帧数（原版满蓄 60f，最高支持 120f 以兼容多段溢出蓄力角色）。' : 'Strong attack charge frames (vanilla max 60f; up to 120f for multi-stage charge characters).'}>
                  <span className="strong-charge-label">{zh ? '重击蓄力' : 'Charge'}</span>
                  <div className="strong-charge-presets">
                    {[0, 15, 30, 60, 90].map(n => (
                      <button
                        key={n}
                        type="button"
                        className={`strong-charge-btn ${chargeVal === n ? 'on' : ''}`}
                        onClick={() => onUpdateOpts({ strongCharge: n })}
                      >
                        {n === 0 ? (zh ? '点按' : 'Tap') : `${n}f`}
                      </button>
                    ))}
                  </div>
                  <input
                    type="range"
                    className="strong-charge-slider"
                    aria-label={zh ? '重击蓄力帧数' : 'Strong charge frames'}
                    min={0}
                    max={120}
                    step={1}
                    value={chargeVal}
                    onChange={e => onUpdateOpts({ strongCharge: Number(e.target.value) })}
                  />
                  <span className="strong-charge-val">{chargeVal}f</span>
                </div>
              );
            })()}
            {move.chargeWindow === null && move.scene?.canHold && (() => {
              const presets = holdProbe?.presets ?? [0, 15, 30, 60, 120];
              const maxHold = holdProbe?.maxHold ?? 180;
              const holdVal = Math.min(
                maxHold,
                renderOpts.hold !== undefined
                  ? renderOpts.hold
                  : (move.scene.automatic && input?.kind === 'hold' ? input.duration : 0),
              );
              return (
                <div className={`strong-charge-bar ${holdVal > 0 ? 'active' : ''}`}
                  title={zh
                    ? `自动检测到的技能蓄力/轮播档位（0–${maxHold}f），可点选档位或逐帧拖动预览。`
                    : `Auto-detected skill hold/cycle stops (0–${maxHold}f). Click a stop or drag frame-by-frame.`}>
                  <span className="strong-charge-label">{zh ? '技能蓄力' : 'Hold'}</span>
                  <div className="strong-charge-presets">
                    {presets.map(n => (
                      <button
                        key={n}
                        type="button"
                        className={`strong-charge-btn ${holdVal === n ? 'on' : ''}`}
                        onClick={() => onUpdateOpts({ hold: n })}
                      >
                        {n === 0 ? (zh ? '点按' : 'Tap') : `${n}f`}
                      </button>
                    ))}
                  </div>
                  <input
                    type="range"
                    className="strong-charge-slider"
                    aria-label={zh ? '技能蓄力帧数' : 'Skill hold frames'}
                    min={0}
                    max={maxHold}
                    step={1}
                    value={holdVal}
                    onChange={e => onUpdateOpts({ hold: Number(e.target.value) })}
                  />
                  <span className="strong-charge-val">{holdVal}f</span>
                </div>
              );
            })()}
            {move.scene?.hasExtras && <select className="toggle-chip" aria-label={zh ? '显示实体' : 'Entities'}
              value={move.scene.focus ?? ''}
              onChange={e => onUpdateOpts({ focus: e.target.value === 'main' ? 'main' : e.target.value === 'extra' ? 'extra' : undefined, selectedHitboxIndex: null, hoveredHitboxIndex: null })}>
              <option value="">{zh ? '同屏' : 'Together'}</option>
              <option value="main">{zh ? '仅本体' : 'Main only'}</option>
              <option value="extra">{zh ? '仅附属实体' : 'Extras only'}</option>
            </select>}
          </>}
        </div>}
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

      {mod && move && onSelectMove && (() => {
        const rootMove = move.parentMoveId
          ? (mod.moves.find((m) => m.id === move.parentMoveId) ?? move)
          : move;
        const children = mod.moves.filter((m) => m.parentMoveId === rootMove.id);
        if (children.length === 0) return null;
        const family = [rootMove, ...children];
        const reasonLabel = (r: MoveData['derivedReason'], isRoot: boolean): string => {
          if (isRoot) return zh ? '本体' : 'Base';
          switch (r) {
            case 'air': return zh ? '空中' : 'Air';
            case 'ground': return zh ? '地面' : 'Ground';
            case 'counter': return zh ? '受击/反击' : 'Counter';
            case 'hit': return zh ? '命中派生' : 'On Hit';
            case 'stance': return zh ? '形态/替换' : 'Variant';
            case 'followup': return zh ? '派生' : 'Follow-up';
            default: return zh ? '变体' : 'Alt';
          }
        };
        const shortName = (m: MoveData): string => {
          const std = STANDARD_MOVES[m.nameKey];
          if (m.customName) return m.customName;
          if (std) return zh ? std.labelZh : std.labelEn;
          return m.displayName;
        };
        return (
          <div className="derived-tabs-bar" role="tablist" aria-label={zh ? '招式派生切换' : 'Derived Variants'}>
            <span className="derived-tabs-label">{zh ? '派生 / 形态' : 'Variants'}</span>
            {family.map((m) => {
              const isRoot = m.id === rootMove.id;
              const isActive = m.id === move.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`derived-tab ${isActive ? 'active' : ''}`}
                  onClick={() => onSelectMove(m.id)}
                  title={`${m.displayName} (${m.atkConst})`}
                >
                  <span className="derived-tab-tag">{reasonLabel(m.derivedReason, isRoot)}</span>
                  <span>{shortName(m)}</span>
                  <span className="derived-tab-frames">{m.totalFrames}f</span>
                </button>
              );
            })}
          </div>
        );
      })()}

      <div className="canvas-viewport" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className={`stage-canvas ${
            draggingDummy || draggingWall || draggingFloor === 'body'
              ? 'grabbing-dummy'
              : draggingFloor === 'left' || draggingFloor === 'right' || hoverFloor === 'left' || hoverFloor === 'right'
                ? 'resize-floor'
                : hoverDummy || hoverWall || hoverFloor === 'body'
                  ? 'grab-dummy'
                  : ''
          }`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onDoubleClick={handleDoubleClick}
          onMouseLeave={() => {
            dragRef.current.mode = 'none';
            setDraggingDummy(false);
            setHoverDummy(false);
            setDraggingWall(false);
            setHoverWall(false);
            setDraggingFloor(null);
            setHoverFloor(null);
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
            {move.scene && <div className="hud-row">
              <span>{locale==='zh'?'模拟预览':'Preview'} · {move.scene.action}f
                {move.scene.duration>move.scene.action && ' + '+(move.scene.duration-move.scene.action)+'f'}
                {move.scene.limited && (locale==='zh'?' · 已限长':' · limited')}</span>
              {move.scene.focus==='extra' && !move.scene.layers[frame]?.length && !activeHbs.length &&
                <span>{locale==='zh'?'当前帧无附属实体':'No extras on this frame'}</span>}
              {renderOpts.simMove && move.scene.focus!=='extra' && (() => {
                const end = move.scene.positions.at(-1);
                return end && <span>ΔX {end.dx.toFixed(1)} · ΔY {end.dy.toFixed(1)} ·
                  {locale==='zh'?' 直线 ':' Net '}{Math.hypot(end.dx,end.dy).toFixed(1)} ·
                  {locale==='zh'?' 路径 ':' Path '}{move.scene.distance.toFixed(1)} px</span>;
              })()}
            </div>}
            {move.scene && move.scene.partnerAttacks.length>0 && (
              <div className="hud-row partner-events">
                {autoLabel && <span>{zh ? '自动：' : 'Auto: '}{autoLabel}</span>}
                {move.scene.partnerAttacks.slice(0,3).map((event,i) => (
                  <span key={i} className={frame >= event.frame ? 'started' : undefined}>
                    P{event.player} · {event.move} · F{event.frame+1}
                  </span>
                ))}
              </div>
            )}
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
                {t.hud.window}: <b>{curWin ? `W${curWin.index}` : restLabel ?? '-'}</b>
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
              {(move.scene?.strongCharge?.[frame] ?? 0) > 0 && (
                <span className="hud-charge-pill">
                  {zh ? '蓄力' : 'Charge'} {move.scene!.strongCharge![frame]}f
                </span>
              )}
              {(() => {
                const armor =
                  move.scene?.armorState?.[frame] ??
                  (curWin?.invincibility === 3 ? 2 : curWin?.invincibility === 4 ? 1 : 0);
                if (armor === 2) {
                  return <span className="hud-armor-pill super">{zh ? '霸体' : 'Super Armor'}</span>;
                }
                if (armor === 1) {
                  const sv = move.scene?.softArmorValue?.[frame] ?? 0;
                  return (
                    <span className="hud-armor-pill soft">
                      {zh ? '软霸体' : 'Soft Armor'}
                      {sv > 0 ? ` (${sv})` : ''}
                    </span>
                  );
                }
                return null;
              })()}
              {(() => {
                const invul =
                  move.scene?.invincibilityState?.[frame] ??
                  (curWin?.invincibility === 1 ? 1 : curWin?.invincibility === 2 ? 2 : 0);
                if (invul === 1) {
                  return <span className="hud-invul-pill full">{zh ? '无敌' : 'Invincible'}</span>;
                }
                if (invul === 2) {
                  return <span className="hud-invul-pill proj">{zh ? '飞行道具无敌' : 'Proj. Invul'}</span>;
                }
                return null;
              })()}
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
