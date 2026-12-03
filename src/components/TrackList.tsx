import type { Track } from '../../shared/types';
import { useI18n } from '../i18n';
import { usePlayer, useCurrentTrack } from '../player/store';
import { EmptyState } from './EmptyState';
import { TrackRow } from './TrackRow';

interface TrackListProps {
  tracks: Track[];
  contextLabel: string;
  showAlbum?: boolean;
  showCover?: boolean;
  onRemove?: (track: Track) => void;
  emptyTitle?: string;
  emptyMessage?: string;
}

export function TrackList({
  tracks,
  contextLabel,
  showAlbum = false,
  showCover = false,
  onRemove,
  emptyTitle,
  emptyMessage,
}: TrackListProps) {
  const { t } = useI18n();
  const playQueue = usePlayer((state) => state.playQueue);
  const current = useCurrentTrack();

  if (tracks.length === 0) {
    return <EmptyState title={emptyTitle ?? t('Belum ada lagu')} message={emptyMessage} />;
  }

  return (
    <div className="track-list">
      {tracks.map((track, index) => (
        <TrackRow
          key={`${track.id}-${index}`}
          track={track}
          index={index}
          showAlbum={showAlbum}
          showCover={showCover}
          onPlay={() => {
            if (current?.id === track.id) {
              usePlayer.getState().toggle();
              return;
            }
            playQueue(tracks, index, contextLabel);
          }}
          onRemove={onRemove ? () => onRemove(track) : undefined}
        />
      ))}
    </div>
  );
}
