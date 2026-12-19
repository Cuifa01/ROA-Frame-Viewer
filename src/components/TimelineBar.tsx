import React, { useMemo } from 'react';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import {
  getActiveHitboxes,
  getEffectiveTotalFrames,
  getWindowAtFrame,
} from '../engine/frameMath';
import type { MoveData } from '../engine/types';
import { useI18n } from '../i18n';

interface TimelineBarProps {
  move: MoveData | null;
  frame: number;
  playing: boolean;
  speed: number;
  whiffMode: boolean;
  onTogglePlay: () => void;
  onStep: (delta: number) => void;
  onSeek: (frame: number) => void;
  onChangeSpeed: (speed: number) => void;
}

export const TimelineBar: React.FC<TimelineBarProps> = ({
  move,
  frame,
  playing,
  speed,
  whiffMode,
  onTogglePlay,
  onStep,
  onSeek,
  onChangeSpeed,
}) => {
  const { t } = useI18n();

  const totalFrames = getEffectiveTotalFrames(move, whiffMode);

  const cells = useMemo(() => {
    if (!move || totalFrames <= 0) return [];
    const firstActive = move.scene ? move.scene.sourceFrames.findIndex((_,i) =>
      getActiveHitboxes(move,i,whiffMode).length>0) : (move.startup !== null ? move.startup - 1 : Infinity);
    const firstBranchWin = move.windows.find((w) => w.isBranch);
    const firstBranchStart = firstBranchWin
      ? whiffMode
        ? firstBranchWin.whiffStartFrame
        : firstBranchWin.startFrame
      : -1;

    const out: Array<{
      index: number;
      phase: 'startup' | 'charge' | 'active' | 'recovery' | 'whiff' | 'branch';
      winIndex: number | null;
      isWinStart: boolean;
      isBranchStart: boolean;
    }> = [];

    for (let f = 0; f < totalFrames; f++) {
      const w = getWindowAtFrame(move, f, whiffMode);
      const wStart = w ? (whiffMode ? w.whiffStartFrame : w.startFrame) : -1;
      const isWinStart = w !== null && (move.scene?.sourceFrames[f]??f) === wStart;
      const isBranchStart = firstBranchStart >= 0 && f === firstBranchStart;
      const active = getActiveHitboxes(move, f, whiffMode).length > 0;
      const isWhiffExtension =
        whiffMode && w !== null && w.hasWhifflag && f >= w.whiffStartFrame + w.length;

      let phase: 'startup' | 'charge' | 'active' | 'recovery' | 'whiff' | 'branch' = 'recovery';
      if (active) phase = 'active';
      else if (isWhiffExtension) phase = 'whiff';
      else if (w?.isBranch) phase = 'branch';
      else if (w && move.chargeWindow === w.index) phase = 'charge';
      else if (f < firstActive && firstActive !== Infinity) phase = 'startup';

      out.push({
        index: f,
        phase,
        winIndex: w ? w.index : null,
        isWinStart,
        isBranchStart,
      });
    }
    return out;
  }, [move, totalFrames, whiffMode]);

  return (
    <div className="timeline-bar">
      <div className="timeline-controls">
        <button className="btn btn-primary btn-play" onClick={onTogglePlay}>
          {playing ? <Pause size={13} /> : <Play size={13} />}
          <span>{playing ? t.timeline.pause : t.timeline.play}</span>
        </button>

        <div className="step-group">
          <button className="btn btn-icon" onClick={() => onStep(-1)} title={`${t.timeline.prev} (←)`}>
            <SkipBack size={13} />
          </button>
          <button className="btn btn-icon" onClick={() => onStep(1)} title={`${t.timeline.next} (→)`}>
            <SkipForward size={13} />
          </button>
        </div>

        <select
          className="speed-select"
          value={String(speed)}
          onChange={(e) => onChangeSpeed(parseFloat(e.target.value))}
        >
          <option value="0.1">0.1×</option>
          <option value="0.25">0.25×</option>
          <option value="0.5">0.5×</option>
          <option value="1">1× (60fps)</option>
        </select>

        <div className="frame-readout">
          <span className="frame-num">
            {t.timeline.frame} <strong>{totalFrames > 0 ? frame + 1 : 0}</strong> / {totalFrames}
          </span>
          {move && move.totalFramesWhiff !== move.totalFrames && (
            <span className={`mode-pill ${whiffMode ? 'whiff' : 'hit'}`}>
              {whiffMode ? t.timeline.whiffMode : t.timeline.hitMode}
            </span>
          )}
        </div>

        <div className="timeline-legend">
          <span>
            <i className="leg-dot startup" />
            {t.timeline.startup}
          </span>
          <span>
            <i className="leg-dot charge" />
            {t.timeline.charge}
          </span>
          <span>
            <i className="leg-dot active" />
            {t.timeline.active}
          </span>
          <span>
            <i className="leg-dot recovery" />
            {t.timeline.recovery}
          </span>
          {whiffMode && (
            <span>
              <i className="leg-dot whiff" />
              {t.timeline.whiffExtra}
            </span>
          )}
        </div>
      </div>

      <input
        type="range"
        className="timeline-slider"
        min={0}
        max={Math.max(0, totalFrames - 1)}
        value={Math.min(frame, Math.max(0, totalFrames - 1))}
        onChange={(e) => onSeek(parseInt(e.target.value, 10) || 0)}
      />

      <div className="frame-strip">
        {cells.map((c) => (
          <button
            key={c.index}
            className={`f-cell ${c.phase} ${c.index === frame ? 'current' : ''} ${c.isWinStart && c.index > 0 ? 'win-start' : ''} ${c.isBranchStart ? 'branch-start' : ''}`}
            onClick={() => onSeek(c.index)}
            title={`F${c.index + 1}${c.winIndex ? ` · W${c.winIndex}` : ''}`}
          >
            {c.isWinStart && c.winIndex !== null ? (
              <span className="f-win-tag">W{c.winIndex}</span>
            ) : (c.index + 1) % 5 === 0 ? (
              <span className="f-num-tag">{c.index + 1}</span>
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
};
