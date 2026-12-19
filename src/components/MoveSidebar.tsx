import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Code2, Crosshair, Flame, GitBranch, Hand, RefreshCw, Search, Shield, Sparkles, Star } from 'lucide-react';
import { MOVEMENT_SPRITES, STANDARD_MOVES } from '../engine/roaConstants';
import type { MoveCategoryKey, MoveData, RoAMod } from '../engine/types';
import { useI18n } from '../i18n';

interface MoveSidebarProps {
  mod: RoAMod | null;
  activeFormId: string;
  onSelectForm: (formId: string) => void;
  selectedMoveId: string | null;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onSelectMove: (moveId: string) => void;
}

const CAT_KEYS: MoveCategoryKey[] = [
  'normals',
  'strongs',
  'aerials',
  'specials',
  'extra',
  'taunts',
  'movement',
  'sprites',
];

const MOVEMENT_META_BY_KEY = new Map(MOVEMENT_SPRITES.map((m) => [m.key, m]));

export const MoveSidebar: React.FC<MoveSidebarProps> = ({
  mod,
  activeFormId,
  onSelectForm,
  selectedMoveId,
  isFavorite,
  onToggleFavorite,
  onSelectMove,
}) => {
  const { locale, t } = useI18n();
  const [search, setSearch] = useState('');
  const [activeCat, setActiveCat] = useState<'all' | MoveCategoryKey>('all');
  const [collapsedCats, setCollapsedCats] = useState<Partial<Record<MoveCategoryKey, boolean>>>({});

  const toggleCategory = (cat: MoveCategoryKey) => {
    setCollapsedCats((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const childrenByParent = useMemo(() => {
    const map = new Map<string, MoveData[]>();
    if (!mod) return map;
    for (const mv of mod.moves) {
      if (!mv.parentMoveId) continue;
      const arr = map.get(mv.parentMoveId) ?? [];
      arr.push(mv);
      map.set(mv.parentMoveId, arr);
    }
    return map;
  }, [mod]);

  const activeRootMoveId = useMemo(() => {
    if (!mod || !selectedMoveId) return selectedMoveId;
    const cur = mod.moves.find((m) => m.id === selectedMoveId);
    return cur?.parentMoveId ?? selectedMoveId;
  }, [mod, selectedMoveId]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: 0 };
    for (const k of CAT_KEYS) counts[k] = 0;
    if (!mod) return counts;
    for (const mv of mod.moves) {
      if (mv.parentMoveId) continue;
      counts.all++;
      counts[mv.category] = (counts[mv.category] ?? 0) + 1;
    }
    return counts;
  }, [mod]);

  const groupedMoves = useMemo(() => {
    if (!mod) return [];
    const kw = search.trim().toLowerCase();
    const groups = new Map<MoveCategoryKey, MoveData[]>();

    const matchesSearch = (mv: MoveData) => {
      const std = STANDARD_MOVES[mv.nameKey];
      const haystack = [
        mv.id,
        mv.displayName,
        mv.atkConst,
        mv.customName ?? '',
        std?.labelZh ?? '',
        std?.labelEn ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(kw);
    };

    for (const mv of mod.moves) {
      if (mv.parentMoveId) continue;
      if (activeCat !== 'all' && mv.category !== activeCat) continue;
      if (kw) {
        const kids = childrenByParent.get(mv.id) ?? [];
        if (!matchesSearch(mv) && !kids.some(matchesSearch)) continue;
      }
      const list = groups.get(mv.category) ?? [];
      list.push(mv);
      groups.set(mv.category, list);
    }

    return CAT_KEYS.filter((k) => groups.has(k)).map((k) => ({
      category: k,
      moves: groups.get(k)!,
    }));
  }, [mod, search, activeCat, childrenByParent]);

  const getLocalizedMoveName = (mv: MoveData): string => {
    const std = STANDARD_MOVES[mv.nameKey];
    if (std) {
      const base = locale === 'zh' ? std.labelZh : std.labelEn;
      return mv.customName ? `${base} · ${mv.customName}` : base;
    }
    const mov = MOVEMENT_META_BY_KEY.get(mv.nameKey);
    if (mov) {
      return locale === 'zh' ? mov.labelZh : mov.labelEn;
    }
    return mv.displayName;
  };

  return (
    <aside className="move-sidebar">
      {mod && (
        <div className="char-banner">
          {mod.portraitUrl || mod.previewUrl ? (
            <img
              className="char-banner-img"
              src={mod.portraitUrl || mod.previewUrl || ''}
              alt={mod.name}
            />
          ) : (
            <div className="char-banner-img placeholder">
              {mod.name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="char-banner-meta">
            <div className="char-banner-name-row">
              <div className="char-banner-name" title={mod.name}>
                {mod.name}
              </div>
              <button
                type="button"
                className={`star-btn ${isFavorite ? 'starred' : ''}`}
                onClick={onToggleFavorite}
                title={isFavorite ? t.library.favoriteRemove : t.library.favoriteAdd}
                aria-label={isFavorite ? t.library.favoriteRemove : t.library.favoriteAdd}
              >
                <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
              </button>
            </div>
            <div className="char-banner-id">
              {mod.numericId ? (
                <code>ID: {mod.numericId}</code>
              ) : mod.sourceKind === 'demo' ? (
                <code>Demo Template</code>
              ) : (
                <code>{mod.id}</code>
              )}
              {mod.author && <span className="char-banner-author">· {mod.author}</span>}
            </div>
            <div className="char-banner-pills">
              <span className="micro-pill">{mod.moves.filter((m) => m.kind === 'attack').length} atk</span>
              <span className="micro-pill">{mod.smallSprites ? '1x→2x' : '1x'}</span>
              <span className="micro-pill">v{mod.version}</span>
              {mod.parseStats.oversizedSprites > 0 && (
                <span className="micro-pill cyan" title={t.stats.oversizedRepacked}>
                  {mod.parseStats.oversizedSprites} &gt;8K
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {mod?.forms && mod.forms.length > 1 && (
        <div className="form-switcher" title={t.forms.tip}>
          <div className="form-switcher-head">
            <GitBranch size={12} />
            <span>{t.forms.label}</span>
          </div>
          <div className="form-pills">
            {mod.forms.map((f) => {
              const isActive = f.id === activeFormId;
              return (
                <button
                  key={f.id}
                  type="button"
                  className={`form-pill ${isActive ? 'active' : ''}`}
                  onClick={() => onSelectForm(f.id)}
                  title={f.triggerDesc || t.forms.tip}
                >
                  <span className="form-pill-name">
                    {f.isDefault ? t.forms.defaultName : f.label}
                  </span>
                  <span className="form-pill-count">{f.affectedAttacks}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="sidebar-controls">
        <div className="search-box">
          <Search size={13} className="search-icon" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
          />
        </div>

        <div className="cat-pills">
          <button
            className={`cat-pill ${activeCat === 'all' ? 'active' : ''}`}
            onClick={() => setActiveCat('all')}
          >
            {t.allCategories}
            <span className="cat-count">{categoryCounts.all}</span>
          </button>
          {CAT_KEYS.map((k) => {
            if (!categoryCounts[k]) return null;
            return (
              <button
                key={k}
                className={`cat-pill ${activeCat === k ? 'active' : ''}`}
                onClick={() => setActiveCat(k)}
              >
                {t.categories[k]}
                <span className="cat-count">{categoryCounts[k]}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="move-list-scroll">
        {groupedMoves.map(({ category, moves }) => {
          const isCollapsed = !search.trim() && activeCat === 'all' && Boolean(collapsedCats[category]);
          const hasSelected = moves.some((mv) => mv.id === activeRootMoveId);
          return (
            <div key={category} className={`move-group ${isCollapsed ? 'collapsed' : ''}`}>
              <button
                type="button"
                className={`move-group-header ${isCollapsed && hasSelected ? 'has-selected' : ''}`}
                onClick={() => toggleCategory(category)}
                aria-expanded={!isCollapsed}
              >
                <span className="move-group-title">
                  {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                  <span>{t.categories[category]}</span>
                </span>
                <span className="group-count">{moves.length}</span>
              </button>
              {!isCollapsed && moves.map((mv) => {
                const selected = mv.id === activeRootMoveId;
                const derivedKids = childrenByParent.get(mv.id);
                return (
                  <button
                    key={mv.id}
                    className={`move-row ${selected ? 'selected' : ''}`}
                    onClick={() => onSelectMove(mv.id)}
                  >
                    <div className="move-row-left">
                      <span className="move-row-name">{getLocalizedMoveName(mv)}</span>
                      {derivedKids && derivedKids.length > 0 && (
                        <span
                          className="move-row-derived-badge"
                          title={derivedKids.map((k) => getLocalizedMoveName(k)).join(' / ')}
                        >
                          +{derivedKids.length}
                        </span>
                      )}
                      <span className="move-row-icons">
                        {mv.tags?.includes('counter') && (
                          <span className="icon-dot emerald" title={t.moveTags.counter}>
                            <Shield size={11} />
                          </span>
                        )}
                        {mv.tags?.includes('grab') && (
                          <span className="icon-dot rose" title={t.moveTags.grab}>
                            <Hand size={11} />
                          </span>
                        )}
                        {mv.tags?.includes('stance') && (
                          <span className="icon-dot violet" title={t.moveTags.stance}>
                            <RefreshCw size={11} />
                          </span>
                        )}
                        {mv.tags?.includes('super') && (
                          <span className="icon-dot orange" title={t.moveTags.super}>
                            <Flame size={11} />
                          </span>
                        )}
                        {mv.hasProjectile && (
                          <span className="icon-dot cyan" title={t.hitboxTable.projectileTag}>
                            <Sparkles size={11} />
                          </span>
                        )}
                        {mv.hasDynamicLogic && (
                          <span className="icon-dot amber" title={t.scriptsPanel.dynamicTitle}>
                            <Code2 size={11} />
                          </span>
                        )}
                        {mv.chargeWindow !== null && (
                          <span className="icon-dot gold" title={t.windowTable.chargeTag}>
                            <Crosshair size={11} />
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="move-row-right">
                      {mv.startup !== null && (
                        <span className="frame-chip startup">F{mv.startup}</span>
                      )}
                      <span className="frame-chip total">{mv.totalFrames}f</span>
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </aside>
  );
};
