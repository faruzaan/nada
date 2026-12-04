import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Music2,
  Share2,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import type { ListeningStats } from '../../shared/types';
import { api } from '../api';
import { BrandMark } from '../components/BrandMark';
import { Cover } from '../components/Cover';
import { useI18n } from '../i18n';
import { formatLongDuration } from '../lib/display';
import { useOnline } from '../lib/useOnline';
import { toast } from '../ui/toast';

const SLIDES = 8;

function validColor(value: string | null | undefined): string {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value : '#8b5cf6';
}

export function WrappedPage() {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const online = useOnline();
  const [params, setParams] = useSearchParams();
  const yearParam = Number(params.get('year')) || null;
  const [index, setIndex] = useState(0);
  const touchX = useRef<number | null>(null);

  const query = useQuery({
    queryKey: ['stats', yearParam],
    queryFn: () => api.get<ListeningStats>(`/api/stats${yearParam ? `?year=${yearParam}` : ''}`),
    enabled: online,
  });
  const stats = query.data;

  const numberFormat = useMemo(
    () => new Intl.NumberFormat(locale === 'id' ? 'id-ID' : 'en-US'),
    [locale],
  );
  const nf = (value: number) => numberFormat.format(value);
  const monthName = (month: number, style: 'short' | 'long' = 'long') =>
    new Date(2024, month - 1, 1).toLocaleString(locale === 'id' ? 'id-ID' : 'en', {
      month: style,
    });

  const go = (nextIndex: number) => {
    setIndex(Math.max(0, Math.min(SLIDES - 1, nextIndex)));
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        setIndex((current) => Math.min(SLIDES - 1, current + 1));
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setIndex((current) => Math.max(0, current - 1));
      } else if (event.key === 'Escape') {
        navigate('/stats');
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [navigate]);

  useEffect(() => {
    setIndex(0);
  }, [stats?.year]);

  if (!online) {
    return (
      <div className="wrapped wrapped--center">
        <BrandMark large />
        <span className="wrapped-eyebrow">{t('Nada Wrapped')}</span>
        <h1>{t('Wrapped butuh koneksi')}</h1>
        <p className="wrapped-lede">{t('Buka Nada online untuk melihat Wrapped.')}</p>
        <Link to="/stats" className="wrapped-cta wrapped-cta--ghost">
          <ArrowLeft size={17} /> {t('Kembali ke statistik')}
        </Link>
      </div>
    );
  }

  if (query.isLoading) {
    return (
      <div className="wrapped wrapped--center">
        <BrandMark large />
        <span className="wrapped-eyebrow">{t('Nada Wrapped')}</span>
        <h1 className="wrapped-loading">{t('Menyiapkan Wrapped…')}</h1>
      </div>
    );
  }

  if (query.isError || !stats) {
    return (
      <div className="wrapped wrapped--center">
        <BrandMark large />
        <span className="wrapped-eyebrow">{t('Nada Wrapped')}</span>
        <h1>{t('Gagal memuat Wrapped')}</h1>
        <p className="wrapped-lede">
          {query.error instanceof Error ? query.error.message : t('Coba lagi.')}
        </p>
        <Link to="/stats" className="wrapped-cta wrapped-cta--ghost">
          <ArrowLeft size={17} /> {t('Kembali ke statistik')}
        </Link>
      </div>
    );
  }

  if (stats.totals.plays === 0) {
    return (
      <div className="wrapped wrapped--center">
        <BrandMark large />
        <span className="wrapped-eyebrow">
          {t('Nada Wrapped')} · {stats.year}
        </span>
        <h1>{t('Belum ada Wrapped')}</h1>
        <p className="wrapped-lede">{t('Belum ada riwayat mendengarkan untuk tahun ini.')}</p>
        <Link to="/stats" className="wrapped-cta wrapped-cta--ghost">
          <ArrowLeft size={17} /> {t('Kembali ke statistik')}
        </Link>
      </div>
    );
  }

  const totalMinutes = Math.round(stats.totals.durationMs / 60000);
  const averagePerDay = Math.round(
    totalMinutes /
      Math.max(
        1,
        Math.round(
          (new Date(stats.year + 1, 0, 1).getTime() - new Date(stats.year, 0, 1).getTime()) /
            86400000,
        ),
      ),
  );
  const topTrack = stats.topTracks[0];
  const topArtist = stats.topArtists[0];
  const topAlbum = stats.topAlbums[0];
  const topMonth = stats.monthly.reduce(
    (best, month) => (month.durationMs > best.durationMs ? month : best),
    stats.monthly[0]!,
  );
  const maxMonth = Math.max(...stats.monthly.map((month) => month.durationMs), 1);
  const accent = validColor(
    [
      topAlbum?.album.color,
      topArtist?.artist.color,
      topTrack?.track.color,
      '#8b5cf6',
      topAlbum?.album.color,
      '#22d3ee',
      '#8b5cf6',
      topAlbum?.album.color,
    ][index],
  );

  function selectYear(year: number) {
    setParams({ year: String(year) });
    setIndex(0);
  }

  async function shareWrapped() {
    const url = `${window.location.origin}/wrapped?year=${stats!.year}`;
    const title = `Nada Wrapped ${stats!.year}`;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast(t('Link Wrapped disalin'), 'success');
    } catch {
      toast(t('Gagal menyalin link'), 'error');
    }
  }

  function rankList(
    items: Array<{ id: number; primary: string; secondary: string }>,
  ): ReactNode {
    return (
      <div className="wrapped-rank">
        {items.map((item, itemIndex) => (
          <div className="wrapped-rank__row" key={item.id}>
            <span className="wrapped-rank__number">{String(itemIndex + 1).padStart(2, '0')}</span>
            <strong>{item.primary}</strong>
            <small>{item.secondary}</small>
          </div>
        ))}
      </div>
    );
  }

  function renderSlide(): ReactNode {
    switch (index) {
      case 0:
        return (
          <div className="wrapped-slide wrapped-slide--intro">
            <span className="wrapped-eyebrow">
              {t('Nada Wrapped')} · {stats!.year}
            </span>
            <h1 className="wrapped-title">{t('Tahun musikmu')}</h1>
            <p className="wrapped-lede">
              {t('{minutes} menit · {plays} putaran · {tracks} lagu unik', {
                minutes: nf(totalMinutes),
                plays: nf(stats!.totals.plays),
                tracks: nf(stats!.totals.uniqueTracks),
              })}
            </p>
            <div className="wrapped-collage">
              {stats!.topAlbums.slice(0, 3).map((item, itemIndex) => (
                <div
                  key={item.album.id}
                  className={`wrapped-collage__item wrapped-collage__item--${itemIndex + 1}`}
                >
                  <Cover
                    albumId={item.album.id}
                    version={item.album.coverVersion}
                    color={item.album.color}
                    title={item.album.title}
                    size={640}
                    priority
                  />
                </div>
              ))}
            </div>
            <button type="button" className="wrapped-cta" onClick={() => go(1)}>
              {t('Mulai')} <ArrowRight size={18} />
            </button>
          </div>
        );

      case 1:
        return (
          <div className="wrapped-slide">
            <span className="wrapped-eyebrow">{t('Waktu mendengarkan')}</span>
            <div className="wrapped-stat-hero">
              <span className="wrapped-stat-hero__number">{nf(totalMinutes)}</span>
              <span className="wrapped-stat-hero__unit">{t('menit')}</span>
            </div>
            <p className="wrapped-lede">
              {t('Setara {duration} — rata-rata {average} menit per hari.', {
                duration: formatLongDuration(stats!.totals.durationMs),
                average: nf(averagePerDay),
              })}
            </p>
            <div className="wrapped-stat-grid">
              <div>
                <strong>{nf(stats!.totals.plays)}</strong>
                <span>{t('putaran')}</span>
              </div>
              <div>
                <strong>{nf(stats!.totals.uniqueTracks)}</strong>
                <span>{t('lagu unik')}</span>
              </div>
              <div>
                <strong>{nf(stats!.totals.uniqueArtists)}</strong>
                <span>{t('artist unik')}</span>
              </div>
              <div>
                <strong>{nf(stats!.totals.uniqueAlbums)}</strong>
                <span>{t('album unik')}</span>
              </div>
            </div>
          </div>
        );

      case 2:
        return (
          <div className="wrapped-slide">
            <span className="wrapped-eyebrow">{t('Artist teratas')}</span>
            {topArtist ? (
              <div className="wrapped-feature">
                <Cover
                  albumId={topArtist.artist.coverAlbumId}
                  version={topArtist.artist.coverVersion}
                  color={topArtist.artist.color}
                  title={topArtist.artist.name}
                  size={640}
                  className="wrapped-feature__cover"
                  priority
                />
                <div className="wrapped-feature__body">
                  <h2>{topArtist.artist.name}</h2>
                  <p className="wrapped-lede">
                    {t('{count} putaran · {duration}', {
                      count: nf(topArtist.plays),
                      duration: formatLongDuration(topArtist.durationMs),
                    })}
                  </p>
                  {rankList(
                    stats!.topArtists.slice(0, 3).map((item) => ({
                      id: item.artist.id,
                      primary: item.artist.name,
                      secondary: t('{count} putaran', { count: nf(item.plays) }),
                    })),
                  )}
                </div>
              </div>
            ) : (
              <p className="wrapped-lede">{t('Belum cukup data untuk bagian ini.')}</p>
            )}
          </div>
        );

      case 3:
        return (
          <div className="wrapped-slide">
            <span className="wrapped-eyebrow">{t('Lagu teratas')}</span>
            {topTrack ? (
              <>
                <div className="wrapped-feature">
                  <Cover
                    albumId={topTrack.track.albumId}
                    version={topTrack.track.coverVersion}
                    color={topTrack.track.color}
                    title={topTrack.track.albumTitle}
                    size={640}
                    className="wrapped-feature__cover"
                    priority
                  />
                  <div className="wrapped-feature__body">
                    <h2>{topTrack.track.title}</h2>
                    <p className="wrapped-sub">
                      {topTrack.track.artistName} · {topTrack.track.albumTitle}
                    </p>
                    <p className="wrapped-lede">
                      {t('{count} putaran · {duration}', {
                        count: nf(topTrack.plays),
                        duration: formatLongDuration(topTrack.durationMs),
                      })}
                    </p>
                  </div>
                </div>
                {rankList(
                  stats!.topTracks.slice(0, 5).map((item) => ({
                    id: item.track.id,
                    primary: item.track.title,
                    secondary: t('{count} putaran', { count: nf(item.plays) }),
                  })),
                )}
              </>
            ) : (
              <p className="wrapped-lede">{t('Belum cukup data untuk bagian ini.')}</p>
            )}
          </div>
        );

      case 4:
        return (
          <div className="wrapped-slide">
            <span className="wrapped-eyebrow">{t('Album teratas')}</span>
            {topAlbum ? (
              <div className="wrapped-feature">
                <Cover
                  albumId={topAlbum.album.id}
                  version={topAlbum.album.coverVersion}
                  color={topAlbum.album.color}
                  title={topAlbum.album.title}
                  size={640}
                  className="wrapped-feature__cover"
                  priority
                />
                <div className="wrapped-feature__body">
                  <h2>{topAlbum.album.title}</h2>
                  <p className="wrapped-sub">{topAlbum.album.artistName}</p>
                  <p className="wrapped-lede">
                    {t('{count} putaran · {duration}', {
                      count: nf(topAlbum.plays),
                      duration: formatLongDuration(topAlbum.durationMs),
                    })}
                  </p>
                  {rankList(
                    stats!.topAlbums.slice(0, 3).map((item) => ({
                      id: item.album.id,
                      primary: item.album.title,
                      secondary: item.album.artistName,
                    })),
                  )}
                </div>
              </div>
            ) : (
              <p className="wrapped-lede">{t('Belum cukup data untuk bagian ini.')}</p>
            )}
          </div>
        );

      case 5:
        return (
          <div className="wrapped-slide">
            <span className="wrapped-eyebrow">{t('Genre teratas')}</span>
            <h2 className="wrapped-genre">{stats!.topGenre ?? t('Campuran')}</h2>
            <p className="wrapped-lede">
              {stats!.topGenre
                ? t('Kamu paling sering mendengarkan {genre}.', { genre: stats!.topGenre })
                : t('Kamu mendengarkan campuran genre yang beragam.')}
            </p>
            <div className="wrapped-month">
              <span className="wrapped-eyebrow">{t('Bulan paling ramai')}</span>
              <strong>{monthName(topMonth.month)}</strong>
              <small>
                {formatLongDuration(topMonth.durationMs)} ·{' '}
                {t('{count} putaran', { count: nf(topMonth.plays) })}
              </small>
            </div>
            <div className="wrapped-months">
              {stats!.monthly.map((month) => (
                <div className="wrapped-months__column" key={month.month}>
                  <div className="wrapped-months__bar-wrap">
                    <span
                      className="wrapped-months__bar"
                      style={{
                        height: `${Math.max(4, (month.durationMs / maxMonth) * 100)}%`,
                      }}
                      title={`${monthName(month.month)} · ${formatLongDuration(month.durationMs)}`}
                    />
                  </div>
                  <small>{monthName(month.month, 'short')}</small>
                </div>
              ))}
            </div>
          </div>
        );

      case 6:
        return (
          <div className="wrapped-slide">
            <span className="wrapped-eyebrow">{t('Lima besar')}</span>
            <h2 className="wrapped-section-title">{t('Yang paling sering kamu putar')}</h2>
            <div className="wrapped-top5">
              <section>
                <h3>
                  <UserRound size={16} /> {t('Artist teratas')}
                </h3>
                {rankList(
                  stats!.topArtists.slice(0, 5).map((item) => ({
                    id: item.artist.id,
                    primary: item.artist.name,
                    secondary: t('{count} putaran', { count: nf(item.plays) }),
                  })),
                )}
              </section>
              <section>
                <h3>
                  <Music2 size={16} /> {t('Lagu teratas')}
                </h3>
                {rankList(
                  stats!.topTracks.slice(0, 5).map((item) => ({
                    id: item.track.id,
                    primary: item.track.title,
                    secondary: t('{count} putaran', { count: nf(item.plays) }),
                  })),
                )}
              </section>
            </div>
            <p className="wrapped-sub wrapped-top5__footer">
              {t('Dari {tracks} lagu unik dan {artists} artist unik.', {
                tracks: nf(stats!.totals.uniqueTracks),
                artists: nf(stats!.totals.uniqueArtists),
              })}
            </p>
          </div>
        );

      default:
        return (
          <div className="wrapped-slide wrapped-slide--close">
            {topAlbum && (
              <Cover
                albumId={topAlbum.album.id}
                version={topAlbum.album.coverVersion}
                color={topAlbum.album.color}
                title={topAlbum.album.title}
                size={1200}
                className="wrapped-close__cover"
              />
            )}
            <div className="wrapped-close__content">
              <BrandMark large />
              <span className="wrapped-eyebrow">
                {t('Nada Wrapped')} · {stats!.year}
              </span>
              <h2 className="wrapped-close__title">
                {t('Sampai jumpa di {year}.', { year: stats!.year + 1 })}
              </h2>
              <p className="wrapped-lede">{t('Terima kasih sudah mendengarkan bersama Nada.')}</p>
              <div className="wrapped-close__actions">
                <button type="button" className="wrapped-cta" onClick={() => void shareWrapped()}>
                  <Share2 size={17} /> {t('Bagikan Wrapped')}
                </button>
                <button
                  type="button"
                  className="wrapped-cta wrapped-cta--ghost"
                  onClick={() => setIndex(0)}
                >
                  <Sparkles size={17} /> {t('Putar ulang')}
                </button>
                <Link to="/stats" className="wrapped-cta wrapped-cta--ghost">
                  <ArrowLeft size={17} /> {t('Kembali ke statistik')}
                </Link>
              </div>
            </div>
          </div>
        );
    }
  }

  return (
    <div
      className="wrapped"
      style={{ '--wrapped-accent': accent } as CSSProperties}
      onTouchStart={(event) => {
        touchX.current = event.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(event) => {
        const start = touchX.current;
        const end = event.changedTouches[0]?.clientX;
        if (start !== null && end !== undefined && Math.abs(end - start) > 50) {
          go(end < start ? index + 1 : index - 1);
        }
        touchX.current = null;
      }}
    >
      <header className="wrapped__top">
        <div className="wrapped__brand">
          <BrandMark />
          <div>
            <strong>{t('Nada Wrapped')}</strong>
            <span>
              {stats.year} · {t('{minutes} menit', { minutes: nf(totalMinutes) })}
            </span>
          </div>
        </div>
        <div className="wrapped__top-actions">
          {stats.availableYears.length > 1 && (
            <label className="wrapped__year">
              <CalendarDays size={15} />
              <select
                value={stats.year}
                onChange={(event) => selectYear(Number(event.target.value))}
                aria-label={t('Pilih tahun Wrapped')}
              >
                {stats.availableYears.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className="wrapped__close"
            onClick={() => navigate('/stats')}
            aria-label={t('Tutup Wrapped')}
          >
            <X size={19} />
          </button>
        </div>
      </header>

      <div className="wrapped__progress" aria-label={t('Progres Wrapped')}>
        {Array.from({ length: SLIDES }, (_, slideIndex) => (
          <button
            key={slideIndex}
            type="button"
            className={`wrapped__segment ${
              slideIndex < index ? 'is-done' : slideIndex === index ? 'is-active' : ''
            }`}
            onClick={() => go(slideIndex)}
            aria-label={t('Slide {current} dari {total}', {
              current: slideIndex + 1,
              total: SLIDES,
            })}
          />
        ))}
      </div>

      <main className="wrapped__stage" key={`${stats.year}-${index}`}>
        {renderSlide()}
      </main>

      <footer className="wrapped__nav">
        <button
          type="button"
          className="wrapped__nav-button"
          onClick={() => go(index - 1)}
          disabled={index === 0}
        >
          <ArrowLeft size={17} /> {t('Sebelumnya')}
        </button>
        <span className="wrapped__counter">
          {String(index + 1).padStart(2, '0')} / {String(SLIDES).padStart(2, '0')}
        </span>
        <button
          type="button"
          className="wrapped__nav-button"
          onClick={() => go(index + 1)}
          disabled={index === SLIDES - 1}
        >
          {t('Berikutnya')} <ArrowRight size={17} />
        </button>
      </footer>
    </div>
  );
}
