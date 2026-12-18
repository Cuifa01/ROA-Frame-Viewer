import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CharacterLibraryModal,
  type BatchImportProgress,
} from './components/CharacterLibraryModal';
import { DropOverlay } from './components/DropOverlay';
import { FrameTableModal } from './components/FrameTableModal';
import { HeaderBar } from './components/HeaderBar';
import { InspectorPanel } from './components/InspectorPanel';
import { MoveSidebar } from './components/MoveSidebar';
import { PaletteBar } from './components/PaletteBar';
import { StageCanvas } from './components/StageCanvas';
import { TimelineBar } from './components/TimelineBar';
import { parseRoAMod, type ModFileSource } from './engine/modParser';
import type { RoAMod } from './engine/types';
import { I18nProvider, useI18n } from './i18n';
import { loadBundledDemoSources } from './io/demoLoader';
import {
  CachedModFileSource,
  exportFavoritesJson,
  loadAllCachedFavoriteMods,
  loadAllFavoriteKeys,
  loadFavoriteKeysFromLocalStorage,
  parseFavoritesJsonFile,
  persistFavoriteKeys,
  removeFavoriteModCache,
  saveFavoriteModCache,
} from './io/favoriteStore';
import {
  buildFolderOrLibraryFromFileList,
  collectDroppedItems,
  reloadFromDirectoryHandle,
  type LibraryModEntry,
} from './io/folderImporter';
import { importZipFile } from './io/zipImporter';
import {
  downloadCsvFrameTable,
  exportCanvasPng,
  exportMoveGif,
  generateMarkdownFrameTable,
} from './render/exporter';
import { SpriteSurfaceCache } from './render/paletteRenderer';
import type { StageRenderOptions } from './render/stageRenderer';

const DEFAULT_RENDER_OPTS: StageRenderOptions = {
  zoom: 2.5,
  panX: 0,
  panY: 56,
  showSprite: true,
  showHitbox: true,
  showHurtbox: true,
  showAngle: true,
  showProjectile: true,
  showGrid: true,
  simMove: false,
  flip: false,
  whiffMode: false,
  paletteIndex: 0,
  rawMask: false,
  hoveredHitboxIndex: null,
  selectedHitboxIndex: null,
};

function getFavoriteKey(item: { id: string; numericId: string | null }): string {
  return item.numericId || item.id;
}

function pickPreferredMoveId(mod: RoAMod | null): string | null {
  if (!mod || mod.moves.length === 0) return null;
  const idleMove =
    mod.moves.find((m) => m.id === 'move_idle' || m.nameKey === 'idle') ??
    mod.moves.find((m) => m.kind === 'movement' && m.nameKey.toLowerCase().startsWith('idle'));
  if (idleMove) return idleMove.id;

  const order = ['ftilt', 'fstrong', 'nair', 'fair', 'jab', 'dattack', 'nspecial'];
  for (const id of order) {
    const found = mod.moves.find((m) => m.id === id);
    if (found) return found.id;
  }
  const firstAtk = mod.moves.find((m) => m.kind === 'attack');
  return (firstAtk ?? mod.moves[0]).id;
}

const ViewerWorkspace: React.FC = () => {
  const { locale, t } = useI18n();
  const [mods, setMods] = useState<RoAMod[]>([]);
  const [activeModId, setActiveModId] = useState<string | null>(null);
  const [selectedMoveId, setSelectedMoveId] = useState<string | null>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(0.25);
  const [renderOpts, setRenderOpts] = useState<StageRenderOptions>(DEFAULT_RENDER_OPTS);
  const [frameTableOpen, setFrameTableOpen] = useState(false);
  const [charLibraryOpen, setCharLibraryOpen] = useState(false);
  const [libraryName, setLibraryName] = useState<string | null>(null);
  const [libraryEntries, setLibraryEntries] = useState<LibraryModEntry[]>([]);
  const [favoriteKeys, setFavoriteKeys] = useState<Set<string>>(
    () => new Set(loadFavoriteKeysFromLocalStorage()),
  );
  const [batchProgress, setBatchProgress] = useState<BatchImportProgress | null>(null);
  const [loadingText, setLoadingText] = useState<string | null>(null);
  const [exportingGif, setExportingGif] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);

  const dirHandlesRef = useRef<Map<string, FileSystemDirectoryHandle>>(new Map());
  const sourcesByModIdRef = useRef<Map<string, ModFileSource>>(new Map());
  const modsRef = useRef<RoAMod[]>([]);
  const favoriteKeysRef = useRef<Set<string>>(favoriteKeys);
  const batchCancelRef = useRef(false);

  modsRef.current = mods;
  favoriteKeysRef.current = favoriteKeys;
  const folderInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const surfaceCacheRef = useRef<SpriteSurfaceCache>(new SpriteSurfaceCache());
  const dragDepthRef = useRef(0);

  const showToast = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ text, kind });
  }, []);

  const cacheModAsFavorite = useCallback(
    async (mod: RoAMod, src: ModFileSource, notify = false) => {
      if (mod.sourceKind === 'demo' || !src.snapshotFiles) return;
      try {
        const files = await src.snapshotFiles();
        const res = await saveFavoriteModCache({
          favKey: getFavoriteKey(mod),
          id: mod.id,
          numericId: mod.numericId,
          name: mod.name,
          author: mod.author,
          savedAt: Date.now(),
          files,
        });
        if (notify) {
          if (res.saved) {
            showToast(t.library.savedFavCachedToast);
          } else if (res.reason === 'blocked') {
            showToast(t.library.savedFavOnlyKeyToast);
          }
        }
      } catch {
        // non-fatal
      }
    },
    [showToast, t.library.savedFavCachedToast, t.library.savedFavOnlyKeyToast],
  );

  const toggleFavorite = useCallback(
    (key: string, libEntry?: LibraryModEntry) => {
      const wasFav = favoriteKeysRef.current.has(key);
      const next = new Set(favoriteKeysRef.current);
      if (wasFav) next.delete(key);
      else next.add(key);

      setFavoriteKeys(next);
      void persistFavoriteKeys(next);

      if (wasFav) {
        void removeFavoriteModCache(key);
        return;
      }

      // Newly favorited: cache the character's files locally in IndexedDB so it auto-loads next session!
      const loaded = modsRef.current.find((m) => getFavoriteKey(m) === key);
      if (loaded) {
        const src = sourcesByModIdRef.current.get(loaded.id);
        if (src) {
          void cacheModAsFavorite(loaded, src, true);
        }
        return;
      }

      // If starred directly from the Workshop library before opening, load & cache in background!
      if (libEntry) {
        void (async () => {
          try {
            const sources = await libEntry.loadSources();
            const firstSrc = sources[0];
            if (!firstSrc) return;
            const parsed = await parseRoAMod(firstSrc);
            sourcesByModIdRef.current.set(parsed.id, firstSrc);
            setMods((prev) => {
              if (prev.some((m) => m.id === parsed.id)) return prev;
              return [...prev, parsed];
            });
            await cacheModAsFavorite(parsed, firstSrc, true);
          } catch {
            // keep star key saved even if background cache fails
          }
        })();
      }
    },
    [cacheModAsFavorite],
  );

  const handleExportFavorites = useCallback(() => {
    exportFavoritesJson(favoriteKeysRef.current);
  }, []);

  const handleImportFavoritesFile = useCallback(
    async (file: File) => {
      try {
        const imported = await parseFavoritesJsonFile(file);
        const next = new Set(favoriteKeysRef.current);
        for (const k of imported) next.add(k);
        setFavoriteKeys(next);
        await persistFavoriteKeys(next);
        showToast(`${t.library.importedFavsToast}${imported.length}`);
      } catch (err) {
        showToast(
          `${t.hud.importError}${err instanceof Error ? err.message : String(err)}`,
          'err',
        );
      }
    },
    [showToast, t.hud.importError, t.library.importedFavsToast],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const activeMod = useMemo(
    () => mods.find((m) => m.id === activeModId) ?? mods[0] ?? null,
    [mods, activeModId],
  );

  const activeMove = useMemo(
    () => activeMod?.moves.find((mv) => mv.id === selectedMoveId) ?? activeMod?.moves[0] ?? null,
    [activeMod, selectedMoveId],
  );

  const totalFrames = activeMove
    ? Math.max(1, renderOpts.whiffMode ? activeMove.totalFramesWhiff : activeMove.totalFrames)
    : 1;

  // Clamp frame if whiffMode or move changes
  useEffect(() => {
    setFrame((f) => (f >= totalFrames ? 0 : f));
  }, [totalFrames]);

  const ingestSources = useCallback(
    async (
      sources: ModFileSource[],
      opts?: { dirHandle?: FileSystemDirectoryHandle; replaceAll?: boolean },
    ) => {
      if (sources.length === 0) {
        showToast(t.hud.noValidModFound, 'err');
        return;
      }
      setLoadingText(t.hud.loading);
      try {
        const parsed: RoAMod[] = [];
        for (const src of sources) {
          const mod = await parseRoAMod(src);
          parsed.push(mod);
          sourcesByModIdRef.current.set(mod.id, src);
          if (opts?.dirHandle) {
            dirHandlesRef.current.set(mod.id, opts.dirHandle);
          }
          // If this character is already in favorites, keep its IndexedDB cache fresh
          if (favoriteKeysRef.current.has(getFavoriteKey(mod))) {
            void cacheModAsFavorite(mod, src, false);
          }
        }

        surfaceCacheRef.current.clear();

        setMods((prev) => {
          if (opts?.replaceAll) return parsed;
          const byId = new Map(prev.map((m) => [m.id, m]));
          for (const m of parsed) byId.set(m.id, m);
          return Array.from(byId.values());
        });

        const first = parsed[0];
        setActiveModId(first.id);
        setSelectedMoveId(pickPreferredMoveId(first));
        setFrame(0);
        setRenderOpts((prev) => ({
          ...prev,
          paletteIndex: 0,
          rawMask: false,
          hoveredHitboxIndex: null,
          selectedHitboxIndex: null,
        }));
      } catch (err) {
        showToast(
          `${t.hud.importError}${err instanceof Error ? err.message : String(err)}`,
          'err',
        );
      } finally {
        setLoadingText(null);
      }
    },
    [showToast, t.hud.importError, t.hud.loading, t.hud.noValidModFound],
  );

  // Load bundled open-source demo character + restore cached favorite characters on startup
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingText(t.hud.loading);
      const [persistedKeys, demoSources, cachedFavRecords] = await Promise.all([
        loadAllFavoriteKeys(),
        loadBundledDemoSources(),
        loadAllCachedFavoriteMods(),
      ]);
      if (cancelled) return;

      if (persistedKeys.size > 0) {
        setFavoriteKeys(persistedKeys);
      }

      const initialMods: RoAMod[] = [];
      for (const src of demoSources) {
        try {
          const m = await parseRoAMod(src);
          sourcesByModIdRef.current.set(m.id, src);
          initialMods.push(m);
        } catch {
          // ignore
        }
      }

      let restoredCount = 0;
      for (const rec of cachedFavRecords) {
        if (cancelled) return;
        try {
          const src = new CachedModFileSource(rec);
          const m = await parseRoAMod(src);
          sourcesByModIdRef.current.set(m.id, src);
          initialMods.push(m);
          restoredCount++;
        } catch {
          // skip corrupted cache entry
        }
      }

      if (cancelled) return;
      if (initialMods.length > 0) {
        setMods(initialMods);
        // If user has cached favorite characters, select the first favorite; else Demo
        const firstChoice = restoredCount > 0 ? initialMods[demoSources.length] ?? initialMods[0] : initialMods[0];
        setActiveModId(firstChoice.id);
        setSelectedMoveId(pickPreferredMoveId(firstChoice));
        setFrame(0);
        if (restoredCount > 0) {
          showToast(`${t.library.restoredFavsToast}${restoredCount}`);
        }
      }
      setLoadingText(null);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Playback loop (60fps quantized by playback speed)
  useEffect(() => {
    if (!playing || !activeMove || totalFrames <= 1) return;
    let rafId = 0;
    let last = performance.now();
    let accum = 0;

    const tick = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      const msPerFrame = 1000 / 60 / speed;
      accum += dt;
      if (accum >= msPerFrame) {
        const steps = Math.floor(accum / msPerFrame);
        accum -= steps * msPerFrame;
        setFrame((f) => (f + steps) % totalFrames);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, activeMove, totalFrames, speed]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCharLibraryOpen((open) => !open);
        return;
      }

      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.code === 'Escape') {
        if (charLibraryOpen) {
          setCharLibraryOpen(false);
          return;
        }
        if (frameTableOpen) {
          setFrameTableOpen(false);
          return;
        }
      }
      if (frameTableOpen || charLibraryOpen) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.code === 'ArrowLeft' || e.key === ',') {
        e.preventDefault();
        setPlaying(false);
        setFrame((f) => (f - 1 + totalFrames) % totalFrames);
      } else if (e.code === 'ArrowRight' || e.key === '.') {
        e.preventDefault();
        setPlaying(false);
        setFrame((f) => (f + 1) % totalFrames);
      } else if (e.key === '0') {
        setRenderOpts((prev) => ({ ...prev, zoom: 2.5, panX: 0, panY: 56 }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [totalFrames, frameTableOpen, charLibraryOpen]);

  // Global Drag & Drop handlers
  useEffect(() => {
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current++;
      setDragActive(true);
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) setDragActive(false);
    };
    const onDrop = async (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setDragActive(false);
      if (!e.dataTransfer) return;

      setLoadingText(t.hud.loading);
      try {
        const { folderOutcome, zipFiles } = await collectDroppedItems(
          e.dataTransfer,
          (scanned, total) => {
            setLoadingText(`${t.library.scanningProgress} ${scanned} / ${total}...`);
          },
        );
        const allSources: ModFileSource[] = [];
        for (const zf of zipFiles) {
          const zSources = await importZipFile(zf);
          allSources.push(...zSources);
        }
        if (folderOutcome?.kind === 'library') {
          setLibraryName(folderOutcome.libraryName);
          setLibraryEntries(folderOutcome.entries);
          setCharLibraryOpen(true);
          if (allSources.length > 0) {
            await ingestSources(allSources);
          } else {
            setLoadingText(null);
          }
        } else {
          if (folderOutcome?.kind === 'mods') {
            allSources.push(...folderOutcome.sources);
          }
          await ingestSources(allSources);
        }
      } catch (err) {
        setLoadingText(null);
        showToast(
          `${t.hud.importError}${err instanceof Error ? err.message : String(err)}`,
          'err',
        );
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [ingestSources, showToast, t.hud.importError, t.hud.loading]);

  const handleSelectMod = (modId: string) => {
    const target = mods.find((m) => m.id === modId) ?? null;
    if (!target) return;
    surfaceCacheRef.current.clear();
    setActiveModId(target.id);
    setSelectedMoveId(pickPreferredMoveId(target));
    setFrame(0);
    setRenderOpts((prev) => ({
      ...prev,
      paletteIndex: 0,
      rawMask: false,
      hoveredHitboxIndex: null,
      selectedHitboxIndex: null,
    }));
  };

  const handleSelectMove = (moveId: string) => {
    setSelectedMoveId(moveId);
    setFrame(0);
    setRenderOpts((prev) => ({
      ...prev,
      hoveredHitboxIndex: null,
      selectedHitboxIndex: null,
    }));
  };

  const handleImportFolder = () => {
    // Use <input webkitdirectory> so Chrome/Edge do NOT block reading `config.ini`
    // (Chromium's File System Access API `showDirectoryPicker` blocks `.ini` extensions!)
    folderInputRef.current?.click();
  };

  const handleFolderFileListSelected = async (fileList: FileList) => {
    if (!fileList || fileList.length === 0) return;
    setLoadingText(`${t.library.scanningProgress}...`);
    try {
      const outcome = await buildFolderOrLibraryFromFileList(fileList, (scanned, total) => {
        setLoadingText(`${t.library.scanningProgress} ${scanned} / ${total}...`);
      });
      setLoadingText(null);
      if (!outcome) {
        showToast(t.hud.noValidModFound, 'err');
        return;
      }
      if (outcome.kind === 'library') {
        setLibraryName(outcome.libraryName);
        setLibraryEntries(outcome.entries);
        setCharLibraryOpen(true);
      } else {
        await ingestSources(outcome.sources);
      }
    } catch (err) {
      setLoadingText(null);
      showToast(
        `${t.hud.importError}${err instanceof Error ? err.message : String(err)}`,
        'err',
      );
    }
  };

  const handleSelectLibraryEntry = async (entry: LibraryModEntry) => {
    // If already loaded, just switch cleanly
    const existing = mods.find((m) => m.id === entry.id);
    if (existing) {
      handleSelectMod(existing.id);
      return;
    }
    setLoadingText(`${t.hud.loading} (${entry.name})`);
    try {
      const sources = await entry.loadSources();
      await ingestSources(sources, { dirHandle: entry.dirHandle });
    } catch (err) {
      setLoadingText(null);
      showToast(
        `${t.hud.importError}${err instanceof Error ? err.message : String(err)}`,
        'err',
      );
    }
  };

  const handleBatchImportEntries = async (entries: LibraryModEntry[]) => {
    const existingIds = new Set(mods.map((m) => m.id));
    const queue = entries.filter((e) => !existingIds.has(e.id));
    if (queue.length === 0) {
      if (entries.length > 0) handleSelectMod(entries[0].id);
      return;
    }

    batchCancelRef.current = false;
    setBatchProgress({ done: 0, total: queue.length, currentName: queue[0].name });

    let done = 0;
    let importedCount = 0;
    let firstImported: RoAMod | null = null;
    const pendingFlush: RoAMod[] = [];

    const flushPending = () => {
      if (pendingFlush.length === 0) return;
      const chunk = pendingFlush.splice(0, pendingFlush.length);
      setMods((prev) => {
        const byId = new Map(prev.map((m) => [m.id, m]));
        for (const m of chunk) byId.set(m.id, m);
        return Array.from(byId.values());
      });
    };

    const CONCURRENCY = 6;
    for (let i = 0; i < queue.length; i += CONCURRENCY) {
      if (batchCancelRef.current) break;
      const slice = queue.slice(i, i + CONCURRENCY);

      await Promise.all(
        slice.map(async (entry) => {
          if (batchCancelRef.current) return;
          try {
            const sources = await entry.loadSources();
            for (const src of sources) {
              const parsed = await parseRoAMod(src);
              sourcesByModIdRef.current.set(parsed.id, src);
              if (entry.dirHandle) {
                dirHandlesRef.current.set(parsed.id, entry.dirHandle);
              }
              if (favoriteKeysRef.current.has(getFavoriteKey(parsed))) {
                void cacheModAsFavorite(parsed, src, false);
              }
              pendingFlush.push(parsed);
              if (!firstImported) firstImported = parsed;
              importedCount++;
            }
          } catch {
            // Skip unreadable individual folder cleanly without stopping batch
          } finally {
            done++;
            setBatchProgress({
              done,
              total: queue.length,
              currentName: entry.name,
            });
          }
        }),
      );

      flushPending();
      // Yield to browser paint loop so progress bar & Cancel button stay responsive
      await new Promise((r) => setTimeout(r, 0));
    }

    flushPending();
    setBatchProgress(null);

    if (firstImported) {
      const target = firstImported as RoAMod;
      surfaceCacheRef.current.clear();
      setActiveModId(target.id);
      setSelectedMoveId(pickPreferredMoveId(target));
      setFrame(0);
      setRenderOpts((prev) => ({
        ...prev,
        paletteIndex: 0,
        rawMask: false,
        hoveredHitboxIndex: null,
        selectedHitboxIndex: null,
      }));
    }

    showToast(`${t.library.batchDoneToast} ${importedCount}`);
  };

  const handleCancelBatchImport = () => {
    batchCancelRef.current = true;
  };

  const handleRemoveLoadedMod = (modId: string) => {
    dirHandlesRef.current.delete(modId);
    setMods((prev) => {
      const next = prev.filter((m) => m.id !== modId);
      if (activeModId === modId && next.length > 0) {
        setActiveModId(next[0].id);
        setSelectedMoveId(pickPreferredMoveId(next[0]));
        setFrame(0);
      }
      return next;
    });
  };

  const handleClearImportedMods = () => {
    dirHandlesRef.current.clear();
    setMods((prev) => {
      const kept = prev.filter((m) => m.sourceKind === 'demo');
      const nextActive = kept[0] ?? null;
      setActiveModId(nextActive?.id ?? null);
      setSelectedMoveId(pickPreferredMoveId(nextActive));
      setFrame(0);
      return kept;
    });
  };

  const handleImportZipFiles = async (files: File[]) => {
    setLoadingText(t.hud.loading);
    try {
      const allSources: ModFileSource[] = [];
      for (const f of files) {
        const sources = await importZipFile(f);
        allSources.push(...sources);
      }
      await ingestSources(allSources);
    } catch (err) {
      setLoadingText(null);
      showToast(
        `${t.hud.importError}${err instanceof Error ? err.message : String(err)}`,
        'err',
      );
    }
  };

  const handleReloadMod = async () => {
    if (!activeMod) return;
    const handle = dirHandlesRef.current.get(activeMod.id);
    if (!handle) return;
    setLoadingText(t.hud.loading);
    try {
      const sources = await reloadFromDirectoryHandle(handle);
      const prevMove = selectedMoveId;
      await ingestSources(sources, { dirHandle: handle });
      if (prevMove) setSelectedMoveId(prevMove);
    } catch (err) {
      setLoadingText(null);
      showToast(
        `${t.hud.importError}${err instanceof Error ? err.message : String(err)}`,
        'err',
      );
    }
  };

  const handleUpdateOpts = useCallback((patch: Partial<StageRenderOptions>) => {
    setRenderOpts((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleExportPng = () => {
    if (!canvasRef.current || !activeMod || !activeMove) return;
    exportCanvasPng(canvasRef.current, activeMod, activeMove, frame);
    showToast(t.exportedPngToast);
  };

  const handleExportGif = async () => {
    if (!activeMod || !activeMove || exportingGif) return;
    setExportingGif(true);
    try {
      await exportMoveGif(activeMod, activeMove, renderOpts, surfaceCacheRef.current, speed);
      showToast(t.exportedGifToast);
    } catch (err) {
      showToast(
        `${t.hud.importError}${err instanceof Error ? err.message : String(err)}`,
        'err',
      );
    } finally {
      setExportingGif(false);
    }
  };

  const handleCopyMarkdown = async () => {
    if (!activeMod) return;
    const md = generateMarkdownFrameTable(activeMod, locale);
    try {
      await navigator.clipboard.writeText(md);
      showToast(t.copiedToast);
    } catch {
      showToast('Clipboard write blocked', 'err');
    }
  };

  const handleDownloadCsv = () => {
    if (!activeMod) return;
    downloadCsvFrameTable(activeMod);
  };

  return (
    <div className="app-shell">
      <HeaderBar
        mods={mods}
        activeMod={activeMod}
        libraryCount={libraryEntries.filter((e) => e.modType === 0).length}
        onOpenCharLibrary={() => setCharLibraryOpen(true)}
        onImportFolder={handleImportFolder}
        onImportZipFiles={handleImportZipFiles}
        onReloadMod={handleReloadMod}
        onOpenFrameTable={() => setFrameTableOpen(true)}
        onExportPng={handleExportPng}
        onExportGif={handleExportGif}
        onCopyMarkdown={handleCopyMarkdown}
        onDownloadCsv={handleDownloadCsv}
        exportingGif={exportingGif}
        loadingText={loadingText}
      />

      {/* Primary folder input (`webkitdirectory` reads config.ini cleanly across Chrome/Edge/Firefox/Safari) */}
      <input
        ref={folderInputRef}
        type="file"
        style={{ display: 'none' }}
        multiple
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleFolderFileListSelected(e.target.files);
          }
          e.target.value = '';
        }}
      />

      <div className="workspace-grid">
        <MoveSidebar
          mod={activeMod}
          selectedMoveId={activeMove?.id ?? null}
          isFavorite={activeMod ? favoriteKeys.has(getFavoriteKey(activeMod)) : false}
          onToggleFavorite={() => {
            if (activeMod) toggleFavorite(getFavoriteKey(activeMod));
          }}
          onSelectMove={handleSelectMove}
        />

        <main className="stage-column">
          <PaletteBar
            colorData={activeMod?.colorData ?? null}
            paletteIndex={renderOpts.paletteIndex}
            rawMask={renderOpts.rawMask}
            onSelectPalette={(idx) => handleUpdateOpts({ paletteIndex: idx })}
            onToggleRawMask={() => handleUpdateOpts({ rawMask: !renderOpts.rawMask })}
          />

          <StageCanvas
            mod={activeMod}
            move={activeMove}
            frame={frame}
            renderOpts={renderOpts}
            onUpdateOpts={handleUpdateOpts}
            onResetView={() => handleUpdateOpts({ zoom: 2.5, panX: 0, panY: 56 })}
            onSelectHitbox={(hbIdx) => handleUpdateOpts({ selectedHitboxIndex: hbIdx })}
            surfaceCache={surfaceCacheRef.current}
            canvasRef={canvasRef}
          />

          <TimelineBar
            move={activeMove}
            frame={frame}
            playing={playing}
            speed={speed}
            whiffMode={renderOpts.whiffMode}
            onTogglePlay={() => setPlaying((p) => !p)}
            onStep={(delta) => {
              setPlaying(false);
              setFrame((f) => (f + delta + totalFrames) % totalFrames);
            }}
            onSeek={(f) => {
              setPlaying(false);
              setFrame(Math.max(0, Math.min(totalFrames - 1, f)));
            }}
            onChangeSpeed={setSpeed}
          />
        </main>

        <InspectorPanel
          mod={activeMod}
          move={activeMove}
          frame={frame}
          whiffMode={renderOpts.whiffMode}
          hoveredHitboxIndex={renderOpts.hoveredHitboxIndex}
          selectedHitboxIndex={renderOpts.selectedHitboxIndex}
          onSelectHitbox={(hbIdx) => handleUpdateOpts({ selectedHitboxIndex: hbIdx })}
          onJumpToFrame={(f) => {
            setPlaying(false);
            setFrame(Math.max(0, Math.min(totalFrames - 1, f)));
          }}
        />
      </div>

      <CharacterLibraryModal
        open={charLibraryOpen}
        onClose={() => setCharLibraryOpen(false)}
        loadedMods={mods}
        activeModId={activeMod?.id ?? null}
        libraryName={libraryName}
        libraryEntries={libraryEntries}
        favoriteKeys={favoriteKeys}
        getFavoriteKey={getFavoriteKey}
        onToggleFavorite={toggleFavorite}
        onExportFavorites={handleExportFavorites}
        onImportFavoritesFile={handleImportFavoritesFile}
        batchProgress={batchProgress}
        onSelectLoadedMod={handleSelectMod}
        onRemoveLoadedMod={handleRemoveLoadedMod}
        onClearImportedMods={handleClearImportedMods}
        onSelectLibraryEntry={handleSelectLibraryEntry}
        onBatchImportEntries={handleBatchImportEntries}
        onCancelBatchImport={handleCancelBatchImport}
        onOpenFolder={handleImportFolder}
      />

      <FrameTableModal
        open={frameTableOpen}
        mod={activeMod}
        onClose={() => setFrameTableOpen(false)}
        onSelectMove={handleSelectMove}
        onCopyMarkdown={handleCopyMarkdown}
        onDownloadCsv={handleDownloadCsv}
      />

      <DropOverlay visible={dragActive} />

      {toast && <div className={`toast-pill ${toast.kind}`}>{toast.text}</div>}
    </div>
  );
};

export const App: React.FC = () => (
  <I18nProvider>
    <ViewerWorkspace />
  </I18nProvider>
);

export default App;
