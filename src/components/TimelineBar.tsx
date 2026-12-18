import React, { useMemo } from 'react';
import { GitBranch, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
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
  showBranchWindows: boolean;
  onToggleBranchWindows: () => void;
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
  showBranchWindows,
  onToggleBranchWindows,
  onTogglePlay,
  onStep,
  onSeek,
  onChangeSpeed,
}) => {
  const { t } = useI18n();

  const totalFrames = getEffectiveTotalFrames(move, whiffMode, showBranchWindows);

  const branchRangeLabel = useMemo(() => {
    if (!move || move.branchWindowCount <= 0) return null;
    const branchWins = move.windows.filter((w) => w.isBranch);
    if (branchWins.length === 0) return null;
    const first = branchWins[0].index;
    const last = branchWins[branchWins.length - 1].index;
    return first === last ? `W${first}` : `W${first}–W${last}`;
  }, [move]);

  const cells = useMemo(() => {
    if (!move || totalFrames <= 0) return [];
    const firstActive = move.startup !== null ? move.startup - 1 : Infinity;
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
      const isWinStart = w !== null && f === wStart;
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
          {branchRangeLabel && (
            <button
              type="button"
              className={`branch-toggle-btn ${showBranchWindows ? 'on' : ''}`}
              onClick={onToggleBranchWindows}
              title={`${t.timeline.branchToggle} (${branchRangeLabel})`}
            >
              <GitBranch size={11} />
              <span>
                {showBranchWindows ? '' : '+'}
                {t.timeline.branchToggle} ({branchRangeLabel})
              </span>
            </button>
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
          {showBranchWindows && branchRangeLabel && (
            <span>
              <i className="leg-dot branch" />
              {t.timeline.branchPhase}
            </span>
          )}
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
