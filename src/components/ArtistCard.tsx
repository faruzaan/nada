import { Link } from 'react-router-dom';
import { Play } from 'lucide-react';
import type { ArtistSummary } from '../../shared/types';
import { usePlayArtist } from '../player/actions';
import { Cover } from './Cover';
import { PlayButton } from './PlayButton';

export function ArtistCard({ artist }: { artist: ArtistSummary }) {
  const playArtist = usePlayArtist();

  return (
    <article className="media-card artist-card">
      <div className="media-card__art media-card__art--round">
        <Link to={`/artist/${artist.id}`} aria-label={`Buka artist ${artist.name}`}>
          <Cover
            albumId={artist.coverAlbumId}
            version={artist.coverVersion}
            color={artist.color}
            title={artist.name}
            size={320}
          />
        </Link>
        <PlayButton
          playing={false}
          size="md"
          className="media-card__play"
          onClick={() => void playArtist(artist.id)}
        />
      </div>
      <Link to={`/artist/${artist.id}`} className="media-card__title">
        {artist.name}
      </Link>
      <div className="media-card__sub">
        {artist.albumCount} album · {artist.trackCount} lagu
      </div>
    </article>
  );
}
