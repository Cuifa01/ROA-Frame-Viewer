import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  Download,
  FolderOpen,
  Search,
  Square,
  Star,
  StopCircle,
  Trash2,
  X,
} from 'lucide-react';
import { scoreCharacterMatch } from '../engine/charSearch';
import type { RoAMod } from '../engine/types';
import { useI18n } from '../i18n';
import type { LibraryModEntry } from '../io/folderImporter';

export interface BatchImportProgress {
  done: number;
  total: number;
  currentName: string;
}

interface CharacterLibraryModalProps {
  open: boolean;
  onClose: () => void;
  loadedMods: RoAMod[];
  activeModId: string | null;
  libraryName: string | null;
  libraryEntries: LibraryModEntry[];
  favoriteKeys: Set<string>;
  getFavoriteKey: (item: { id: string; numericId: string | null }) => string;
  onToggleFavorite: (key: string, libEntry?: LibraryModEntry) => void;
  onExportFavorites: () => void;
  onImportFavoritesFile: (file: File) => void;
  batchProgress: BatchImportProgress | null;
  onSelectLoadedMod: (modId: string) => void;
  onRemoveLoadedMod: (modId: string) => void;
  onClearImportedMods: () => void;
  onSelectLibraryEntry: (entry: LibraryModEntry) => void;
  onBatchImportEntries: (entries: LibraryModEntry[]) => void;
  onCancelBatchImport: () => void;
  onOpenFolder: () => void;
}

const LazyLibraryCard: React.FC<{
  entry: LibraryModEntry;
  isCurrent: boolean;
  isLoaded: boolean;
  isChecked: boolean;
  isFavorite: boolean;
  disabled: boolean;
  onToggleCheck: () => void;
  onToggleFavorite: () => void;
  onOpenSingle: () => void;
}> = ({
  entry,
  isCurrent,
  isLoaded,
  isChecked,
  isFavorite,
  disabled,
  onToggleCheck,
  onToggleFavorite,
  onOpenSingle,
}) => {
  const { t } = useI18n();
  const [thumb, setThumb] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const el = cardRef.current;
    if (!el) return;

    const loadThumb = () => {
      void entry.getThumbUrl().then((url) => {
        if (active && url) setThumb(url);
      });
    };

    if (typeof IntersectionObserver !== 'undefined') {
      const obs = new IntersectionObserver(
        (items) => {
          if (items.some((it) => it.isIntersecting)) {
            obs.disconnect();
            loadThumb();
          }
        },
        { rootMargin: '140px' },
      );
      obs.observe(el);
      return () => {
        active = false;
        obs.disconnect();
      };
    }

    loadThumb();
    return () => {
      active = false;
    };
  }, [entry]);

  const typeTag =
    entry.modType === 0
      ? null
      : entry.modType === 1
        ? t.library.typeBuddy
        : entry.modType === 2
          ? t.library.typeStage
          : t.library.typeOther;

  return (
    <div
      ref={cardRef}
      className={`char-lib-card ${isCurrent ? 'current' : ''} ${isLoaded ? 'loaded' : ''} ${isChecked ? 'checked' : ''}`}
      onClick={() => {
        if (!disabled) onOpenSingle();
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
          e.preventDefault();
          onOpenSingle();
        }
      }}
    >
      <button
        type="button"
        className={`card-check-btn ${isChecked ? 'on' : ''}`}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          onToggleCheck();
        }}
        aria-label={`Select ${entry.name}`}
      >
        {isChecked ? <CheckSquare size={15} /> : <Square size={15} />}
      </button>

      {thumb ? (
        <img className="char-lib-thumb" src={thumb} alt={entry.name} />
      ) : (
        <div className="char-lib-thumb placeholder">
          {entry.name.slice(0, 2).toUpperCase()}
        </div>
      )}

      <div className="char-lib-info">
        <div className="char-lib-name-row">
          <span className="char-lib-name" title={entry.name}>
            {entry.name}
          </span>
          {isCurrent ? (
            <span className="lib-badge crimson">{t.library.currentTag}</span>
          ) : isLoaded ? (
            <span className="lib-badge emerald">{t.library.loadedTag}</span>
          ) : null}
          {!entry.finished && entry.modType === 0 && (
            <span className="lib-badge amber">{t.library.wipTag}</span>
          )}
          {typeTag && <span className="lib-badge muted">{typeTag}</span>}
        </div>

        <div className="char-lib-id-row">
          {entry.numericId ? (
            <code className="char-lib-id">ID: {entry.numericId}</code>
          ) : (
            <code className="char-lib-id">{entry.id}</code>
          )}
          {entry.author && <span className="char-lib-author">· {entry.author}</span>}
        </div>
      </div>

      <button
        type="button"
        className={`star-btn ${isFavorite ? 'starred' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite();
        }}
        title={isFavorite ? t.library.favoriteRemove : t.library.favoriteAdd}
        aria-label={isFavorite ? t.library.favoriteRemove : t.library.favoriteAdd}
      >
        <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
      </button>
    </div>
  );
};

export const CharacterLibraryModal: React.FC<CharacterLibraryModalProps> = ({
  open,
  onClose,
  loadedMods,
  activeModId,
  libraryName,
  libraryEntries,
  favoriteKeys,
  getFavoriteKey,
  onToggleFavorite,
  onExportFavorites,
  onImportFavoritesFile,
  batchProgress,
  onSelectLoadedMod,
  onRemoveLoadedMod,
  onClearImportedMods,
  onSelectLibraryEntry,
  onBatchImportEntries,
  onCancelBatchImport,
  onOpenFolder,
}) => {
  const { t } = useI18n();
  const [tab, setTab] = useState<'library' | 'loaded'>(
    libraryEntries.length > 0 ? 'library' : 'loaded',
  );
  const [search, setSearch] = useState('');
  const [onlyChars, setOnlyChars] = useState(true);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(120);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const favImportRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (libraryEntries.length > 0) {
      setTab('library');
      setVisibleLimit(120);
      setSelectedIds(new Set());
    }
  }, [libraryEntries]);

  useEffect(() => {
    setVisibleLimit(120);
  }, [search, onlyChars, onlyFavorites, tab]);

  const loadedIds = useMemo(() => new Set(loadedMods.map((m) => m.id)), [loadedMods]);

  const filteredLibrary = useMemo(() => {
    const kw = search.trim();
    const scored: Array<{ item: LibraryModEntry; score: number }> = [];
    for (const e of libraryEntries) {
      if (onlyChars && e.modType !== 0) continue;
      if (onlyFavorites && !favoriteKeys.has(getFavoriteKey(e))) continue;
      const sc = kw ? scoreCharacterMatch(e, kw) : 1;
      if (sc <= 0) continue;
      scored.push({ item: e, score: sc });
    }
    // When searching, rank by relevance score (favorites slightly boosted);
    // when not searching, pin favorites at top and sort alphabetically by character name.
    scored.sort((a, b) => {
      const fa = favoriteKeys.has(getFavoriteKey(a.item)) ? 1 : 0;
      const fb = favoriteKeys.has(getFavoriteKey(b.item)) ? 1 : 0;
      if (!kw && fa !== fb) return fb - fa;
      if (kw && a.score !== b.score) return b.score - a.score;
      if (fa !== fb) return fb - fa;
      return a.item.name.localeCompare(b.item.name, undefined, { sensitivity: 'base' });
    });
    return scored.map((s) => s.item);
  }, [libraryEntries, search, onlyChars, onlyFavorites, favoriteKeys, getFavoriteKey]);

  const filteredLoaded = useMemo(() => {
    const kw = search.trim();
    const scored: Array<{ item: RoAMod; score: number }> = [];
    for (const m of loadedMods) {
      if (onlyFavorites && !favoriteKeys.has(getFavoriteKey(m))) continue;
      const sc = kw ? scoreCharacterMatch(m, kw) : 1;
      if (sc <= 0) continue;
      scored.push({ item: m, score: sc });
    }
    scored.sort((a, b) => {
      const fa = favoriteKeys.has(getFavoriteKey(a.item)) ? 1 : 0;
      const fb = favoriteKeys.has(getFavoriteKey(b.item)) ? 1 : 0;
      if (!kw && fa !== fb) return fb - fa;
      if (kw && a.score !== b.score) return b.score - a.score;
      return fb - fa;
    });
    return scored.map((s) => s.item);
  }, [loadedMods, search, onlyFavorites, favoriteKeys, getFavoriteKey]);

  if (!open) return null;

  const isBatchRunning = batchProgress !== null;
  const charCountInLib = libraryEntries.filter((e) => e.modType === 0).length;
  const favCountInCurrentTab =
    tab === 'library'
      ? libraryEntries.filter(
          (e) => (!onlyChars || e.modType === 0) && favoriteKeys.has(getFavoriteKey(e)),
        ).length
      : loadedMods.filter((m) => favoriteKeys.has(getFavoriteKey(m))).length;
  const unloadedFiltered = filteredLibrary.filter((e) => !loadedIds.has(e.id));
  const selectedEntries = filteredLibrary.filter((e) => selectedIds.has(e.id));
  const hasNonDemoLoaded = loadedMods.some((m) => m.sourceKind !== 'demo');

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds(new Set(filteredLibrary.map((e) => e.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const pct =
    batchProgress && batchProgress.total > 0
      ? Math.round((batchProgress.done / batchProgress.total) * 100)
      : 0;

  return (
    <div className="modal-backdrop" onClick={() => !isBatchRunning && onClose()}>
      <div className="modal-panel char-lib-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2>{t.library.title}</h2>
            <p className="modal-sub">{t.library.subtitle}</p>
          </div>
          <div className="modal-header-actions">
            <button
              className="btn btn-xs"
              onClick={onExportFavorites}
              disabled={favoriteKeys.size === 0 || isBatchRunning}
              title={t.library.exportFavs}
            >
              <Star size={12} />
              <span>{t.library.exportFavs}</span>
            </button>
            <button
              className="btn btn-xs"
              onClick={() => favImportRef.current?.click()}
              disabled={isBatchRunning}
              title={t.library.importFavs}
            >
              <Download size={12} />
              <span>{t.library.importFavs}</span>
            </button>
            <input
              ref={favImportRef}
              type="file"
              accept=".json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportFavoritesFile(f);
                e.target.value = '';
              }}
            />
            <button className="btn btn-primary" onClick={onOpenFolder} disabled={isBatchRunning}>
              <FolderOpen size={14} />
              <span>{t.library.openLibraryBtn}</span>
            </button>
            <button
              className="btn btn-icon"
              onClick={onClose}
              disabled={isBatchRunning}
              aria-label={t.frameTableModal.close}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-filters">
          <div className="search-box" style={{ flex: 1, minWidth: 230, maxWidth: 360 }}>
            <Search size={13} className="search-icon" />
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.library.searchPlaceholder}
            />
            {search && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => setSearch('')}
                aria-label="Clear search"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="cat-pills">
            {libraryEntries.length > 0 && (
              <button
                className={`cat-pill ${tab === 'library' ? 'active' : ''}`}
                onClick={() => setTab('library')}
              >
                {t.library.tabLibrary}
                {libraryName ? ` (${libraryName})` : ''}
                <span className="cat-count">{charCountInLib}</span>
              </button>
            )}
            <button
              className={`cat-pill ${tab === 'loaded' ? 'active' : ''}`}
              onClick={() => setTab('loaded')}
            >
              {t.library.tabLoaded}
              <span className="cat-count">{loadedMods.length}</span>
            </button>
            <button
              className={`cat-pill fav-pill ${onlyFavorites ? 'active' : ''}`}
              onClick={() => setOnlyFavorites((v) => !v)}
            >
              <Star size={11} fill={onlyFavorites ? 'currentColor' : 'none'} />
              <span>{t.library.favoritesOnly}</span>
              <span className="cat-count">{favCountInCurrentTab}</span>
            </button>
          </div>

          {tab === 'library' && libraryEntries.length > 0 && (
            <div className="cat-pills" style={{ marginLeft: 'auto' }}>
              <button
                className={`cat-pill ${onlyChars ? 'active' : ''}`}
                onClick={() => setOnlyChars(true)}
              >
                {t.library.onlyChars} ({charCountInLib})
              </button>
              <button
                className={`cat-pill ${!onlyChars ? 'active' : ''}`}
                onClick={() => setOnlyChars(false)}
              >
                {t.library.allTypes} ({libraryEntries.length})
              </button>
            </div>
          )}

          {tab === 'loaded' && hasNonDemoLoaded && (
            <button
              className="btn btn-xs"
              style={{ marginLeft: 'auto' }}
              onClick={onClearImportedMods}
              disabled={isBatchRunning}
            >
              <Trash2 size={12} />
              <span>{t.library.clearLoaded}</span>
            </button>
          )}
        </div>

        {/* Batch Action Bar (Library Tab) */}
        {tab === 'library' && libraryEntries.length > 0 && (
          <div className="batch-bar">
            {isBatchRunning ? (
              <div className="batch-progress-row">
                <div className="batch-progress-meta">
                  <span>
                    {t.library.batchImporting} <strong>{batchProgress.done}</strong> /{' '}
                    {batchProgress.total} ({pct}%)
                  </span>
                  <span className="batch-current-name">{batchProgress.currentName}</span>
                </div>
                <div className="batch-progress-track">
                  <div className="batch-progress-fill" style={{ width: `${pct}%` }} />
                </div>
                <button className="btn btn-xs active-amber" onClick={onCancelBatchImport}>
                  <StopCircle size={12} />
                  <span>{t.library.cancelImport}</span>
                </button>
              </div>
            ) : (
              <>
                <span className="batch-hint">{t.library.batchHint}</span>
                <div className="batch-actions">
                  <button
                    className="btn btn-xs"
                    onClick={selectAllFiltered}
                    disabled={filteredLibrary.length === 0}
                  >
                    <CheckSquare size={12} />
                    <span>{t.library.selectAll}</span>
                  </button>
                  {selectedIds.size > 0 && (
                    <button className="btn btn-xs" onClick={clearSelection}>
                      <span>{t.library.clearSelection}</span>
                    </button>
                  )}
                  <button
                    className={`btn btn-xs ${selectedEntries.length > 0 ? 'btn-primary' : ''}`}
                    disabled={selectedEntries.length === 0}
                    onClick={() => {
                      onBatchImportEntries(selectedEntries);
                      setSelectedIds(new Set());
                    }}
                  >
                    <Download size={12} />
                    <span>
                      {t.library.importSelected} ({selectedEntries.length})
                    </span>
                  </button>
                  <button
                    className="btn btn-xs"
                    disabled={unloadedFiltered.length === 0}
                    onClick={() => {
                      onBatchImportEntries(unloadedFiltered);
                      setSelectedIds(new Set());
                    }}
                  >
                    <Download size={12} />
                    <span>
                      {t.library.importAllFiltered} ({unloadedFiltered.length})
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <div
          className="char-lib-body"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (el.scrollTop + el.clientHeight >= el.scrollHeight - 240) {
              setVisibleLimit((prev) =>
                prev < filteredLibrary.length ? prev + 120 : prev,
              );
            }
          }}
        >
          {tab === 'loaded' ? (
            filteredLoaded.length === 0 ? (
              <div className="empty-hint">
                {onlyFavorites ? t.library.noFavoritesHint : t.library.emptyLibraryHint}
              </div>
            ) : (
            <div className="char-lib-grid">
              {filteredLoaded.map((m) => {
                const favKey = getFavoriteKey(m);
                const isFav = favoriteKeys.has(favKey);
                return (
                <div
                  key={m.id}
                  className={`char-lib-card ${m.id === activeModId ? 'current' : 'loaded'}`}
                  onClick={() => {
                    onSelectLoadedMod(m.id);
                    onClose();
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectLoadedMod(m.id);
                      onClose();
                    }
                  }}
                >
                  {m.iconUrl || m.portraitUrl ? (
                    <img
                      className="char-lib-thumb"
                      src={m.iconUrl || m.portraitUrl || ''}
                      alt={m.name}
                    />
                  ) : (
                    <div className="char-lib-thumb placeholder">
                      {m.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="char-lib-info">
                    <div className="char-lib-name-row">
                      <span className="char-lib-name" title={m.name}>
                        {m.name}
                      </span>
                      {m.id === activeModId && (
                        <span className="lib-badge crimson">{t.library.currentTag}</span>
                      )}
                      {m.sourceKind === 'demo' && (
                        <span className="lib-badge muted">{t.library.demoTag}</span>
                      )}
                    </div>
                    <div className="char-lib-id-row">
                      <code className="char-lib-id">
                        {m.numericId ? `ID: ${m.numericId}` : m.id}
                      </code>
                      <span className="char-lib-author">
                        · {m.parseStats.attacksExtracted} atk
                        {m.author ? ` · ${m.author}` : ''}
                      </span>
                    </div>
                  </div>
                  <div className="card-right-actions">
                    <button
                      type="button"
                      className={`star-btn ${isFav ? 'starred' : ''}`}
                      title={isFav ? t.library.favoriteRemove : t.library.favoriteAdd}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(favKey);
                      }}
                    >
                      <Star size={14} fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                    {m.sourceKind !== 'demo' && (
                      <button
                        type="button"
                        className="card-remove-btn"
                        title={t.library.removeLoadedTip}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveLoadedMod(m.id);
                        }}
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
            )
          ) : filteredLibrary.length === 0 ? (
            <div className="empty-hint">
              {onlyFavorites ? t.library.noFavoritesHint : t.library.emptyLibraryHint}
            </div>
          ) : (
            <>
              <div className="char-lib-grid">
                {filteredLibrary.slice(0, visibleLimit).map((entry) => {
                  const favKey = getFavoriteKey(entry);
                  return (
                    <LazyLibraryCard
                      key={entry.id}
                      entry={entry}
                      isCurrent={entry.id === activeModId}
                      isLoaded={loadedIds.has(entry.id)}
                      isChecked={selectedIds.has(entry.id)}
                      isFavorite={favoriteKeys.has(favKey)}
                      disabled={isBatchRunning}
                      onToggleCheck={() => toggleSelect(entry.id)}
                      onToggleFavorite={() => onToggleFavorite(favKey, entry)}
                      onOpenSingle={() => {
                        onSelectLibraryEntry(entry);
                        onClose();
                      }}
                    />
                  );
                })}
              </div>
              {filteredLibrary.length > visibleLimit && (
                <div className="char-lib-more">
                  <button
                    className="btn"
                    onClick={() => setVisibleLimit((v) => v + 180)}
                  >
                    {t.library.showingCount} {visibleLimit} / {filteredLibrary.length} — +180
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
