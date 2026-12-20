import { simulate, focusScene } from './engine/simulation';
import { probeHoldOptions } from './engine/holdProbe';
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
import { getEffectiveTotalFrames } from './engine/frameMath';
import { getDummyDimensions } from './engine/roaConstants';
import { parseRoAMod, type ModFileSource } from './engine/modParser';
import type { RoAMod } from './engine/types';
import { I18nProvider, useI18n } from './i18n';
import { loadBundledDemoSources } from './io/demoLoader';
import {
  CachedModFileSource,
  clearAllImportedModCaches,
  exportFavoritesJson,
  extractThumbBytesFromFiles,
  loadAllCachedImportedMeta,
  loadAllFavoriteKeys,
  loadCachedImportedFiles,
  loadFavoriteKeysFromLocalStorage,
  loadLastActiveModKey,
  parseFavoritesJsonFile,
  persistFavoriteKeys,
  removeImportedModCache,
  saveImportedModCache,
  saveLastActiveModKey,
  type CachedImportedModMeta,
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
  floor: true,
  simMove: false,
  flip: false,
  whiffMode: false,
  useAirSprite: false,
  activeAltSpriteId: null,
  showDummy: false,
  dummyPreset: 'zetterburn',
  dummyPose: 'idle',
  dummyX: 56,
  dummyY: 0,
  showWall: false,
  wallX: 90,
  wallY: -150,
  wallW: 48,
  wallH: 120,
  paletteIndex: 0,
  rawMask: false,
  hoveredHitboxIndex: null,
  selectedHitboxIndex: null,
};

const MAX_RAM_MODS = 24;

function getFavoriteKey(item: { id: string; numericId: string | null }): string {
  return item.numericId || item.id;
}

/**
 * Keeps parsed RoAMod objects bounded in RAM when the user has 100+ characters cached in IndexedDB,
 * while NEVER evicting demo mods, the active mod, or any mod not safely persisted in `cachedKeys`.
 */
function mergeModsWithRamCap(
  prev: RoAMod[],
  incoming: RoAMod[],
  keepActiveId: string | null,
  cachedKeys: Set<string>,
  replaceAll = false,
): RoAMod[] {
  const byId = new Map<string, RoAMod>();
  if (!replaceAll) {
    for (const m of prev) byId.set(m.id, m);
  }
  for (const m of incoming) {
    // Re-insert so newly accessed/imported mods stay at the end (most recently used)
    byId.delete(m.id);
    byId.set(m.id, m);
  }
  const all = Array.from(byId.values());
  const nonDemo = all.filter((m) => m.sourceKind !== 'demo');
  if (nonDemo.length <= MAX_RAM_MODS) return all;

  const evictCount = nonDemo.length - MAX_RAM_MODS;
  const toEvict = new Set<string>();
  for (const m of nonDemo) {
    if (toEvict.size >= evictCount) break;
    if (m.id === keepActiveId) continue;
    // Only evict from RAM if safely persisted in IndexedDB
    if (cachedKeys.has(getFavoriteKey(m))) {
      toEvict.add(m.id);
    }
  }
  return toEvict.size > 0 ? all.filter((m) => !toEvict.has(m.id)) : all;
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
  const [cachedMetas, setCachedMetas] = useState<CachedImportedModMeta[]>([]);
  const [activeModId, setActiveModId] = useState<string | null>(null);
  const [activeFormId, setActiveFormId] = useState<string>('default');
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
  const cachedMetasRef = useRef<CachedImportedModMeta[]>([]);
  const favoriteKeysRef = useRef<Set<string>>(favoriteKeys);
  const batchCancelRef = useRef(false);
  const quotaWarnedRef = useRef(false);

  modsRef.current = mods;
  cachedMetasRef.current = cachedMetas;
  favoriteKeysRef.current = favoriteKeys;
  const folderInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const surfaceCacheRef = useRef<SpriteSurfaceCache>(new SpriteSurfaceCache());
  const dragDepthRef = useRef(0);

  const showToast = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ text, kind });
  }, []);

  const persistModToCache = useCallback(
    async (
      mod: RoAMod,
      src: ModFileSource,
      opts?: { notifyFav?: boolean; finished?: boolean },
    ): Promise<boolean> => {
      if (mod.sourceKind === 'demo' || !src.snapshotFiles) return false;
      try {
        const files = await src.snapshotFiles();
        let totalBytes = 0;
        for (const bytes of Object.values(files)) {
          totalBytes += bytes.byteLength;
        }
        const storageKey = getFavoriteKey(mod);
        const savedAt = Date.now();
        const metaBase = {
          storageKey,
          id: mod.id,
          numericId: mod.numericId,
          name: mod.name,
          author: mod.author,
          description: mod.description,
          modType: mod.modType,
          version: mod.version,
          finished: opts?.finished ?? true,
          attacksExtracted: mod.parseStats.attacksExtracted,
          savedAt,
        };
        const res = await saveImportedModCache(metaBase, files);
        if (res.saved) {
          const nextMeta: CachedImportedModMeta = {
            ...metaBase,
            totalBytes,
            thumbBytes: extractThumbBytesFromFiles(files),
          };
          setCachedMetas((prev) => {
            const filtered = prev.filter((item) => item.storageKey !== storageKey);
            const updated = [nextMeta, ...filtered];
            cachedMetasRef.current = updated;
            return updated;
          });
          if (opts?.notifyFav) {
            showToast(t.library.savedFavCachedToast);
          }
          return true;
        }
        if (res.reason === 'quota' && !quotaWarnedRef.current) {
          quotaWarnedRef.current = true;
          showToast(t.library.cacheQuotaToast, 'err');
        } else if (res.reason === 'blocked' && opts?.notifyFav) {
          showToast(t.library.savedFavOnlyKeyToast);
        }
        return false;
      } catch {
        return false;
      }
    },
    [
      showToast,
      t.library.cacheQuotaToast,
      t.library.savedFavCachedToast,
      t.library.savedFavOnlyKeyToast,
    ],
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
        // Keep the imported character in local cache; unstarring only removes its favorite star
        return;
      }

      // Already cached locally in IndexedDB
      if (cachedMetasRef.current.some((m) => m.storageKey === key)) {
        showToast(t.library.savedFavCachedToast);
        return;
      }

      // Loaded in memory: ensure it is persisted locally
      const loaded = modsRef.current.find((m) => getFavoriteKey(m) === key);
      if (loaded) {
        const src = sourcesByModIdRef.current.get(loaded.id);
        if (src) {
          void persistModToCache(loaded, src, { notifyFav: true });
        }
        return;
      }

      // If starred directly from the Workshop library before opening, cache in background
      if (libEntry) {
        void (async () => {
          try {
            const sources = await libEntry.loadSources();
            const firstSrc = sources[0];
            if (!firstSrc) return;
            const parsed = await parseRoAMod(firstSrc);
            sourcesByModIdRef.current.set(parsed.id, firstSrc);
            const cached = await persistModToCache(parsed, firstSrc, {
              notifyFav: true,
              finished: libEntry.finished,
            });
            if (!cached) {
              setMods((prev) => {
                if (prev.some((m) => m.id === parsed.id)) return prev;
                return [...prev, parsed];
              });
            }
          } catch {
            // keep star key saved even if background cache fails
          }
        })();
      }
    },
    [persistModToCache, showToast, t.library.savedFavCachedToast],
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

  const activeForm = useMemo(() => {
    if (!activeMod?.forms?.length) return null;
    return activeMod.forms.find((f) => f.id === activeFormId) ?? activeMod.forms[0];
  }, [activeMod, activeFormId]);

  const activeModView = useMemo(() => {
    if (!activeMod || !activeForm) return activeMod;
    return {
      ...activeMod,
      moves: activeForm.moves,
      stats: activeForm.stats,
    };
  }, [activeMod, activeForm]);

  const baseMove = useMemo(
    () =>
      activeModView?.moves.find((mv) => mv.id === selectedMoveId) ??
      activeModView?.moves[0] ??
      null,
    [activeModView, selectedMoveId],
  );

  const simulatedMove = useMemo(() => {
    if (!baseMove || !activeModView || renderOpts.staticOnly) return baseMove;
    const dummyDim = renderOpts.showDummy
      ? getDummyDimensions(renderOpts.dummyPreset, renderOpts.dummyPose)
      : null;
    return simulate(activeModView, baseMove, {
      air: renderOpts.useAirSprite || renderOpts.activeAltSpriteId === 'air' ? true : undefined,
      movement: renderOpts.simMove,
      whiff: renderOpts.whiffMode,
      hold: renderOpts.hold,
      strongCharge: renderOpts.strongCharge,
      floor: renderOpts.floor,
      floorLeft: renderOpts.floorLeft,
      floorRight: renderOpts.floorRight,
      dummy: dummyDim
        ? {
            x: renderOpts.flip ? -renderOpts.dummyX : renderOpts.dummyX,
            y: renderOpts.dummyY,
            w: dummyDim.w,
            h: dummyDim.h,
          }
        : undefined,
      wall: renderOpts.showWall
        ? {
            x: renderOpts.flip ? -renderOpts.wallX : renderOpts.wallX,
            y: renderOpts.wallY,
            w: renderOpts.wallW,
            h: renderOpts.wallH,
          }
        : undefined,
    });
  }, [baseMove, activeModView, renderOpts.staticOnly, renderOpts.useAirSprite, renderOpts.activeAltSpriteId,
      renderOpts.simMove, renderOpts.whiffMode, renderOpts.hold, renderOpts.strongCharge,
      renderOpts.floor, renderOpts.floorLeft, renderOpts.floorRight,
      renderOpts.showDummy, renderOpts.dummyPreset, renderOpts.dummyPose, renderOpts.dummyX, renderOpts.dummyY,
      renderOpts.showWall, renderOpts.wallX, renderOpts.wallY, renderOpts.wallW, renderOpts.wallH, renderOpts.flip]);

  const holdProbe = useMemo(() => {
    if (!baseMove || !activeModView || renderOpts.staticOnly) return null;
    if (baseMove.chargeWindow !== null || !simulatedMove?.scene?.canHold) return null;
    const dummyDim = renderOpts.showDummy
      ? getDummyDimensions(renderOpts.dummyPreset, renderOpts.dummyPose)
      : null;
    try {
      return probeHoldOptions(activeModView, baseMove, {
        air: renderOpts.useAirSprite || renderOpts.activeAltSpriteId === 'air' ? true : undefined,
        movement: renderOpts.simMove,
        whiff: renderOpts.whiffMode,
        floor: renderOpts.floor,
        floorLeft: renderOpts.floorLeft,
        floorRight: renderOpts.floorRight,
        dummy: dummyDim
          ? {
              x: renderOpts.flip ? -renderOpts.dummyX : renderOpts.dummyX,
              y: renderOpts.dummyY,
              w: dummyDim.w,
              h: dummyDim.h,
            }
          : undefined,
        wall: renderOpts.showWall
          ? {
              x: renderOpts.flip ? -renderOpts.wallX : renderOpts.wallX,
              y: renderOpts.wallY,
              w: renderOpts.wallW,
              h: renderOpts.wallH,
            }
          : undefined,
      });
    } catch (err) {
      console.error('[holdProbe] failed:', err);
      return null;
    }
  }, [baseMove, activeModView, renderOpts.staticOnly, simulatedMove?.scene?.canHold,
      renderOpts.useAirSprite, renderOpts.activeAltSpriteId, renderOpts.simMove, renderOpts.whiffMode,
      renderOpts.floor, renderOpts.floorLeft, renderOpts.floorRight,
      renderOpts.showDummy, renderOpts.dummyPreset, renderOpts.dummyPose, renderOpts.dummyX, renderOpts.dummyY,
      renderOpts.showWall, renderOpts.wallX, renderOpts.wallY, renderOpts.wallW, renderOpts.wallH, renderOpts.flip]);

  const activeMove = useMemo(() => simulatedMove ? focusScene(simulatedMove,renderOpts.focus) : null,
    [simulatedMove,renderOpts.focus]);

  const totalFrames = Math.max(
    1,
    getEffectiveTotalFrames(activeMove, renderOpts.whiffMode),
  );

  // Clamp frame if whiffMode or move changes
  useEffect(() => {
    setFrame((f) => Math.min(f, totalFrames - 1));
  }, [totalFrames]);

  const ingestSources = useCallback(
    async (
      sources: ModFileSource[],
      opts?: { dirHandle?: FileSystemDirectoryHandle; replaceAll?: boolean; finished?: boolean },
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
          // Persist EVERY imported character to two-tier IndexedDB cache so restarts never lose them
          if (mod.sourceKind !== 'demo' && !quotaWarnedRef.current) {
            await persistModToCache(mod, src, { finished: opts?.finished });
          }
        }

        surfaceCacheRef.current.clear();

        const first = parsed[0];
        const cachedKeySet = new Set(cachedMetasRef.current.map((m) => m.storageKey));
        setMods((prev) =>
          mergeModsWithRamCap(prev, parsed, first.id, cachedKeySet, Boolean(opts?.replaceAll)),
        );

        setActiveModId(first.id);
        setActiveFormId('default');
        setSelectedMoveId(pickPreferredMoveId(first));
        setFrame(0);
        if (first.sourceKind !== 'demo') {
          void saveLastActiveModKey(getFavoriteKey(first));
        }
        setRenderOpts((prev) => ({
          ...prev,
          paletteIndex: 0,
          rawMask: false,
          hold: undefined,
      strongCharge: undefined,
          floorLeft: undefined,
          floorRight: undefined,
          focus: undefined,          useAirSprite: false,
          activeAltSpriteId: null,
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
    [persistModToCache, showToast, t.hud.importError, t.hud.loading, t.hud.noValidModFound],
  );

  // Startup: load lightweight index of ALL cached characters (< 50ms even for 700+)
  // and eagerly parse ONLY ONE character (last viewed -> favorite -> latest -> demo) for instant boot!
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingText(t.hud.loading);
      // Read favorite keys BEFORE migrating legacy favorite_mods so no legacy star is ever lost
      const persistedKeys = await loadAllFavoriteKeys();
      if (cancelled) return;

      const [demoSources, savedMetas, lastActiveKey] = await Promise.all([
        loadBundledDemoSources(),
        loadAllCachedImportedMeta(),
        loadLastActiveModKey(),
      ]);
      if (cancelled) return;

      if (persistedKeys.size > 0) {
        setFavoriteKeys(persistedKeys);
      }
      if (savedMetas.length > 0) {
        cachedMetasRef.current = savedMetas;
        setCachedMetas(savedMetas);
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

      // Eagerly parse ONLY the single initial character (last active > first favorite > newest)
      let restoredActiveMod: RoAMod | null = null;
      if (savedMetas.length > 0) {
        const pick =
          (lastActiveKey ? savedMetas.find((m) => m.storageKey === lastActiveKey) : undefined) ??
          savedMetas.find((m) => persistedKeys.has(m.storageKey)) ??
          savedMetas[0];

        if (pick) {
          try {
            const filesRec = await loadCachedImportedFiles(pick.storageKey);
            if (!cancelled && filesRec) {
              const src = new CachedModFileSource(filesRec);
              const m = await parseRoAMod(src);
              sourcesByModIdRef.current.set(m.id, src);
              initialMods.push(m);
              restoredActiveMod = m;

              // Backfill richer metadata for records migrated from legacy v1 cache
              if (pick.attacksExtracted === 0 && m.parseStats.attacksExtracted > 0) {
                void persistModToCache(m, src, { finished: pick.finished });
              }
            }
          } catch {
            // ignore corrupted entry; demo stays available
          }
        }
      }

      if (cancelled) return;
      if (initialMods.length > 0) {
        setMods(initialMods);
        const firstChoice = restoredActiveMod ?? initialMods[0];
        setActiveModId(firstChoice.id);
        setSelectedMoveId(pickPreferredMoveId(firstChoice));
        setFrame(0);
        if (savedMetas.length > 0) {
          showToast(`${t.library.restoredSavedToast}${savedMetas.length}`);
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
    const target = modsRef.current.find((m) => m.id === modId) ?? null;
    if (!target) return;
    surfaceCacheRef.current.clear();
    setActiveModId(target.id);
    setActiveFormId('default');
    setSelectedMoveId(pickPreferredMoveId(target));
    setFrame(0);
    void saveLastActiveModKey(target.sourceKind === 'demo' ? null : getFavoriteKey(target));
    setRenderOpts((prev) => ({
      ...prev,
      paletteIndex: 0,
      rawMask: false,
      hold: undefined,
      strongCharge: undefined,
      floorLeft: undefined,
      floorRight: undefined,
      focus: undefined,      useAirSprite: false,
      activeAltSpriteId: null,
      hoveredHitboxIndex: null,
      selectedHitboxIndex: null,
    }));
  };

  /** Lazily loads a cached character's files from IndexedDB when clicked (~15 ms). */
  const handleSelectCachedMod = async (meta: CachedImportedModMeta) => {
    const existing = modsRef.current.find(
      (m) => m.id === meta.id || getFavoriteKey(m) === meta.storageKey,
    );
    if (existing) {
      handleSelectMod(existing.id);
      return;
    }

    setLoadingText(`${t.hud.loading} (${meta.name})`);
    try {
      const filesRec = await loadCachedImportedFiles(meta.storageKey);
      if (!filesRec) {
        // Stale metadata without payload: clean it up gracefully
        setCachedMetas((prev) => prev.filter((item) => item.storageKey !== meta.storageKey));
        void removeImportedModCache(meta.storageKey);
        showToast(t.hud.noValidModFound, 'err');
        return;
      }
      const src = new CachedModFileSource(filesRec);
      const parsed = await parseRoAMod(src);
      sourcesByModIdRef.current.set(parsed.id, src);
      surfaceCacheRef.current.clear();

      const cachedKeySet = new Set(cachedMetasRef.current.map((m) => m.storageKey));
      setMods((prev) => mergeModsWithRamCap(prev, [parsed], parsed.id, cachedKeySet));
      setActiveModId(parsed.id);
      setActiveFormId('default');
      setSelectedMoveId(pickPreferredMoveId(parsed));
      setFrame(0);
      void saveLastActiveModKey(meta.storageKey);
      setRenderOpts((prev) => ({
        ...prev,
        paletteIndex: 0,
        rawMask: false,
        hold: undefined,
      strongCharge: undefined,
        floorLeft: undefined,
        floorRight: undefined,
        focus: undefined,        useAirSprite: false,
        activeAltSpriteId: null,
        hoveredHitboxIndex: null,
        selectedHitboxIndex: null,
      }));

      if (meta.attacksExtracted === 0 && parsed.parseStats.attacksExtracted > 0) {
        void persistModToCache(parsed, src, { finished: meta.finished });
      }
    } catch (err) {
      showToast(
        `${t.hud.importError}${err instanceof Error ? err.message : String(err)}`,
        'err',
      );
    } finally {
      setLoadingText(null);
    }
  };

  const handleSelectMove = (moveId: string) => {
    setSelectedMoveId(moveId);
    setFrame(0);
    setRenderOpts((prev) => ({
      ...prev,
      hold: undefined,
      strongCharge: undefined,
      focus: undefined,      useAirSprite: false,
      activeAltSpriteId: null,
      hoveredHitboxIndex: null,
      selectedHitboxIndex: null,
    }));
  };

  const handleSelectForm = (formId: string) => {
    setActiveFormId(formId);
    const targetForm = activeMod?.forms?.find((f) => f.id === formId);
    if (activeMod && targetForm) {
      const keepSame = selectedMoveId && targetForm.moves.some((m) => m.id === selectedMoveId);
      if (!keepSame) {
        setSelectedMoveId(pickPreferredMoveId({ ...activeMod, moves: targetForm.moves }));
      }
    }
    setFrame(0);
    setRenderOpts((prev) => ({
      ...prev,
      hold: undefined,
      strongCharge: undefined,
      focus: undefined,      useAirSprite: false,
      activeAltSpriteId: null,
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
    // If already loaded in memory, switch immediately
    const existing = mods.find((m) => m.id === entry.id);
    if (existing) {
      handleSelectMod(existing.id);
      return;
    }
    setLoadingText(`${t.hud.loading} (${entry.name})`);
    try {
      const sources = await entry.loadSources();
      await ingestSources(sources, { dirHandle: entry.dirHandle, finished: entry.finished });
    } catch (err) {
      setLoadingText(null);
      showToast(
        `${t.hud.importError}${err instanceof Error ? err.message : String(err)}`,
        'err',
      );
    }
  };

  const handleBatchImportEntries = async (entries: LibraryModEntry[]) => {
    const existingIds = new Set<string>();
    for (const m of modsRef.current) {
      existingIds.add(m.id);
      existingIds.add(getFavoriteKey(m));
    }
    for (const c of cachedMetasRef.current) {
      existingIds.add(c.id);
      existingIds.add(c.storageKey);
    }

    const queue = entries.filter(
      (e) => !existingIds.has(e.id) && !existingIds.has(getFavoriteKey(e)),
    );
    if (queue.length === 0) {
      if (entries.length > 0) {
        const firstEntry = entries[0];
        const inRam = modsRef.current.find((m) => m.id === firstEntry.id);
        if (inRam) {
          handleSelectMod(inRam.id);
        } else {
          const inCache = cachedMetasRef.current.find(
            (c) => c.id === firstEntry.id || c.storageKey === getFavoriteKey(firstEntry),
          );
          if (inCache) void handleSelectCachedMod(inCache);
        }
      }
      return;
    }

    batchCancelRef.current = false;
    setBatchProgress({ done: 0, total: queue.length, currentName: queue[0].name });

    let done = 0;
    let importedCount = 0;
    let firstImported: RoAMod | null = null;
    const pendingRamFlush: RoAMod[] = [];

    const flushPending = () => {
      if (pendingRamFlush.length === 0) return;
      const chunk = pendingRamFlush.splice(0, pendingRamFlush.length);
      const cachedKeySet = new Set(cachedMetasRef.current.map((m) => m.storageKey));
      const keepId = firstImported?.id ?? activeModId;
      setMods((prev) => mergeModsWithRamCap(prev, chunk, keepId, cachedKeySet));
    };

    const CONCURRENCY = 4;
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
              const cachedOk = !quotaWarnedRef.current
                ? await persistModToCache(parsed, src, { finished: entry.finished })
                : false;

              if (!firstImported) {
                firstImported = parsed;
                sourcesByModIdRef.current.set(parsed.id, src);
                if (entry.dirHandle) {
                  dirHandlesRef.current.set(parsed.id, entry.dirHandle);
                }
                pendingRamFlush.push(parsed);
              } else if (!cachedOk) {
                // Only hold in RAM when IndexedDB cache is unavailable/full
                sourcesByModIdRef.current.set(parsed.id, src);
                if (entry.dirHandle) {
                  dirHandlesRef.current.set(parsed.id, entry.dirHandle);
                }
                pendingRamFlush.push(parsed);
              }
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
      setActiveFormId('default');
      setSelectedMoveId(pickPreferredMoveId(target));
      setFrame(0);
      void saveLastActiveModKey(getFavoriteKey(target));
      setRenderOpts((prev) => ({
        ...prev,
        paletteIndex: 0,
        rawMask: false,
        hold: undefined,
      strongCharge: undefined,
        focus: undefined,        useAirSprite: false,
        activeAltSpriteId: null,
        hoveredHitboxIndex: null,
        selectedHitboxIndex: null,
      }));
    }

    showToast(`${t.library.batchDoneToast} ${importedCount}`);
  };

  const handleCancelBatchImport = () => {
    batchCancelRef.current = true;
  };

  const handleRemoveSavedMod = (storageKey: string, modId: string) => {
    dirHandlesRef.current.delete(modId);
    sourcesByModIdRef.current.delete(modId);
    void removeImportedModCache(storageKey);

    setCachedMetas((prev) => {
      const updated = prev.filter((item) => item.storageKey !== storageKey && item.id !== modId);
      cachedMetasRef.current = updated;
      return updated;
    });

    setMods((prev) => {
      const next = prev.filter((m) => m.id !== modId && getFavoriteKey(m) !== storageKey);
      if (activeModId === modId && next.length > 0) {
        setActiveModId(next[0].id);
        setSelectedMoveId(pickPreferredMoveId(next[0]));
        setFrame(0);
        void saveLastActiveModKey(
          next[0].sourceKind === 'demo' ? null : getFavoriteKey(next[0]),
        );
      }
      return next;
    });
  };

  const handleClearImportedMods = () => {
    dirHandlesRef.current.clear();
    quotaWarnedRef.current = false;
    void clearAllImportedModCaches();
    void saveLastActiveModKey(null);
    cachedMetasRef.current = [];
    setCachedMetas([]);

    setMods((prev) => {
      const kept = prev.filter((m) => m.sourceKind === 'demo');
      for (const m of prev) {
        if (m.sourceKind !== 'demo') {
          sourcesByModIdRef.current.delete(m.id);
        }
      }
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
    if (['hold', 'staticOnly'].some(key => key in patch)) setFrame(0);
    setRenderOpts(prev => ({
      ...prev,
      ...('hold' in patch
        ? { focus: undefined, selectedHitboxIndex: null, hoveredHitboxIndex: null } : {}),
      ...patch,
    }));
  }, []);

  const handleExportPng = () => {
    if (!canvasRef.current || !activeModView || !activeMove) return;
    exportCanvasPng(canvasRef.current, activeModView, activeMove, frame);
    showToast(t.exportedPngToast);
  };

  const handleExportGif = async () => {
    if (!activeModView || !activeMove || exportingGif) return;
    setExportingGif(true);
    try {
      await exportMoveGif(activeModView, activeMove, renderOpts, surfaceCacheRef.current, speed);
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
    if (!activeModView) return;
    const md = generateMarkdownFrameTable(activeModView, locale);
    try {
      await navigator.clipboard.writeText(md);
      showToast(t.copiedToast);
    } catch {
      showToast('Clipboard write blocked', 'err');
    }
  };

  const handleDownloadCsv = () => {
    if (!activeModView) return;
    downloadCsvFrameTable(activeModView);
  };

  const savedCount = useMemo(() => {
    const keys = new Set<string>();
    for (const m of mods) keys.add(getFavoriteKey(m));
    for (const c of cachedMetas) keys.add(c.storageKey);
    return keys.size;
  }, [mods, cachedMetas]);

  return (
    <div className="app-shell">
      <HeaderBar
        mods={mods}
        activeMod={activeMod}
        savedCount={savedCount}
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
          mod={activeModView}
          activeFormId={activeForm?.id ?? 'default'}
          onSelectForm={handleSelectForm}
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
            mod={activeModView}
            activeFormLabel={activeForm && !activeForm.isDefault ? activeForm.label : null}
            move={activeMove}
            frame={frame}
            renderOpts={renderOpts}
            holdProbe={holdProbe}
            onUpdateOpts={handleUpdateOpts}
            onResetView={() => handleUpdateOpts({ zoom: 2.5, panX: 0, panY: 56, floorLeft: undefined, floorRight: undefined })}
            onSelectHitbox={(hbIdx) => handleUpdateOpts({ selectedHitboxIndex: hbIdx })}
            onSelectMove={handleSelectMove}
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
          mod={activeModView}
          move={activeMove}
          frame={frame}
          whiffMode={renderOpts.whiffMode}
          hoveredHitboxIndex={renderOpts.hoveredHitboxIndex}
          selectedHitboxIndex={renderOpts.selectedHitboxIndex}
          onSelectHitbox={(hbIdx) => handleUpdateOpts({ selectedHitboxIndex: hbIdx })}
          onJumpToFrame={(f) => {
            setPlaying(false);
            const cap = Math.max(1, getEffectiveTotalFrames(activeMove, renderOpts.whiffMode));
            setFrame(Math.max(0, Math.min(cap - 1, f)));
          }}
        />
      </div>

      <CharacterLibraryModal
        open={charLibraryOpen}
        onClose={() => setCharLibraryOpen(false)}
        loadedMods={mods}
        cachedMetas={cachedMetas}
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
        onSelectCachedMod={(meta) => {
          void handleSelectCachedMod(meta);
        }}
        onRemoveSavedMod={handleRemoveSavedMod}
        onClearImportedMods={handleClearImportedMods}
        onSelectLibraryEntry={handleSelectLibraryEntry}
        onBatchImportEntries={handleBatchImportEntries}
        onCancelBatchImport={handleCancelBatchImport}
        onOpenFolder={handleImportFolder}
      />

      <FrameTableModal
        open={frameTableOpen}
        mod={activeModView}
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
