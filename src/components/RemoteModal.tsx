import { t } from '../i18n';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  Car,
  ListMusic,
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
import { usePlayer } from '../player/store';
import { sendRemoteCommand, type RemoteCommandType } from '../remote/commands';
import { applyRemoteSession, currentRemoteSession, sessionFromTargetState } from '../remote/session';
import { useRemote, type RemoteDevice } from '../remote/store';
import { useUI } from '../ui/ui';
import { toast } from '../ui/toast';
import { Cover } from './Cover';
import { EmptyState } from './EmptyState';
import { Modal } from './Modal';
import { RemoteQueueList } from './RemoteQueueList';

function DeviceIcon({ kind }: { kind: string }) {
  if (kind === 'mobile') return <Smartphone size={20} />;
  if (kind === 'car') return <Car size={20} />;
  if (kind === 'browser') return <MonitorSpeaker size={20} />;
  return <Radio size={20} />;
}

function deviceKindLabel(kind: string): string {
  if (kind === 'mobile') return t('Mobile');
  if (kind === 'car') return t('Car Mode');
  if (kind === 'browser') return t('Browser');
  return t('Radio');
}

export function RemoteModal() {
  const open = useUI((state) => state.remoteOpen);
  const close = useUI((state) => state.closeRemote);
  const { deviceId, deviceName, devices, targetId, targetState, setTarget } = useRemote();
  const [position, setPosition] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const seekTimer = useRef<number | null>(null);
  const target = devices.find((device) => device.id === targetId) ?? null;
  const track = targetState?.track ?? null;
  const otherDevices = devices.filter((device) => device.id !== deviceId);
  const activeOther = otherDevices.filter((device) => device.isActive);
  const duration = targetState?.duration || track?.durationMs || 0;
  const playing = Boolean(targetState?.isPlaying);
  const remoteQueue = targetState?.queue ?? [];
  const selfActive = devices.find((device) => device.id === deviceId)?.isActive ?? true;

  useEffect(() => {
    setPosition(targetState?.currentTime ?? 0);
  }, [targetState?.currentTime, targetId]);

  useEffect(() => {
    if (!open) {
      if (seekTimer.current) window.clearTimeout(seekTimer.current);
      seekTimer.current = null;
    }
  }, [open]);

  async function send(type: RemoteCommandType, payload?: unknown): Promise<boolean> {
    if (!targetId) return false;
    setBusy(type);
    try {
      await sendRemoteCommand(targetId, type, payload);
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        toast(t('Perangkat tujuan sedang offline'), 'error');
      } else {
        toast(error instanceof Error ? error.message : t('Gagal mengirim perintah'), 'error');
      }
      return false;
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

  async function connect(device: RemoteDevice) {
    if (!device.isActive) return;
    if (device.id === targetId) {
      setTarget(null);
      return;
    }

    let deviceState = device.state ?? null;
    if (!deviceState) {
      try {
        const response = await api.get<{ state: typeof deviceState }>(
          `/api/devices/${encodeURIComponent(device.id)}/state`,
        );
        deviceState = response.state;
      } catch {
        // fall through to the local session
      }
    }

    const previousTargetId = targetId;
    const previousState = targetState;
    const localState = usePlayer.getState();
    const controllingRemote = Boolean(previousTargetId && previousState?.queue?.length);
    const shouldTransfer =
      controllingRemote || localState.isPlaying || !deviceState?.queue?.length;

    if (!shouldTransfer) {
      setTarget(device.id, deviceState);
      toast(t('Memutar di {name}', { name: device.name }), 'info');
      return;
    }

    const previousSession = sessionFromTargetState(previousState);
    const session = previousSession ?? currentRemoteSession();

    setTarget(device.id, deviceState);
    if (!session) {
      toast(t('Memutar di {name}', { name: device.name }), 'info');
      return;
    }

    setBusy('transfer');
    try {
      await sendRemoteCommand(device.id, 'transfer', session);
      if (previousTargetId && previousTargetId !== device.id) {
        await sendRemoteCommand(previousTargetId, 'pause').catch(() => undefined);
      }
      toast(t('Playback dipindahkan ke {name}', { name: device.name }), 'success');
    } catch (error) {
      setTarget(previousTargetId, previousState);
      if (error instanceof ApiError && error.status === 409) {
        toast(t('Perangkat tujuan sedang offline'), 'error');
      } else {
        toast(error instanceof Error ? error.message : t('Gagal mengirim perintah'), 'error');
      }
    } finally {
      setBusy(null);
    }
  }

  async function playHere() {
    if (!targetState) {
      setTarget(null);
      return;
    }
    setBusy('playHere');
    try {
      if (targetId) await sendRemoteCommand(targetId, 'pause').catch(() => undefined);
      const session = sessionFromTargetState(targetState);
      if (session) {
        applyRemoteSession(session);
        toast(t('Playback dipindahkan ke perangkat ini'), 'success');
      }
      setTarget(null);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Modal open={open} onClose={close} title={t('Remote control')} className="modal--remote">
      <div className="remote">
        <p className="muted remote__hint">
          {t('Pilih perangkat untuk memindahkan playback. Kontrol berjalan dari perangkat ini.')}
        </p>

        <div className="remote__devices">
          <button
            type="button"
            className={`remote-device remote-device--self ${!targetId ? 'is-active' : ''}`}
            onClick={() => {
              if (targetId) void playHere();
            }}
            disabled={!targetId || busy === 'playHere'}
          >
            <span className="remote-device__icon">
              <MonitorSpeaker size={20} />
            </span>
            <span className="remote-device__meta">
              <strong>{deviceName}</strong>
              <small>{t('Perangkat ini')} · {selfActive ? t('Aktif') : t('Offline')}</small>
            </span>
            <span className="remote-device__status">
              {targetId ? t('Pindah ke sini') : t('Aktif')}
            </span>
          </button>

          {otherDevices.map((device) => (
            <button
              key={device.id}
              type="button"
              className={`remote-device ${device.id === targetId ? 'is-active' : ''}`}
              onClick={() => void connect(device)}
              disabled={!device.isActive || busy === 'transfer'}
            >
              <span className="remote-device__icon">
                <DeviceIcon kind={device.kind} />
              </span>
              <span className="remote-device__meta">
                <strong>{device.name}</strong>
                <small>{deviceKindLabel(device.kind)}</small>
              </span>
              <span className="remote-device__status">
                {device.id === targetId ? t('Terhubung') : device.isActive ? t('Online') : t('Offline')}
              </span>
            </button>
          ))}
        </div>

        {otherDevices.length === 0 && (
          <EmptyState
            icon={<MonitorSpeaker size={30} />}
            title={t('Belum ada perangkat lain')}
            message={t('Buka Nada di HP, tablet, atau browser lain dengan akun yang sama, lalu buka menu ini lagi.')}
          />
        )}

        {otherDevices.length > 0 && activeOther.length === 0 && (
          <p className="muted remote__hint">
            {t('Semua perangkat lain sedang offline. Buka Nada di perangkat itu untuk menyambungkan.')}
          </p>
        )}

        {target && (
          <section className="remote-player">
            <div className="remote-player__header">
              <div>
                <span className="eyebrow">{t('Mengontrol')}</span>
                <strong>{target.name}</strong>
              </div>
              <div className="remote-player__actions">
                {remoteQueue.length > 0 && (
                  <button
                    type="button"
                    className="button button--soft button--small"
                    onClick={() => void playHere()}
                    disabled={busy === 'playHere'}
                  >
                    {t('Putar di sini')}
                  </button>
                )}
                <button
                  type="button"
                  className="button button--ghost button--small"
                  onClick={() => setTarget(null)}
                >
                  {t('Putuskan')}
                </button>
              </div>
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

                <RemoteQueueList
                  queue={remoteQueue}
                  index={targetState?.index}
                  onJump={(index) => void send('jump', { index })}
                  onRemove={(index) => void send('remove', { index })}
                  onClear={() => void send('clearQueue')}
                  disabled={Boolean(busy)}
                />
              </>
            ) : (
              <div className="remote-player__waiting">
                <span className="splash-pulse" />
                <p className="muted">{t('Menunggu status dari {name}…', { name: target.name })}</p>
              </div>
            )}
          </section>
        )}
      </div>
    </Modal>
  );
}
