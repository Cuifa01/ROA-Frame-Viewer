import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  Download,
  FileArchive,
  FileSpreadsheet,
  Film,
  FolderOpen,
  Globe,
  RefreshCw,
  Table2,
  Copy,
} from 'lucide-react';
import brandIconUrl from '../assets/brand-icon.png';
import type { RoAMod } from '../engine/types';
import { useI18n } from '../i18n';

interface HeaderBarProps {
  mods: RoAMod[];
  activeMod: RoAMod | null;
  savedCount: number;
  libraryCount: number;
  onOpenCharLibrary: () => void;
  onImportFolder: () => void;
  onImportZipFiles: (files: File[]) => void;
  onReloadMod: () => void;
  onOpenFrameTable: () => void;
  onExportPng: () => void;
  onExportGif: () => void;
  onCopyMarkdown: () => void;
  onDownloadCsv: () => void;
  exportingGif: boolean;
  loadingText: string | null;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  mods,
  activeMod,
  savedCount,
  libraryCount,
  onOpenCharLibrary,
  onImportFolder,
  onImportZipFiles,
  onReloadMod,
  onOpenFrameTable,
  onExportPng,
  onExportGif,
  onCopyMarkdown,
  onDownloadCsv,
  exportingGif,
  loadingText,
}) => {
  const { locale, setLocale, t } = useI18n();
  const [exportOpen, setExportOpen] = useState(false);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <header className="app-header">
      <div className="header-left">
        <div className="brand-block">
          <div className="brand-mark">
            <img className="brand-icon-img" src={brandIconUrl} alt="ROA Frame Viewer" />
          </div>
          <div className="brand-text">
            <span className="brand-title">{t.appTitle}</span>
            <a
              className="brand-author"
              href="https://github.com/Cuifa01/ROA-Frame-Viewer"
              target="_blank"
              rel="noopener noreferrer"
              title="ROA Frame Viewer · By Nanami"
            >
              By Nanami
            </a>
          </div>
        </div>

        <div className="header-divider" />

        {activeMod && (
          <button
            className="mod-switcher-btn"
            onClick={onOpenCharLibrary}
            title={t.library.switchCharTip}
          >
            {activeMod.iconUrl || activeMod.portraitUrl ? (
              <img
                className="mod-avatar"
                src={activeMod.iconUrl || activeMod.portraitUrl || ''}
                alt={activeMod.name}
              />
            ) : (
              <div className="mod-avatar placeholder">
                {activeMod.name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="mod-switcher-text">
              <span className="mod-switcher-name">{activeMod.name}</span>
              <span className="mod-switcher-sub">
                {activeMod.numericId
                  ? `ID: ${activeMod.numericId}`
                  : activeMod.sourceKind === 'demo'
                    ? 'Demo'
                    : activeMod.id}
                {' · '}
                {activeMod.parseStats.attacksExtracted} atk
              </span>
            </div>
            {libraryCount > 0 ? (
              <span className="mod-switcher-count">{libraryCount}</span>
            ) : savedCount > 1 ? (
              <span className="mod-switcher-count">{savedCount}</span>
            ) : mods.length > 1 ? (
              <span className="mod-switcher-count">{mods.length}</span>
            ) : null}
            <ChevronDown size={14} className="mod-switcher-chev" />
          </button>
        )}

        {loadingText && <span className="header-status-pill loading">{loadingText}</span>}
      </div>

      <div className="header-actions">
        <button className="btn btn-primary" onClick={onImportFolder} title={t.importFolder}>
          <FolderOpen size={14} />
          <span>{t.importFolder}</span>
        </button>

        <button
          className="btn"
          onClick={() => zipInputRef.current?.click()}
          title={t.importZip}
        >
          <FileArchive size={14} />
          <span>{t.importZip}</span>
        </button>
        <input
          ref={zipInputRef}
          type="file"
          accept=".zip"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            const list = e.target.files ? Array.from(e.target.files) : [];
            if (list.length > 0) onImportZipFiles(list);
            e.target.value = '';
          }}
        />

        {activeMod?.canReload && (
          <button className="btn" onClick={onReloadMod} title={t.reloadMod}>
            <RefreshCw size={14} />
            <span>{t.reloadMod}</span>
          </button>
        )}

        <div className="header-divider" />

        <button
          className="btn"
          onClick={onOpenFrameTable}
          disabled={!activeMod}
          title={t.frameTable}
        >
          <Table2 size={14} />
          <span>{t.frameTable}</span>
        </button>

        <div className="dropdown-wrap" ref={exportMenuRef}>
          <button
            className="btn"
            onClick={() => setExportOpen((v) => !v)}
            disabled={!activeMod || exportingGif}
          >
            <Download size={14} />
            <span>{exportingGif ? t.exportingGif : t.exportBtn}</span>
            <ChevronDown size={13} />
          </button>
          {exportOpen && (
            <div className="dropdown-menu">
              <button
                className="dropdown-item"
                onClick={() => {
                  setExportOpen(false);
                  onExportPng();
                }}
              >
                <Camera size={14} />
                <span>{t.exportPng}</span>
              </button>
              <button
                className="dropdown-item"
                onClick={() => {
                  setExportOpen(false);
                  onExportGif();
                }}
              >
                <Film size={14} />
                <span>{t.exportGif}</span>
              </button>
              <div className="dropdown-sep" />
              <button
                className="dropdown-item"
                onClick={() => {
                  setExportOpen(false);
                  onCopyMarkdown();
                }}
              >
                <Copy size={14} />
                <span>{t.exportMarkdown}</span>
              </button>
              <button
                className="dropdown-item"
                onClick={() => {
                  setExportOpen(false);
                  onDownloadCsv();
                }}
              >
                <FileSpreadsheet size={14} />
                <span>{t.exportCsv}</span>
              </button>
            </div>
          )}
        </div>

        <button
          className="btn btn-lang"
          onClick={() => setLocale(locale === 'zh' ? 'en' : 'zh')}
          title="Switch language / 切换语言"
        >
          <Globe size={14} />
          <span>{locale === 'zh' ? 'EN' : '中文'}</span>
        </button>
      </div>
    </header>
  );
};
