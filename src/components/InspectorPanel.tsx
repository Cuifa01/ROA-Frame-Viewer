import React, { useState } from 'react';
import {
  AlertTriangle,
  Code2,
  GitBranch,
  Info,
  Layers,
  Sparkles,
  Swords,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { formatActiveSpans, getActiveHitboxes, getWindowAtFrame } from '../engine/frameMath';
import {
  ANGLE_FLIPPER_LABELS,
  CANCEL_TYPE_LABELS,
  INVINCIBILITY_LABELS,
  WINDOW_TYPE_LABELS,
} from '../engine/roaConstants';
import type { HitboxData, MoveData, RoAMod } from '../engine/types';
import { useI18n } from '../i18n';
import { HITBOX_COLORS, PROJECTILE_COLOR } from '../render/stageRenderer';

type InspectorTab = 'overview' | 'windows' | 'scripts' | 'character';

interface InspectorPanelProps {
  mod: RoAMod | null;
  move: MoveData | null;
  frame: number;
  whiffMode: boolean;
  hoveredHitboxIndex: number | null;
  selectedHitboxIndex: number | null;
  onSelectHitbox: (hbIndex: number | null) => void;
  onJumpToFrame: (frame: number, enableBranch?: boolean) => void;
}

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  mod,
  move,
  frame,
  whiffMode,
  hoveredHitboxIndex,
  selectedHitboxIndex,
  onSelectHitbox,
  onJumpToFrame,
}) => {
  const { locale, t } = useI18n();
  const [tab, setTab] = useState<InspectorTab>('overview');
  const [rawOpen, setRawOpen] = useState(false);

  if (!mod || !move) {
    return <aside className="inspector-panel empty" />;
  }

  const sceneFrame=(source:number)=>{
    const i=move.scene?.sourceFrames.indexOf(source)??-1;
    return i<0?source:i;
  };
  const curWin = getWindowAtFrame(move, frame, whiffMode);
  const activeHbSet = new Set(getActiveHitboxes(move, frame, whiffMode).map((h) => h.index));

  const shapeLabel = (s: number) => {
    if (s === 1) return t.hitboxTable.shapeRect;
    if (s === 2) return t.hitboxTable.shapeRoundRect;
    return t.hitboxTable.shapeCircle;
  };

  const cards=move.scene?.cards??move.hitboxes;
  const renderHitboxCard = (base: HitboxData) => {
    const spans:{start:number;end:number}[]=[];
    move.scene?.melee.forEach((row,i)=>{
      if(!row.some(h=>h.index===base.index)) return;
      const last=spans.at(-1);
      if(last && last.end===i-1) last.end=i;
      else spans.push({start:i,end:i});
    });
    const shots = base.type === 2 ? (move.scene?.shots.filter(s => s.hitbox.index === base.index) ?? []) : [];
    const current = shots.find(s => s.points[frame - s.start]) ?? shots[0];
    const hb = current?.points[frame - current.start]?.hitbox ?? current?.hitbox ?? base;
    const isProj = hb.type === 2;
    const col = isProj ? PROJECTILE_COLOR : HITBOX_COLORS[(hb.index - 1) % HITBOX_COLORS.length];
    const isActiveNow = activeHbSet.has(hb.index);
    const isFocused = hoveredHitboxIndex === hb.index || selectedHitboxIndex === hb.index;
    const s = whiffMode ? hb.whiffStartFrame : hb.startFrame;
    const e = whiffMode ? hb.whiffEndFrame : hb.endFrame;
    const frameRange = spans.length ? spans.map(r=>`F${r.start+1}–${r.end+1}`).join(' / ') : current ? shots.map(s=>'F'+(s.start+1)).join(' / ')+' · '+current.points.length+'f' :
      hb.dynamicOnly || s === null || e === null ? t.hitboxTable.dynamic : `F${s + 1}–${e + 1} (${hb.lifetime}f)`;
    const flipperText = ANGLE_FLIPPER_LABELS[hb.angleFlipper]?.[locale] ?? String(hb.angleFlipper);

    return (
      <div
        key={hb.index}
        className={`hb-card ${isActiveNow ? 'active-now' : ''} ${isFocused ? 'focused' : ''}`}
        style={{ borderLeftColor: col.stroke }}
        onClick={() => {
          if (spans.length) {
            onSelectHitbox(hb.index);
            onJumpToFrame((spans.find(r=>r.start>frame)??spans[0]).start);
          } else if (current) {
            onSelectHitbox(hb.index);
            onJumpToFrame((shots.find(s=>s.start>frame)??shots[0]).start);
          } else if (hb.dynamicOnly) {
            onSelectHitbox(selectedHitboxIndex === hb.index ? null : hb.index);
          } else {
            onSelectHitbox(hb.index);
            if (s !== null) {
              const targetWin = hb.window ? move.windows.find((w) => w.index === hb.window) : null;
              onJumpToFrame(sceneFrame(s), Boolean(targetWin?.isBranch));
            }
          }
        }}
      >
        <div className="hb-card-head">
          <div className="hb-card-title">
            <span className="hb-dot" style={{ backgroundColor: col.stroke }} />
            <strong>{hb.name}</strong>
            {hb.sourcePlayer && <span className="chip cyan">{locale==='zh'?'附属':'Extra'} P{hb.sourcePlayer} #{hb.sourceIndex}</span>}
            {!hb.sourcePlayer && hb.sourceAttack && <span className="chip cyan">{hb.sourceAttack} #{hb.sourceIndex}</span>}
            {isProj && <span className="chip cyan">{t.hitboxTable.projectileTag}</span>}
            {hb.inheritedFrom !== null && (
              <span className="chip muted" title={`${t.hitboxTable.inheritedFrom} #${hb.inheritedFrom}`}>
                <GitBranch size={10} />#{hb.inheritedFrom}
              </span>
            )}
          </div>
          <span className={`hb-frame-badge ${hb.dynamicOnly ? 'dyn' : ''}`}>
            {hb.dynamicOnly && !current && !spans.length
              ? `${t.hitboxTable.dynamic} · ${selectedHitboxIndex === hb.index ? t.hitboxTable.dynPreviewActive : t.hitboxTable.dynPreviewHint}`
              : frameRange}
          </span>
        </div>

        <div className="hb-metrics">
          <div className="hb-kv">
            <span>DMG</span>
            <b className="text-red">{hb.damage}%</b>
          </div>
          <div className="hb-kv">
            <span>BKB + KBS</span>
            <b>
              {hb.bkb} + {hb.kbs}×
            </b>
          </div>
          <div className="hb-kv">
            <span>Hitpause</span>
            <b>
              {hb.baseHitpause}
              {hb.extraHitpause ? `+${hb.extraHitpause}` : ''}f
              {hb.hitpauseScaling ? ` (${hb.hitpauseScaling}×)` : ''}
            </b>
          </div>
          <div className="hb-kv">
            <span>Hitstun</span>
            <b>{hb.hitstunMultiplier}×</b>
          </div>
          <div className={`hb-kv ${hb.angleFlipper ? 'full-row' : ''}`}>
            <span>Angle</span>
            <b>
              {hb.angle}°{hb.angleFlipper ? ` · ${flipperText}` : ''}
            </b>
          </div>
          <div className="hb-kv full-row">
            <span>Prio / Group / Shape</span>
            <b>
              P{hb.priority} · G{hb.group} · {shapeLabel(hb.shape)}
            </b>
          </div>
        </div>

        <div className="hb-bounds">
          <span>
            X: <b>{hb.xMin}</b> ~ <b>{hb.xMax}</b> px
          </span>
          <span>
            Y: <b>{hb.yTop}</b> ~ <b>{hb.yBot}</b> px
          </span>
          <span>
            ({hb.w}×{hb.h})
          </span>
        </div>

        {isProj && hb.projectile && (
          <div className="hb-proj-meta">
            <Sparkles size={11} />
            <span>
              {t.hitboxTable.projSpeed}: ({hb.projectile.hspeed}, {hb.projectile.vspeed})
            </span>
            <span>
              {t.hitboxTable.projGravity}: {hb.projectile.gravity}
            </span>
            {hb.projectile.spriteName && <code>{hb.projectile.spriteName}</code>}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="inspector-panel">
      <div className="inspector-tabs">
        <button
          className={`tab-btn ${tab === 'overview' ? 'active' : ''}`}
          onClick={() => setTab('overview')}
        >
          <Swords size={13} />
          <span>{t.tabs.overview}</span>
        </button>
        <button
          className={`tab-btn ${tab === 'windows' ? 'active' : ''}`}
          onClick={() => setTab('windows')}
        >
          <Layers size={13} />
          <span>{t.tabs.windows}</span>
        </button>
        <button
          className={`tab-btn ${tab === 'scripts' ? 'active' : ''}`}
          onClick={() => setTab('scripts')}
        >
          <Code2 size={13} />
          <span>{t.tabs.scripts}</span>
          {move.dynamicSnippets.length > 0 && (
            <span className="tab-count">{move.dynamicSnippets.length}</span>
          )}
        </button>
        <button
          className={`tab-btn ${tab === 'character' ? 'active' : ''}`}
          onClick={() => setTab('character')}
        >
          <Info size={13} />
          <span>{t.tabs.character}</span>
        </button>
      </div>

      <div className="inspector-body">
        {tab === 'overview' && (
          <>
            <div className="panel-card">
              <div className="move-header-line">
                <h3>{move.displayName}</h3>
                <code>{move.atkConst}</code>
              </div>

              <div className="kpi-grid">
                <div className="kpi-box">
                  <div className="kpi-k">{t.stats.startup}</div>
                  <div className="kpi-v blue">
                    {move.startup !== null ? `F${move.startup}` : t.stats.noHitbox}
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-k">{t.stats.activeFrames}</div>
                  <div className="kpi-v red">
                    {move.activeSpans.length > 0
                      ? `${formatActiveSpans(move.activeSpans)}`
                      : '-'}
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-k">{t.stats.totalFrames}</div>
                  <div className="kpi-v">
                    {move.totalFrames}f
                    {move.totalFramesWhiff !== move.totalFrames && (
                      <span className="kpi-sub violet"> / {move.totalFramesWhiff}f</span>
                    )}
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-k">{t.stats.recovery}</div>
                  <div className="kpi-v">
                    {move.recovery !== null ? `${move.recovery}f` : '-'}
                    {move.recoveryWhiff !== null && move.recoveryWhiff !== move.recovery && (
                      <span className="kpi-sub violet"> / {move.recoveryWhiff}f</span>
                    )}
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-k">{t.stats.landingLag}</div>
                  <div className="kpi-v">
                    {move.landingLag !== null ? `${move.landingLag}f` : '-'}
                    {move.landingLagWhiff !== null && (
                      <span className="kpi-sub violet"> / {move.landingLagWhiff}f</span>
                    )}
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-k">{t.stats.maxDamage}</div>
                  <div className="kpi-v amber">
                    {move.maxDamage > 0 ? `${move.maxDamage}%` : '-'}
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-k">{t.stats.maxXReach}</div>
                  <div className="kpi-v red">
                    {move.maxXReach !== null ? `${move.maxXReach} px` : '-'}
                  </div>
                </div>
                <div className="kpi-box">
                  <div className="kpi-k">{t.stats.maxUpReach}</div>
                  <div className="kpi-v cyan">
                    {move.maxUpReach !== null ? `${move.maxUpReach} px` : '-'}
                  </div>
                </div>
              </div>

              <div className="meta-footer">
                <div>
                  <span>{t.stats.sourceFile}:</span> <code>{move.sourceFile}</code>
                </div>
                {move.sprite && (
                  <div>
                    <span>{t.stats.spriteInfo}:</span>{' '}
                    <code>
                      {move.sprite.fileName} ({move.sprite.frameW}×{move.sprite.frameH} × {move.sprite.frames}f,{' '}
                      {mod.drawScale}×)
                    </code>
                  </div>
                )}
                <div className="meta-badges">
                  {move.chargeWindow !== null && (
                    <span className="chip amber">
                      {t.stats.chargeWindow}: W{move.chargeWindow}
                    </span>
                  )}
                  {move.offLedge && <span className="chip muted">{t.stats.offLedge}</span>}
                  {move.spriteOffsetIsFallback && (
                    <span className="chip amber">{t.stats.offsetFallback}</span>
                  )}
                  {move.hurtboxIsFallback && (
                    <span className="chip muted">{t.stats.hurtboxFallback}</span>
                  )}
                </div>
              </div>
            </div>

            {move.warnings.length > 0 && (
              <div className="warn-banner">
                <Info size={14} />
                <div>
                  {move.warnings.map((w, idx) => (
                    <div key={idx}>{w}</div>
                  ))}
                </div>
              </div>
            )}

            {move.hasDynamicLogic && (
              <button className="warn-banner clickable" onClick={() => setTab('scripts')}>
                <AlertTriangle size={14} />
                <span>{t.scriptsPanel.dynamicNote}</span>
              </button>
            )}

            <div className="section-title">
              <span>{t.hitboxTable.title}</span>
              <span className="section-count">{cards.length}</span>
            </div>

            {cards.length > 0 ? (
              <div className="hb-list">{cards.map(renderHitboxCard)}</div>
            ) : (
              <div className="empty-hint">{t.hitboxTable.noHitboxes}</div>
            )}
          </>
        )}

        {tab === 'windows' && (
          <div className="panel-card">
            <div className="card-head-row">
              <h3>{t.windowTable.title}</h3>
              <span className="section-count">{move.windows.length}</span>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t.windowTable.win}</th>
                  <th>{t.windowTable.frames}</th>
                  <th>{t.windowTable.len}</th>
                  <th>{t.windowTable.anim}</th>
                  <th>{t.windowTable.vel}</th>
                </tr>
              </thead>
              <tbody>
                {move.windows.map((w) => {
                  const isCurrent = curWin?.index === w.index;
                  const s = whiffMode ? w.whiffStartFrame : w.startFrame;
                  const e = whiffMode ? w.whiffEndFrame : w.endFrame;
                  const flags: string[] = [];
                  if (w.isBranch) flags.push(t.windowTable.branchTag);
                  if (move.chargeWindow === w.index) flags.push(t.windowTable.chargeTag);
                  if (w.hasWhifflag) flags.push(t.windowTable.whiffTag);
                  if (w.cancelType > 0) {
                    const cl = CANCEL_TYPE_LABELS[w.cancelType]?.[locale] ?? `C${w.cancelType}`;
                    flags.push(`${cl} @f${w.cancelFrame}`);
                  }
                  if (w.invincibility > 0) {
                    flags.push(INVINCIBILITY_LABELS[w.invincibility]?.[locale] ?? `Inv${w.invincibility}`);
                  }
                  if (w.windowType > 1) {
                    flags.push(WINDOW_TYPE_LABELS[w.windowType]?.[locale] ?? `T${w.windowType}`);
                  }
                  if (w.gotoWindow !== null) {
                    flags.push(`${t.windowTable.gotoTag} W${w.gotoWindow}`);
                  }

                  return (
                    <tr
                      key={w.index}
                      className={`clickable-row ${isCurrent ? 'hl-win' : ''} ${w.isBranch ? 'branch-win-row' : ''}`}
                      onClick={() => onJumpToFrame(sceneFrame(s), Boolean(w.isBranch))}
                    >
                      <td>
                        <strong>W{w.index}</strong>
                        {flags.length > 0 && (
                          <div className="win-flags">
                            {flags.map((fl, i) => (
                              <span key={i} className="win-flag-chip">
                                {fl}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td>
                        {s + 1}–{e + 1}
                      </td>
                      <td>
                        {w.length}f
                        {w.hasWhifflag && <span className="violet-text"> ({w.whiffLength}f)</span>}
                      </td>
                      <td>
                        #{w.animStart} (+{w.animFrames})
                      </td>
                      <td>
                        {w.hspeed || w.vspeed ? `${w.hspeed} / ${w.vspeed}` : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'scripts' && (
          <div className="scripts-stack">
            <div className="section-title">
              <span>{t.scriptsPanel.dynamicTitle}</span>
              <span className="section-count">{move.dynamicSnippets.length}</span>
            </div>

            {move.dynamicSnippets.length > 0 ? (
              move.dynamicSnippets.map((sn, idx) => (
                <div key={idx} className="code-card">
                  <div className="code-card-head">
                    <code>{sn.file}</code>
                    <span>
                      L{sn.startLine}–L{sn.endLine}
                    </span>
                  </div>
                  <pre className="code-pre">
                    <code>{sn.code}</code>
                  </pre>
                </div>
              ))
            ) : (
              <div className="empty-hint">{t.scriptsPanel.noDynamic}</div>
            )}

            {move.rawSource && (
              <div className="code-card">
                <button
                  className="code-card-head toggle"
                  onClick={() => setRawOpen((v) => !v)}
                >
                  <span className="flex-row">
                    {rawOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    <strong>{t.scriptsPanel.rawAttackSource}</strong>
                  </span>
                  <code>{move.sourceFile}</code>
                </button>
                {rawOpen && (
                  <pre className="code-pre">
                    <code>{move.rawSource}</code>
                  </pre>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'character' && (
          <div className="char-info-stack">
            <div className="panel-card">
              <h3>{t.charPanel.metadata}</h3>
              <div className="kv-list">
                <div>
                  <span>{t.charPanel.author}</span>
                  <b>{mod.author || '-'}</b>
                </div>
                <div>
                  <span>{t.charPanel.version}</span>
                  <b>v{mod.version}</b>
                </div>
                <div>
                  <span>{t.charPanel.scale}</span>
                  <b>{mod.smallSprites ? t.charPanel.smallSpritesOn : t.charPanel.smallSpritesOff}</b>
                </div>
              </div>
              {mod.description && <p className="char-desc">{mod.description}</p>}
            </div>

            <div className="panel-card">
              <h3>{t.charPanel.movementStats}</h3>
              <div className="stats-two-col">
                {[
                  ['char_height', mod.stats.charHeight],
                  ['knockback_adj', mod.stats.knockbackAdj],
                  ['walk_speed', mod.stats.walkSpeed],
                  ['initial_dash_speed', mod.stats.initialDashSpeed],
                  ['dash_speed', mod.stats.dashSpeed],
                  ['ground_friction', mod.stats.groundFriction],
                  ['air_max_speed', mod.stats.airMaxSpeed],
                  ['air_accel', mod.stats.airAccel],
                  ['gravity_speed', mod.stats.gravitySpeed],
                  ['hitstun_grav', mod.stats.hitstunGrav],
                  ['max_fall', mod.stats.maxFall],
                  ['fast_fall', mod.stats.fastFall],
                  ['jump_speed', mod.stats.jumpSpeed],
                  ['short_hop_speed', mod.stats.shortHopSpeed],
                  ['djump_speed', mod.stats.djumpSpeed],
                  ['max_djumps', mod.stats.maxDjumps],
                  ['walljump_hsp', mod.stats.walljumpHsp],
                  ['walljump_vsp', mod.stats.walljumpVsp],
                ]
                  .filter(([, v]) => v !== null)
                  .map(([k, v]) => (
                    <div key={String(k)} className="stat-mini-row">
                      <code>{k}</code>
                      <b>{String(v)}</b>
                    </div>
                  ))}
              </div>
            </div>

            <div className="panel-card">
              <h3>{t.charPanel.parserSummary}</h3>
              <div className="kv-list">
                <div>
                  <span>{t.charPanel.attacksParsed}</span>
                  <b>
                    {mod.parseStats.attackFilesTotal} / {mod.parseStats.attacksExtracted}
                  </b>
                </div>
                <div>
                  <span>{t.charPanel.spritesIndexed}</span>
                  <b>{mod.parseStats.spritesIndexed}</b>
                </div>
                <div>
                  <span>{t.charPanel.oversizedFixed}</span>
                  <b>{mod.parseStats.oversizedSprites}</b>
                </div>
                <div>
                  <span>{t.charPanel.parseTime}</span>
                  <b>{mod.parseStats.parseMs} ms</b>
                </div>
              </div>
            </div>

            <div className="panel-card">
              <div className="card-head-row">
                <h3>{t.charPanel.diagnostics}</h3>
                <span className="section-count">{mod.diagnostics.length}</span>
              </div>
              {mod.diagnostics.length === 0 ? (
                <div className="empty-hint ok">{t.charPanel.noDiagnostics}</div>
              ) : (
                <div className="diag-list">
                  {mod.diagnostics.slice(0, 30).map((d, i) => (
                    <div key={i} className={`diag-row ${d.level}`}>
                      <code>{d.file}</code>
                      <span>{d.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
