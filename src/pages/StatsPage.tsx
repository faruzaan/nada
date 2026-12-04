import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BarChart3, Clock3, Disc3, Music2, Play, Sparkles, UserRound } from 'lucide-react';
import type { ListeningStats, Track } from '../../shared/types';
import { api } from '../api';
import { useI18n } from '../i18n';
import { AlbumCard } from '../components/AlbumCard';
import { ArtistCard } from '../components/ArtistCard';
import { Cover } from '../components/Cover';
import { EmptyState } from '../components/EmptyState';
import { formatDuration, formatLongDuration } from '../lib/display';
import { useOnline } from '../lib/useOnline';
import { usePlayer } from '../player/store';

function minutes(ms: number): string {
  return String(Math.round(ms / 60000));
}

function TopTrackRow({
  track,
  plays,
  durationMs,
  rank,
}: {
  track: Track;
  plays: number;
  durationMs: number;
  rank: number;
}) {
  const { t } = useI18n();
  return (
    <div className="stats-track">
      <span className="stats-track__rank">{rank}</span>
      <Link to={`/album/${track.albumId}`} className="stats-track__cover">
        <Cover
          albumId={track.albumId}
          version={track.coverVersion}
          color={track.color}
          title={track.albumTitle}
          size={160}
        />
      </Link>
      <div className="stats-track__meta">
        <Link to={`/album/${track.albumId}`} className="stats-track__title">
          {track.title}
        </Link>
        {track.artistId ? (
          <Link to={`/artist/${track.artistId}`} className="stats-track__artist">
            {track.artistName}
          </Link>
        ) : (
          <span className="stats-track__artist">{track.artistName}</span>
        )}
      </div>
      <span className="stats-track__plays">
        {t('{count} putaran', { count: plays })}
      </span>
      <span className="stats-track__duration">{formatDuration(durationMs)}</span>
      <button
        type="button"
        className="icon-button icon-button--small"
        onClick={() => usePlayer.getState().playTrack(track, track.albumTitle)}
        aria-label={t('Putar')}
      >
        <Play size={15} fill="currentColor" />
      </button>
    </div>
  );
}

export function StatsPage() {
  const { t, locale } = useI18n();
  const online = useOnline();
  const [year, setYear] = useState<number | null>(null);

  const query = useQuery({
    queryKey: ['stats', year],
    queryFn: () =>
      api.get<ListeningStats>(`/api/stats${year ? `?year=${year}` : ''}`),
    enabled: online,
  });

  if (!online) {
    return (
      <EmptyState
        icon={<BarChart3 size={30} />}
        title={t('Statistik butuh koneksi')}
        message={t('Buka Nada online untuk melihat statistik mendengarkan.')}
      />
    );
  }

  if (query.isLoading) {
    return (
      <div className="page page--stats">
        <div className="stats-hero">
          <span className="eyebrow">{t('Nada Wrapped')}</span>
          <h1>{t('Memuat…')}</h1>
        </div>
      </div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <EmptyState
        icon={<BarChart3 size={30} />}
        title={t('Gagal memuat statistik')}
        message={query.error instanceof Error ? query.error.message : t('Coba lagi.')}
      />
    );
  }

  const stats = query.data;
  const maxMonthly = Math.max(...stats.monthly.map((month) => month.durationMs), 1);
  const monthName = (month: number) =>
    new Date(2024, month - 1, 1).toLocaleString(locale === 'id' ? 'id-ID' : 'en', {
      month: 'short',
    });

  if (stats.totals.plays === 0) {
    return (
      <div className="page page--stats">
        <header className="stats-hero">
          <span className="eyebrow">{t('Nada Wrapped')}</span>
          <h1>{stats.year}</h1>
          <p className="muted">{t('Belum ada riwayat mendengarkan untuk tahun ini.')}</p>
        </header>
        <EmptyState
          icon={<Music2 size={30} />}
          title={t('Belum ada statistik')}
          message={t('Putar beberapa lagu dan kembali lagi nanti.')}
        />
      </div>
    );
  }

  return (
    <div className="page page--stats">
      <header className="stats-hero">
        <div className="stats-hero__top">
          <div>
            <span className="eyebrow">{t('Nada Wrapped')}</span>
            <h1>{stats.year}</h1>
            <p className="muted">
              {t('{minutes} menit · {plays} putaran · {tracks} lagu unik', {
                minutes: minutes(stats.totals.durationMs),
                plays: stats.totals.plays,
                tracks: stats.totals.uniqueTracks,
              })}
            </p>
          </div>
          <div className="stats-hero__actions">
            <Link
              to={`/wrapped?year=${stats.year}`}
              className="button button--primary"
            >
              <Sparkles size={16} /> {t('Buka Wrapped')}
            </Link>
            {stats.availableYears.length > 0 && (
              <select
                className="stats-year"
                value={stats.year}
                onChange={(event) => setYear(Number(event.target.value))}
              >
                {stats.availableYears.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        <div className="stats-cards">
          <div className="stat-card">
            <span className="stat-card__icon">
              <Clock3 size={18} />
            </span>
            <div>
              <strong>{minutes(stats.totals.durationMs)}</strong>
              <span>{t('menit')}</span>
            </div>
          </div>
          <div className="stat-card">
            <span className="stat-card__icon">
              <Play size={18} />
            </span>
            <div>
              <strong>{stats.totals.plays}</strong>
              <span>{t('putaran')}</span>
            </div>
          </div>
          <div className="stat-card">
            <span className="stat-card__icon">
              <Music2 size={18} />
            </span>
            <div>
              <strong>{stats.totals.uniqueTracks}</strong>
              <span>{t('lagu unik')}</span>
            </div>
          </div>
          <div className="stat-card">
            <span className="stat-card__icon">
              <UserRound size={18} />
            </span>
            <div>
              <strong>{stats.topGenre ?? '—'}</strong>
              <span>{t('genre teratas')}</span>
            </div>
          </div>
        </div>
      </header>

      <section className="section">
        <div className="section__header">
          <h2>{t('Aktivitas bulanan')}</h2>
          <span className="muted">{formatLongDuration(stats.totals.durationMs)}</span>
        </div>
        <div className="stats-chart">
          {stats.monthly.map((month) => (
            <div key={month.month} className="stats-chart__column">
              <div className="stats-chart__bar-wrap">
                <span
                  className="stats-chart__bar"
                  style={{ height: `${Math.max(3, (month.durationMs / maxMonthly) * 100)}%` }}
                  title={`${monthName(month.month)} · ${formatLongDuration(month.durationMs)}`}
                />
              </div>
              <span className="stats-chart__label">{monthName(month.month)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section__header">
          <h2>{t('Lagu teratas')}</h2>
        </div>
        <div className="stats-tracks">
          {stats.topTracks.map((item, index) => (
            <TopTrackRow
              key={item.track.id}
              track={item.track}
              plays={item.plays}
              durationMs={item.durationMs}
              rank={index + 1}
            />
          ))}
        </div>
      </section>

      {stats.topAlbums.length > 0 && (
        <section className="section">
          <div className="section__header">
            <h2>{t('Album teratas')}</h2>
            <Disc3 size={16} className="muted" />
          </div>
          <div className="card-grid">
            {stats.topAlbums.map((item) => (
              <div key={item.album.id} className="stats-rank-card">
                <AlbumCard album={item.album} />
                <span className="stats-rank-card__meta">
                  {t('{count} putaran', { count: item.plays })}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {stats.topArtists.length > 0 && (
        <section className="section">
          <div className="section__header">
            <h2>{t('Artist teratas')}</h2>
            <UserRound size={16} className="muted" />
          </div>
          <div className="card-grid">
            {stats.topArtists.map((item) => (
              <div key={item.artist.id} className="stats-rank-card">
                <ArtistCard artist={item.artist} />
                <span className="stats-rank-card__meta">
                  {t('{count} putaran', { count: item.plays })}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
