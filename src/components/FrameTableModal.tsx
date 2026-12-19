import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, FileSpreadsheet, Search, X } from 'lucide-react';
import { formatActiveSpans } from '../engine/frameMath';
import type { MoveCategoryKey, MoveData, RoAMod } from '../engine/types';
import { useI18n } from '../i18n';

type SortKey =
  | 'displayName'
  | 'startup'
  | 'activeFrameCount'
  | 'totalFrames'
  | 'totalFramesWhiff'
  | 'recovery'
  | 'landingLag'
  | 'maxDamage'
  | 'maxXReach'
  | 'maxUpReach'
  | 'hitboxes';

interface FrameTableModalProps {
  open: boolean;
  mod: RoAMod | null;
  onClose: () => void;
  onSelectMove: (moveId: string) => void;
  onCopyMarkdown: () => void;
  onDownloadCsv: () => void;
}

export const FrameTableModal: React.FC<FrameTableModalProps> = ({
  open,
  mod,
  onClose,
  onSelectMove,
  onCopyMarkdown,
  onDownloadCsv,
}) => {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | MoveCategoryKey>('all');
  const [sortKey, setSortKey] = useState<SortKey>('startup');
  const [sortAsc, setSortAsc] = useState(true);

  const attacks = useMemo(() => {
    if (!mod) return [];
    const kw = search.trim().toLowerCase();
    const list = mod.moves.filter((m) => {
      if (m.kind !== 'attack') return false;
      if (catFilter !== 'all' && m.category !== catFilter) return false;
      if (
        kw &&
        !m.displayName.toLowerCase().includes(kw) &&
        !m.atkConst.toLowerCase().includes(kw) &&
        !m.id.toLowerCase().includes(kw)
      ) {
        return false;
      }
      return true;
    });

    const getVal = (m: MoveData, key: SortKey): number | string => {
      switch (key) {
        case 'displayName':
          return m.displayName.toLowerCase();
        case 'startup':
          return m.startup ?? 9999;
        case 'activeFrameCount':
          return m.activeFrameCount;
        case 'totalFrames':
          return m.totalFrames;
        case 'totalFramesWhiff':
          return m.totalFramesWhiff;
        case 'recovery':
          return m.recovery ?? 9999;
        case 'landingLag':
          return m.landingLag ?? 9999;
        case 'maxDamage':
          return m.maxDamage;
        case 'maxXReach':
          return m.maxXReach ?? -9999;
        case 'maxUpReach':
          return m.maxUpReach ?? -9999;
        case 'hitboxes':
          return m.hitboxes.length;
      }
    };

    return [...list].sort((a, b) => {
      const va = getVal(a, sortKey);
      const vb = getVal(b, sortKey);
      const cmp =
        typeof va === 'string' && typeof vb === 'string'
          ? va.localeCompare(vb)
          : Number(va) - Number(vb);
      return sortAsc ? cmp : -cmp;
    });
  }, [mod, search, catFilter, sortKey, sortAsc]);

  if (!open || !mod) return null;

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(key === 'displayName' || key === 'startup' || key === 'totalFrames');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortAsc ? <ArrowUp size={11} /> : <ArrowDown size={11} />;
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>
              {mod.name} — {t.frameTableModal.title}
            </h2>
            <p className="modal-sub">{t.frameTableModal.clickRowHint}</p>
          </div>
          <div className="modal-header-actions">
            <button className="btn" onClick={onCopyMarkdown}>
              <Copy size={13} />
              <span>{t.frameTableModal.copyMd}</span>
            </button>
            <button className="btn" onClick={onDownloadCsv}>
              <FileSpreadsheet size={13} />
              <span>{t.frameTableModal.downloadCsv}</span>
            </button>
            <button className="btn btn-icon" onClick={onClose} title={t.frameTableModal.close}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-filters">
          <div className="search-box">
            <Search size={13} className="search-icon" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.frameTableModal.searchMove}
            />
          </div>

          <div className="cat-pills">
            {(['all', 'normals', 'strongs', 'aerials', 'specials', 'extra', 'taunts'] as const).map((k) => (
              <button
                key={k}
                className={`cat-pill ${catFilter === k ? 'active' : ''}`}
                onClick={() => setCatFilter(k)}
              >
                {k === 'all' ? t.allCategories : t.categories[k]}
              </button>
            ))}
          </div>
        </div>

        <div className="modal-table-wrap">
          <table className="summary-table">
            <thead>
              <tr>
                <th onClick={() => toggleSort('displayName')}>
                  <span>
                    {t.frameTableModal.move} {renderSortIcon('displayName')}
                  </span>
                </th>
                <th onClick={() => toggleSort('startup')}>
                  <span>
                    {t.frameTableModal.startup} {renderSortIcon('startup')}
                  </span>
                </th>
                <th onClick={() => toggleSort('activeFrameCount')}>
                  <span>
                    {t.frameTableModal.active} {renderSortIcon('activeFrameCount')}
                  </span>
                </th>
                <th onClick={() => toggleSort('totalFrames')}>
                  <span>
                    {t.frameTableModal.totalHit} {renderSortIcon('totalFrames')}
                  </span>
                </th>
                <th onClick={() => toggleSort('totalFramesWhiff')}>
                  <span>
                    {t.frameTableModal.totalWhiff} {renderSortIcon('totalFramesWhiff')}
                  </span>
                </th>
                <th onClick={() => toggleSort('recovery')}>
                  <span>
                    {t.frameTableModal.recovery} {renderSortIcon('recovery')}
                  </span>
                </th>
                <th onClick={() => toggleSort('landingLag')}>
                  <span>
                    {t.frameTableModal.landingLag} {renderSortIcon('landingLag')}
                  </span>
                </th>
                <th onClick={() => toggleSort('maxDamage')}>
                  <span>
                    {t.frameTableModal.maxDmg} {renderSortIcon('maxDamage')}
                  </span>
                </th>
                <th onClick={() => toggleSort('maxXReach')}>
                  <span>
                    {t.frameTableModal.reachX} {renderSortIcon('maxXReach')}
                  </span>
                </th>
                <th onClick={() => toggleSort('maxUpReach')}>
                  <span>
                    {t.frameTableModal.reachY} {renderSortIcon('maxUpReach')}
                  </span>
                </th>
                <th onClick={() => toggleSort('hitboxes')}>
                  <span>
                    {t.frameTableModal.hitboxes} {renderSortIcon('hitboxes')}
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {attacks.map((mv) => (
                <tr
                  key={mv.id}
                  className="clickable-row"
                  onClick={() => {
                    onSelectMove(mv.id);
                    onClose();
                  }}
                >
                  <td>
                    <strong>{mv.displayName}</strong>{' '}
                    <code className="muted-code">{mv.atkConst}</code>
                  </td>
                  <td className="text-blue">{mv.startup !== null ? `F${mv.startup}` : '-'}</td>
                  <td>{formatActiveSpans(mv.activeSpans)}</td>
                  <td>{mv.totalFrames}f</td>
                  <td className={mv.totalFramesWhiff !== mv.totalFrames ? 'violet-text' : ''}>
                    {mv.totalFramesWhiff}f
                  </td>
                  <td>{mv.recovery !== null ? `${mv.recovery}f` : '-'}</td>
                  <td>
                    {mv.landingLag !== null
                      ? `${mv.landingLag}f (${mv.landingLagWhiff}f)`
                      : '-'}
                  </td>
                  <td className="text-amber">{mv.maxDamage > 0 ? `${mv.maxDamage}%` : '-'}</td>
                  <td className="text-red">
                    {mv.maxXReach !== null ? `${mv.maxXReach >= 0 ? '+' : ''}${mv.maxXReach}px` : '-'}
                  </td>
                  <td className="text-cyan">
                    {mv.maxUpReach !== null ? `${mv.maxUpReach}px` : '-'}
                  </td>
                  <td>{mv.hitboxes.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
