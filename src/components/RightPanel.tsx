import { ListMusic, Mic2, X } from 'lucide-react';
import { useCurrentTrack, usePlayer } from '../player/store';
import { LyricsPanel } from './LyricsPanel';
import { QueueList } from './QueueList';

export function RightPanel() {
  const panel = usePlayer((state) => state.rightPanel);
  const setPanel = usePlayer((state) => state.setRightPanel);
  const track = useCurrentTrack();

  if (!panel) return null;

  return (
    <aside className="right-panel">
      <div className="right-panel__tabs">
        <button
          type="button"
          className={`right-panel__tab ${panel === 'queue' ? 'is-active' : ''}`}
          onClick={() => setPanel('queue')}
        >
          <ListMusic size={16} /> Antrean
        </button>
        <button
          type="button"
          className={`right-panel__tab ${panel === 'lyrics' ? 'is-active' : ''}`}
          onClick={() => setPanel('lyrics')}
        >
          <Mic2 size={16} /> Lirik
        </button>
        <button
          type="button"
          className="icon-button icon-button--small right-panel__close"
          onClick={() => setPanel(null)}
          aria-label="Tutup panel"
        >
          <X size={17} />
        </button>
      </div>
      <div className="right-panel__body">
        {panel === 'queue' ? <QueueList /> : <LyricsPanel track={track} />}
      </div>
    </aside>
  );
}
