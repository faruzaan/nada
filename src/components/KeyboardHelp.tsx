import { useI18n } from '../i18n';
import { Modal } from './Modal';

const SHORTCUTS = [
  ['Space', 'Putar / jeda'],
  ['← / →', 'Mundur / maju 5 detik'],
  ['Shift + ← / →', 'Lagu sebelumnya / berikutnya'],
  ['↑ / ↓', 'Volume naik / turun'],
  ['M', 'Bisukan'],
  ['?', 'Buka bantuan shortcut'],
  ['Esc', 'Tutup modal'],
];

export function KeyboardHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <Modal open={open} onClose={onClose} title={t('Shortcut keyboard')}>
      <div className="shortcut-list">
        {SHORTCUTS.map(([keys, description]) => (
          <div key={keys} className="shortcut-row">
            <kbd>{keys}</kbd>
            <span>{t(description)}</span>
          </div>
        ))}
      </div>
    </Modal>
  );
}
