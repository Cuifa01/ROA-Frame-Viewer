import React from 'react';
import { FolderDown } from 'lucide-react';
import { useI18n } from '../i18n';

interface DropOverlayProps {
  visible: boolean;
}

export const DropOverlay: React.FC<DropOverlayProps> = ({ visible }) => {
  const { t } = useI18n();
  if (!visible) return null;

  return (
    <div className="drop-overlay">
      <div className="drop-overlay-card">
        <div className="drop-overlay-icon">
          <FolderDown size={42} />
        </div>
        <h2>{t.dropOverlay.title}</h2>
        <p>{t.dropOverlay.subtitle}</p>
      </div>
    </div>
  );
};
