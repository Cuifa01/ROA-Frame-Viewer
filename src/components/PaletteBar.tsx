import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight, Eye, EyeOff, Palette, Sparkles } from 'lucide-react';
import type { ColorData, PaletteProfile } from '../engine/types';
import { useI18n } from '../i18n';

interface PaletteBarProps {
  colorData: ColorData | null;
  paletteIndex: number;
  rawMask: boolean;
  onSelectPalette: (index: number) => void;
  onToggleRawMask: () => void;
}

function getSwatchColors(p: PaletteProfile): string[] {
  const keys = Object.keys(p.effectiveSlots)
    .map(Number)
    .sort((a, b) => a - b)
    .slice(0, 4);
  if (keys.length === 0) return ['#888'];
  return keys.map((k) => {
    const c = p.effectiveSlots[k];
    return `rgb(${c.r}, ${c.g}, ${c.b})`;
  });
}

export const PaletteBar: React.FC<PaletteBarProps> = ({
  colorData,
  paletteIndex,
  rawMask,
  onSelectPalette,
  onToggleRawMask,
}) => {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);

  if (!colorData || colorData.palettes.length === 0) {
    return null;
  }

  const scrollBy = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const hasMany = colorData.palettes.length > 6;

  return (
    <div className="palette-bar">
      <div className="palette-bar-label">
        <Palette size={13} />
        <span>{t.palette.label}</span>
        <span className="palette-count">{colorData.palettes.length}</span>
        {colorData.hasInitShaderOverrides && (
          <span className="shader-badge" title={t.palette.shaderOverrideTip}>
            <Sparkles size={11} />
            shader
          </span>
        )}
      </div>

      {hasMany && (
        <button
          className="palette-scroll-btn"
          onClick={() => scrollBy(-180)}
          aria-label="Scroll palettes left"
        >
          <ChevronLeft size={13} />
        </button>
      )}

      <div
        className="palette-swatches"
        ref={scrollRef}
        onWheel={(e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && scrollRef.current) {
            e.preventDefault();
            scrollRef.current.scrollLeft += e.deltaY;
          }
        }}
      >
        {colorData.palettes.map((pal) => {
          const colors = getSwatchColors(pal);
          const isActive = !rawMask && pal.index === paletteIndex;
          return (
            <button
              key={pal.index}
              className={`palette-chip ${isActive ? 'active' : ''}`}
              onClick={() => {
                if (rawMask) onToggleRawMask();
                onSelectPalette(pal.index);
              }}
              title={`Alt ${pal.index}: ${pal.name}`}
            >
              <span className="swatch-strips">
                {colors.map((bg, i) => (
                  <span key={i} className="swatch-seg" style={{ backgroundColor: bg }} />
                ))}
              </span>
              <span className="palette-chip-name">
                {pal.index === 0 ? 'Default' : `${pal.index}`}
              </span>
            </button>
          );
        })}
      </div>

      {hasMany && (
        <button
          className="palette-scroll-btn"
          onClick={() => scrollBy(180)}
          aria-label="Scroll palettes right"
        >
          <ChevronRight size={13} />
        </button>
      )}

      <button
        className={`btn btn-xs ${rawMask ? 'active-amber' : ''}`}
        onClick={onToggleRawMask}
        title={t.palette.rawMask}
      >
        {rawMask ? <EyeOff size={12} /> : <Eye size={12} />}
        <span>{t.palette.rawMask}</span>
      </button>
    </div>
  );
};
