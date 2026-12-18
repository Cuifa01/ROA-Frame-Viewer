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
import type { CachedImportedModMeta } from '../io/favoriteStore';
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
  cachedMetas: CachedImportedModMeta[];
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
  onSelectCachedMod: (meta: CachedImportedModMeta) => void;
  onRemoveSavedMod: (storageKey: string, modId: string) => void;
  onClearImportedMods: () => void;
  onSelectLibraryEntry: (entry: LibraryModEntry) => void;
  onBatchImportEntries: (entries: LibraryModEntry[]) => void;
  onCancelBatchImport: () => void;
  onOpenFolder: () => void;
}

type UnifiedSavedItem =
  | {
      kind: 'loaded';
      storageKey: string;
      id: string;
      numericId: string | null;
      name: string;
      author: string;
      description: string;
      attacksExtracted: number;
      isDemo: boolean;
      finished: boolean;
      mod: RoAMod;
    }
  | {
      kind: 'cached';
      storageKey: string;
      id: string;
      numericId: string | null;
      name: string;
      author: string;
      description: string;
      attacksExtracted: number;
      isDemo: boolean;
      finished: boolean;
      meta: CachedImportedModMeta;
    };

const LazySavedCard: React.FC<{
  item: UnifiedSavedItem;
  isCurrent: boolean;
  isFavorite: boolean;
  onSelect: () => void;
  onToggleFavorite: () => void;
  onRemove: () => void;
}> = ({ item, isCurrent, isFavorite, onSelect, onToggleFavorite, onRemove }) => {
  const { t } = useI18n();
  const [cachedThumbUrl, setCachedThumbUrl] = useState<string | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (item.kind !== 'cached' || !item.meta.thumbBytes || item.meta.thumbBytes.byteLength === 0) {
      setCachedThumbUrl(null);
      return;
    }
    const bytes = item.meta.thumbBytes;
    let active = true;
    let createdUrl: string | null = null;
    const el = cardRef.current;

    const createThumb = () => {
      if (!active || createdUrl) return;
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      createdUrl = URL.createObjectURL(new Blob([copy], { type: 'image/png' }));
      setCachedThumbUrl(createdUrl);
    };

    if (el && typeof IntersectionObserver !== 'undefined') {
      const obs = new IntersectionObserver(
        (entries) => {
          if (entries.some((it) => it.isIntersecting)) {
            obs.disconnect();
            createThumb();
          }
        },
        { rootMargin: '140px' },
      );
      obs.observe(el);
      return () => {
        active = false;
        obs.disconnect();
        if (createdUrl) URL.revokeObjectURL(createdUrl);
      };
    }

    createThumb();
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [item]);

  const thumbUrl =
    item.kind === 'loaded' ? item.mod.iconUrl || item.mod.portraitUrl || null : cachedThumbUrl;

  return (
    <div
      ref={cardRef}
      className={`char-lib-card ${isCurrent ? 'current' : 'loaded'}`}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      {thumbUrl ? (
        <img className="char-lib-thumb" src={thumbUrl} alt={item.name} />
      ) : (
        <div className="char-lib-thumb placeholder">{item.name.slice(0, 2).toUpperCase()}</div>
      )}

      <div className="char-lib-info">
        <div className="char-lib-name-row">
          <span className="char-lib-name" title={item.name}>
            {item.name}
          </span>
          {isCurrent && <span className="lib-badge crimson">{t.library.currentTag}</span>}
          {item.isDemo && <span className="lib-badge muted">{t.library.demoTag}</span>}
          {!item.isDemo && !item.finished && (
            <span className="lib-badge amber">{t.library.wipTag}</span>
          )}
        </div>
        <div className="char-lib-id-row">
          <code className="char-lib-id">
            {item.numericId ? `ID: ${item.numericId}` : item.id}
          </code>
          <span className="char-lib-author">
            {item.attacksExtracted > 0 ? `· ${item.attacksExtracted} atk` : ''}
            {item.author ? ` · ${item.author}` : ''}
          </span>
        </div>
      </div>

      <div className="card-right-actions">
        <button
          type="button"
          className={`star-btn ${isFavorite ? 'starred' : ''}`}
          title={isFavorite ? t.library.favoriteRemove : t.library.favoriteAdd}
          aria-label={isFavorite ? t.library.favoriteRemove : t.library.favoriteAdd}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite();
          }}
        >
          <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
        {!item.isDemo && (
          <button
            type="button"
            className="card-remove-btn"
            title={t.library.removeLoadedTip}
            aria-label={t.library.removeLoadedTip}
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
          >
            <X size={13} />
          </button>
        )}
      </div>
    </div>
  );
};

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
  cachedMetas,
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
  onSelectCachedMod,
  onRemoveSavedMod,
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

  // Unified list of all in-RAM loaded characters + IndexedDB lazy-cached characters
  const unifiedSavedItems = useMemo<UnifiedSavedItem[]>(() => {
    const out: UnifiedSavedItem[] = [];
    const seenKeys = new Set<string>();
    const seenIds = new Set<string>();

    for (const m of loadedMods) {
      const storageKey = getFavoriteKey(m);
      seenKeys.add(storageKey);
      seenIds.add(m.id);
      out.push({
        kind: 'loaded',
        storageKey,
        id: m.id,
        numericId: m.numericId,
        name: m.name,
        author: m.author,
        description: m.description,
        attacksExtracted: m.parseStats.attacksExtracted,
        isDemo: m.sourceKind === 'demo',
        finished: true,
        mod: m,
      });
    }

    for (const meta of cachedMetas) {
      if (seenKeys.has(meta.storageKey) || seenIds.has(meta.id)) continue;
      seenKeys.add(meta.storageKey);
      seenIds.add(meta.id);
      out.push({
        kind: 'cached',
        storageKey: meta.storageKey,
        id: meta.id,
        numericId: meta.numericId,
        name: meta.name,
        author: meta.author,
        description: meta.description,
        attacksExtracted: meta.attacksExtracted,
        isDemo: false,
        finished: meta.finished,
        meta,
      });
    }

    return out;
  }, [loadedMods, cachedMetas, getFavoriteKey]);

  const savedIdOrKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const item of unifiedSavedItems) {
      set.add(item.id);
      set.add(item.storageKey);
    }
    return set;
  }, [unifiedSavedItems]);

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

  const filteredSaved = useMemo(() => {
    const kw = search.trim();
    const scored: Array<{ item: UnifiedSavedItem; score: number; order: number }> = [];
    for (let i = 0; i < unifiedSavedItems.length; i++) {
      const item = unifiedSavedItems[i];
      if (onlyFavorites && !favoriteKeys.has(item.storageKey)) continue;
      const sc = kw ? scoreCharacterMatch(item, kw) : 1;
      if (sc <= 0) continue;
      scored.push({ item, score: sc, order: i });
    }
    scored.sort((a, b) => {
      // Pin active & favorites cleanly; keep demo below user-imported characters when not searching
      const fa = favoriteKeys.has(a.item.storageKey) ? 1 : 0;
      const fb = favoriteKeys.has(b.item.storageKey) ? 1 : 0;
      if (!kw && fa !== fb) return fb - fa;
      if (kw && a.score !== b.score) return b.score - a.score;
      if (fa !== fb) return fb - fa;
      if (!kw && a.item.isDemo !== b.item.isDemo) return a.item.isDemo ? 1 : -1;
      return a.order - b.order;
    });
    return scored.map((s) => s.item);
  }, [unifiedSavedItems, search, onlyFavorites, favoriteKeys]);

  if (!open) return null;

  const isBatchRunning = batchProgress !== null;
  const charCountInLib = libraryEntries.filter((e) => e.modType === 0).length;
  const favCountInCurrentTab =
    tab === 'library'
      ? libraryEntries.filter(
          (e) => (!onlyChars || e.modType === 0) && favoriteKeys.has(getFavoriteKey(e)),
        ).length
      : unifiedSavedItems.filter((item) => favoriteKeys.has(item.storageKey)).length;

  const isEntryAlreadySaved = (e: LibraryModEntry) =>
    savedIdOrKeySet.has(e.id) || savedIdOrKeySet.has(getFavoriteKey(e));

  const unloadedFiltered = filteredLibrary.filter((e) => !isEntryAlreadySaved(e));
  const selectedEntries = filteredLibrary.filter((e) => selectedIds.has(e.id));
  const hasNonDemoSaved = unifiedSavedItems.some((item) => !item.isDemo);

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

  const currentTabListLength = tab === 'library' ? filteredLibrary.length : filteredSaved.length;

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
              <span className="cat-count">{unifiedSavedItems.length}</span>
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

          {tab === 'loaded' && hasNonDemoSaved && (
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
                prev < currentTabListLength ? prev + 120 : prev,
              );
            }
          }}
        >
          {tab === 'loaded' ? (
            filteredSaved.length === 0 ? (
              <div className="empty-hint">
                {onlyFavorites ? t.library.noFavoritesHint : t.library.emptyLibraryHint}
              </div>
            ) : (
              <>
                <div className="char-lib-grid">
                  {filteredSaved.slice(0, visibleLimit).map((item) => (
                    <LazySavedCard
                      key={`${item.kind}:${item.storageKey}:${item.id}`}
                      item={item}
                      isCurrent={item.id === activeModId}
                      isFavorite={favoriteKeys.has(item.storageKey)}
                      onSelect={() => {
                        if (item.kind === 'loaded') {
                          onSelectLoadedMod(item.id);
                        } else {
                          onSelectCachedMod(item.meta);
                        }
                        onClose();
                      }}
                      onToggleFavorite={() => onToggleFavorite(item.storageKey)}
                      onRemove={() => onRemoveSavedMod(item.storageKey, item.id)}
                    />
                  ))}
                </div>
                {filteredSaved.length > visibleLimit && (
                  <div className="char-lib-more">
                    <button
                      className="btn"
                      onClick={() => setVisibleLimit((v) => v + 180)}
                    >
                      {t.library.showingCount} {visibleLimit} / {filteredSaved.length} — +180
                    </button>
                  </div>
                )}
              </>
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
                      isLoaded={isEntryAlreadySaved(entry)}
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
