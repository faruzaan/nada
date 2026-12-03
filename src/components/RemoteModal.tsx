import { t } from '../i18n';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Car,
  MonitorSpeaker,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Smartphone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ApiError, api } from '../api';
import { formatDuration } from '../lib/display';
import { useRemote } from '../remote/store';
import { useUI } from '../ui/ui';
import { toast } from '../ui/toast';
import { Cover } from './Cover';
import { EmptyState } from './EmptyState';
import { Modal } from './Modal';

function DeviceIcon({ kind }: { kind: string }) {
  if (kind === 'mobile') return <Smartphone size={20} />;
  if (kind === 'car') return <Car size={20} />;
  if (kind === 'browser') return <MonitorSpeaker size={20} />;
  return <Radio size={20} />;
}

export function RemoteModal() {
  const open = useUI((state) => state.remoteOpen);
  const close = useUI((state) => state.closeRemote);
  const { deviceId, devices, targetId, targetState, setTarget } = useRemote();
  const [position, setPosition] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const seekTimer = useRef<number | null>(null);
  const target = devices.find((device) => device.id === targetId) ?? null;
  const track = targetState?.track ?? null;
  const otherDevices = devices.filter((device) => device.id !== deviceId);
  const activeOther = otherDevices.filter((device) => device.isActive);
  const duration = targetState?.duration || track?.durationMs || 0;
  const playing = Boolean(targetState?.isPlaying);

  useEffect(() => {
    setPosition(targetState?.currentTime ?? 0);
  }, [targetState?.currentTime, targetId]);

  useEffect(() => {
    if (!open) {
      if (seekTimer.current) window.clearTimeout(seekTimer.current);
      seekTimer.current = null;
    }
  }, [open]);

  async function send(
    type: 'play' | 'pause' | 'toggle' | 'next' | 'prev' | 'seek' | 'volume' | 'mute' | 'shuffle' | 'repeat',
    payload?: unknown,
  ) {
    if (!targetId) return;
    setBusy(type);
    try {
      await api.post(`/api/devices/${encodeURIComponent(targetId)}/command`, {
        type,
        payload,
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        toast(t('Perangkat tujuan sedang offline'), 'error');
      } else {
        toast(error instanceof Error ? error.message : t('Gagal mengirim perintah'), 'error');
      }
    } finally {
      setBusy(null);
    }
  }

  function seek(value: number) {
    setPosition(value);
    if (seekTimer.current) window.clearTimeout(seekTimer.current);
    seekTimer.current = window.setTimeout(() => {
      void send('seek', { positionMs: value });
    }, 150);
  }

  function setTargetVolume(value: number) {
    void send('volume', { volume: value });
  }


  return (
    <Modal open={open} onClose={close} title={t('Remote control')} className="modal--remote">
      <div className="remote">
        <p className="muted remote__hint">
          Kontrol pemutaran di perangkat lain yang login dengan akun yang sama.
        </p>

        {activeOther.length === 0 ? (
          <EmptyState
            icon={<MonitorSpeaker size={30} />}
            title={t('Belum ada perangkat lain')}
            message={t('Buka Nada di HP, tablet, atau browser lain dengan akun yang sama, lalu buka menu ini lagi.')}
          />
        ) : (
          <div className="remote__devices">
            {activeOther.map((device) => (
              <button
                key={device.id}
                type="button"
                className={`remote-device ${device.id === targetId ? 'is-active' : ''}`}
                onClick={() => setTarget(device.id === targetId ? null : device.id)}
              >
                <span className="remote-device__icon">
                  <DeviceIcon kind={device.kind} />
                </span>
                <span className="remote-device__meta">
                  <strong>{device.name}</strong>
                  <small>{device.kind === 'mobile' ? t('Mobile') : device.kind === 'car' ? t('Car Mode') : t('Browser')}</small>
                </span>
                <span className="remote-device__status">
                  <span className="remote-device__dot" />
                  Aktif
                </span>
              </button>
            ))}
          </div>
        )}

        {target && (
          <section className="remote-player">
            <div className="remote-player__header">
              <div>
                <span className="eyebrow">{t('Mengontrol')}</span>
                <strong>{target.name}</strong>
              </div>
              <button
                type="button"
                className="button button--ghost button--small"
                onClick={() => setTarget(null)}
              >
                Putuskan
              </button>
            </div>

            {track ? (
              <>
                <div className="remote-player__track">
                  <Cover
                    albumId={track.albumId}
                    version={track.coverVersion}
                    color={track.color}
                    title={track.albumTitle}
                    size={320}
                    className="remote-player__cover"
                  />
                  <div className="remote-player__meta">
                    <strong>{track.title}</strong>
                    <span>{track.artistName}</span>
                    <small>{track.albumTitle}</small>
                  </div>
                </div>

                <div className="remote-player__progress">
                  <input
                    type="range"
                    min={0}
                    max={duration || 1}
                    step={1}
                    value={Math.min(position, duration || 1)}
                    onChange={(event) => seek(Number(event.target.value))}
                    className="range range--progress"
                    style={{ '--range-progress': `${duration > 0 ? (position / duration) * 100 : 0}%` } as CSSProperties}
                    aria-label={t('Posisi lagu di perangkat tujuan')}
                  />
                  <div className="remote-player__times">
                    <span>{formatDuration(position)}</span>
                    <span>{formatDuration(duration)}</span>
                  </div>
                </div>

                <div className="remote-player__controls">
                  <button
                    type="button"
                    className={`icon-button ${targetState?.shuffle ? 'is-active' : ''}`}
                    onClick={() => void send('shuffle')}
                    aria-label={t('Acak')}
                    disabled={busy === 'shuffle'}
                  >
                    <Shuffle size={19} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => void send('prev')}
                    aria-label={t('Sebelumnya')}
                    disabled={busy === 'prev'}
                  >
                    <SkipBack size={22} fill="currentColor" />
                  </button>
                  <button
                    type="button"
                    className="remote-player__play"
                    onClick={() => void send('toggle')}
                    aria-label={playing ? t('Jeda') : t('Putar')}
                    disabled={busy === 'toggle'}
                  >
                    {playing ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" />}
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => void send('next')}
                    aria-label={t('Berikutnya')}
                    disabled={busy === 'next'}
                  >
                    <SkipForward size={22} fill="currentColor" />
                  </button>
                  <button
                    type="button"
                    className={`icon-button ${targetState?.repeat !== 'off' ? 'is-active' : ''}`}
                    onClick={() => void send('repeat')}
                    aria-label={t('Ulangi')}
                    disabled={busy === 'repeat'}
                  >
                    {targetState?.repeat === 'one' ? <Repeat1 size={19} /> : <Repeat size={19} />}
                  </button>
                </div>

                <div className="remote-player__volume">
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => void send('mute')}
                    aria-label={t('Bisukan')}
                    disabled={busy === 'mute'}
                  >
                    {targetState?.muted || targetState?.volume === 0 ? (
                      <VolumeX size={18} />
                    ) : (
                      <Volume2 size={18} />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={targetState?.muted ? 0 : targetState?.volume ?? 0.85}
                    onChange={(event) => setTargetVolume(Number(event.target.value))}
                    className="range range--volume"
                    style={{ '--range-progress': `${(targetState?.muted ? 0 : targetState?.volume ?? 0.85) * 100}%` } as CSSProperties}
                    aria-label={t('Volume perangkat tujuan')}
                  />
                </div>
              </>
            ) : (
              <div className="remote-player__waiting">
                <span className="splash-pulse" />
                <p className="muted">Menunggu status dari {target.name}…</p>
              </div>
            )}
          </section>
        )}
      </div>
    </Modal>
  );
}
