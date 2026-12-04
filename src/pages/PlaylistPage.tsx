import { t } from '../i18n';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  GripVertical,
  ListMusic,
  Pencil,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  PlaylistDetail,
  PlaylistFolder,
  PlaylistMember,
  PlaylistTrack,
  SearchResults,
  Track,
  Visibility,
} from '../../shared/types';
import { api } from '../api';
import { useAuth } from '../auth';
import { Cover } from '../components/Cover';
import { DownloadButton } from '../components/DownloadButton';
import { EmptyState } from '../components/EmptyState';
import { Menu } from '../components/Menu';
import { Modal } from '../components/Modal';
import { PlayButton } from '../components/PlayButton';
import { ShareButton } from '../components/ShareButton';
import { Skeleton } from '../components/Skeleton';
import { TrackRow } from '../components/TrackRow';
import { formatLongDuration } from '../lib/display';
import { useDebounce } from '../lib/useDebounce';
import { useOnline } from '../lib/useOnline';
import { offlinePlaylistDetail } from '../offline/db';
import { useOfflineCover } from '../offline/useOfflineCover';
import { usePlayPlaylist } from '../player/actions';
import { useCurrentTrack, usePlayer } from '../player/store';
import { toast } from '../ui/toast';

function shuffleTracks(tracks: Track[]): Track[] {
  const copy = [...tracks];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const random = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[random]] = [copy[random]!, copy[index]!];
  }
  return copy;
}

function SortableTrack({
  item,
  index,
  onPlay,
  onRemove,
  disabled,
}: {
  item: PlaylistTrack;
  index: number;
  onPlay: () => void;
  onRemove: () => void;
  disabled: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.itemId,
    disabled,
  });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
    zIndex: isDragging ? 2 : undefined,
  };

  return (
    <div ref={setNodeRef} style={style} className={isDragging ? 'is-dragging' : ''}>
      <TrackRow
        track={item}
        index={index}
        onPlay={onPlay}
        onRemove={onRemove}
        removeLabel={t('Hapus dari playlist')}
        dragHandle={
          !disabled ? (
            <button
              type="button"
              className="drag-handle"
              aria-label={t('Geser untuk mengubah urutan')}
              {...attributes}
              {...listeners}
            >
              <GripVertical size={17} />
            </button>
          ) : null
        }
      />
    </div>
  );
}

function AddTracksModal({
  open,
  onClose,
  playlistId,
  existingIds,
}: {
  open: boolean;
  onClose: () => void;
  playlistId: number;
  existingIds: Set<number>;
}) {
  const [query, setQuery] = useState('');
  const debounced = useDebounce(query, 280);
  const [busyId, setBusyId] = useState<number | null>(null);
  const queryClient = useQueryClient();
  const search = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api.get<SearchResults>(`/api/search?q=${encodeURIComponent(debounced)}`),
    enabled: open && debounced.trim().length >= 2,
  });

  async function add(track: Track) {
    setBusyId(track.id);
    try {
      await api.post(`/api/playlists/${playlistId}/items`, { trackIds: [track.id] });
      await queryClient.invalidateQueries({ queryKey: ['playlist', playlistId] });
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
      toast(`“${track.title}” ditambahkan`, 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal menambah track'), 'error');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={t('Tambah lagu')} className="modal--wide">
      <div className="search-field search-field--modal">
        <Search size={18} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('Cari lagu untuk ditambahkan…')}
          autoFocus
        />
        {query && (
          <button type="button" className="icon-button icon-button--small" onClick={() => setQuery('')}>
            <X size={16} />
          </button>
        )}
      </div>
      <div className="add-tracks">
        {search.isLoading && <p className="muted">{t('Mencari…')}</p>}
        {search.data?.tracks.length === 0 && debounced.length >= 2 && (
          <p className="muted">{t('Tidak ada lagu yang cocok.')}</p>
        )}
        {search.data?.tracks.map((track) => (
          <div key={track.id} className="add-tracks__row">
            <Cover
              albumId={track.albumId}
              version={track.coverVersion}
              color={track.color}
              title={track.albumTitle}
              size={160}
              className="add-tracks__cover"
            />
            <div className="add-tracks__meta">
              <strong>{track.title}</strong>
              <span>
                {track.artistName} · {track.albumTitle}
              </span>
            </div>
            <button
              type="button"
              className="button button--soft button--small"
              disabled={busyId === track.id || existingIds.has(track.id)}
              onClick={() => void add(track)}
            >
              {existingIds.has(track.id) ? t('Sudah ada') : busyId === track.id ? t('Menambah…') : t('Tambah')}
            </button>
          </div>
        ))}
        {debounced.trim().length < 2 && (
          <p className="muted">{t('Ketik minimal 2 karakter untuk mencari lagu.')}</p>
        )}
      </div>
    </Modal>
  );
}

export function PlaylistPage() {
  const { id } = useParams();
  const playlistId = Number(id);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const online = useOnline();
  const current = useCurrentTrack();
  const isPlaying = usePlayer((state) => state.isPlaying);
  const playQueue = usePlayer((state) => state.playQueue);
  const playPlaylist = usePlayPlaylist();
  const [editOpen, setEditOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [folderId, setFolderId] = useState<number | null>(null);
  const [autoAdd, setAutoAdd] = useState(true);
  const [busy, setBusy] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState<'editor' | 'viewer'>('editor');
  const [memberBusy, setMemberBusy] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const query = useQuery({
    queryKey: ['playlist', playlistId],
    queryFn: () => api.get<PlaylistDetail>(`/api/playlists/${playlistId}`),
    enabled: online && Number.isInteger(playlistId) && playlistId > 0,
  });
  const offline = useLiveQuery(
    () => (user ? offlinePlaylistDetail(user.id, playlistId) : Promise.resolve(null)),
    [user?.id, playlistId],
  );
  const detail = query.data ?? offline;
  const playlist = detail;
  const offlineCover = useOfflineCover(user?.id, playlist?.coverAlbumId);

  const canEdit = Boolean(
    playlist &&
      user &&
      online &&
      (user.role === 'admin' || playlist.role === 'owner' || playlist.role === 'editor'),
  );
  const canManageMembers = Boolean(
    playlist &&
      user &&
      online &&
      (user.role === 'admin' || playlist.role === 'owner' || playlist.ownerId === user.id),
  );
  const members = useQuery({
    queryKey: ['playlist-members', playlistId],
    queryFn: () =>
      api.get<{ items: PlaylistMember[] }>(`/api/playlists/${playlistId}/members`),
    enabled: online && Number.isInteger(playlistId) && canManageMembers,
  });
  const folders = useQuery({
    queryKey: ['playlist-folders'],
    queryFn: () => api.get<{ items: PlaylistFolder[] }>('/api/playlist-folders'),
    enabled: online && Boolean(user),
  });
  const existingIds = useMemo(
    () => new Set((playlist?.tracks ?? []).map((track) => track.id)),
    [playlist?.tracks],
  );
  const coverTracks = useMemo(() => {
    const seen = new Set<number>();
    return (playlist?.tracks ?? []).filter((track) => {
      if (seen.has(track.albumId)) return false;
      seen.add(track.albumId);
      return true;
    }).slice(0, 4);
  }, [playlist?.tracks]);

  if (!Number.isInteger(playlistId) || playlistId <= 0) {
    return <EmptyState title={t('Playlist tidak ditemukan')} />;
  }

  if (query.isLoading && !detail) {
    return (
      <div className="page page--playlist">
        <Skeleton className="album-hero-skeleton" />
      </div>
    );
  }

  if (!playlist || !detail) {
    return (
      <EmptyState
        icon={<ListMusic size={30} />}
        title={t('Playlist tidak ditemukan')}
        message={!online ? t('Playlist ini belum diunduh.') : undefined}
        action={
          <Link to="/library?tab=playlists" className="button button--primary">
            {t('Kembali ke library')}
          </Link>
        }
      />
    );
  }

  function play(shuffle = false) {
    if (detail!.tracks.length === 0) return;
    if (online) void playPlaylist(playlistId, shuffle);
    else
      playQueue(
        shuffle ? shuffleTracks(detail!.tracks) : detail!.tracks,
        0,
        playlist!.name,
      );
  }

  async function saveEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!playlist) return;
    setBusy(true);
    try {
      await api.patch(`/api/playlists/${playlistId}`, {
        name: name.trim(),
        description: description.trim(),
        visibility,
        folderId,
        autoAdd,
      });
      await queryClient.invalidateQueries({ queryKey: ['playlist', playlistId] });
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
      setEditOpen(false);
      toast(t('Playlist diperbarui'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal menyimpan playlist'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function addMember(event: React.FormEvent) {
    event.preventDefault();
    if (!memberName.trim()) return;
    setMemberBusy(true);
    try {
      await api.post(`/api/playlists/${playlistId}/members`, {
        username: memberName.trim(),
        role: memberRole,
      });
      setMemberName('');
      setMemberRole('editor');
      await queryClient.invalidateQueries({ queryKey: ['playlist-members', playlistId] });
      await queryClient.invalidateQueries({ queryKey: ['playlist', playlistId] });
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
      toast(t('Kolaborator ditambahkan'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal menambah kolaborator'), 'error');
    } finally {
      setMemberBusy(false);
    }
  }

  async function updateMemberRole(targetId: number, role: 'editor' | 'viewer') {
    try {
      await api.patch(`/api/playlists/${playlistId}/members/${targetId}`, { role });
      await queryClient.invalidateQueries({ queryKey: ['playlist-members', playlistId] });
      await queryClient.invalidateQueries({ queryKey: ['playlist', playlistId] });
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal mengubah role'), 'error');
    }
  }

  async function removeMember(target: PlaylistMember) {
    if (!window.confirm(t('Hapus {name} dari kolaborator?', { name: target.username }))) return;
    try {
      await api.delete(`/api/playlists/${playlistId}/members/${target.userId}`);
      await queryClient.invalidateQueries({ queryKey: ['playlist-members', playlistId] });
      await queryClient.invalidateQueries({ queryKey: ['playlist', playlistId] });
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
      toast(t('Kolaborator dihapus'), 'success');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal menghapus kolaborator'), 'error');
    }
  }

  async function removeItem(item: PlaylistTrack) {
    if (!canEdit) return;
    try {
      await api.delete(`/api/playlists/${playlistId}/items/${item.itemId}`);
      await queryClient.invalidateQueries({ queryKey: ['playlist', playlistId] });
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal menghapus track'), 'error');
    }
  }

  async function deletePlaylist() {
    if (!canEdit) return;
    if (!window.confirm(t('Hapus playlist “{name}”?', { name: playlist!.name }))) return;
    try {
      await api.delete(`/api/playlists/${playlistId}`);
      await queryClient.invalidateQueries({ queryKey: ['playlists'] });
      toast(t('Playlist dihapus'), 'success');
      navigate('/library?tab=playlists');
    } catch (error) {
      toast(error instanceof Error ? error.message : t('Gagal menghapus playlist'), 'error');
    }
  }

  async function onDragEnd(event: DragEndEvent) {
    if (!canEdit || !query.data) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = query.data.tracks.findIndex((track) => track.itemId === active.id);
    const newIndex = query.data.tracks.findIndex((track) => track.itemId === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const reordered = arrayMove(query.data.tracks, oldIndex, newIndex);
    queryClient.setQueryData<PlaylistDetail>(['playlist', playlistId], {
      ...query.data,
      tracks: reordered.map((track, index) => ({ ...track, position: index })),
    });
    try {
      await api.put(`/api/playlists/${playlistId}/order`, {
        itemIds: reordered.map((track) => track.itemId),
      });
    } catch (error) {
      await queryClient.invalidateQueries({ queryKey: ['playlist', playlistId] });
      toast(error instanceof Error ? error.message : t('Gagal mengubah urutan'), 'error');
    }
  }

  const playing = current?.albumId === playlist.coverAlbumId && isPlaying;
  const displayCoverCount = !online && playlist.coverAlbumId ? 1 : Math.max(1, coverTracks.length);

  return (
    <div className="page page--playlist">
      <header
        className="playlist-hero"
        style={{
          background: playlist.color
            ? `linear-gradient(180deg, ${playlist.color}66, transparent 85%)`
            : undefined,
        }}
      >
        <div className={`playlist-hero__cover playlist-hero__cover--${displayCoverCount}`}>
          {!online && playlist.coverAlbumId ? (
            <Cover
              albumId={playlist.coverAlbumId}
              version={playlist.coverVersion}
              color={playlist.color}
              title={playlist.name}
              size={320}
              priority
              srcOverride={offlineCover}
            />
          ) : coverTracks.length > 0 ? (
            coverTracks.map((track) => (
              <Cover
                key={track.albumId}
                albumId={track.albumId}
                version={track.coverVersion}
                color={track.color}
                title={track.albumTitle}
                size={320}
                priority
              />
            ))
          ) : (
            <div className="playlist-hero__placeholder">
              <ListMusic size={52} />
            </div>
          )}
        </div>
        <div className="playlist-hero__info">
          <span className="eyebrow">
            {playlist.isAuto
              ? t('Playlist otomatis')
              : playlist.visibility === 'public'
                ? t('Playlist publik')
                : t('Playlist privat')}
          </span>
          <h1>{playlist.name}</h1>
          {playlist.description && <p className="playlist-hero__description">{playlist.description}</p>}
          <div className="playlist-hero__meta">
            {playlist.ownerName && (
              <Link to={`/u/${encodeURIComponent(playlist.ownerName)}`} className="link-subtle">
                {playlist.ownerName}
              </Link>
            )}
            <span>{t('{count} lagu', { count: playlist.trackCount })}</span>
            <span>{formatLongDuration(playlist.durationMs)}</span>
            {playlist.role === 'editor' && <span>{t('Editor')}</span>}
            {playlist.role === 'viewer' && <span>{t('Viewer')}</span>}
            {playlist.memberCount ? (
              <span>{t('{count} kolaborator', { count: playlist.memberCount })}</span>
            ) : null}
            {playlist.autoAdd && <span>{t('Auto add')}</span>}
            {!online && <span className="offline-pill">{t('Offline')}</span>}
          </div>
          <div className="playlist-hero__actions">
            <PlayButton
              playing={playing}
              size="lg"
              onClick={() => {
                if (playing) usePlayer.getState().toggle();
                else play();
              }}
            />
            <button type="button" className="button button--soft" onClick={() => play(true)}>
              <Shuffle size={17} /> {t('Acak')}
            </button>
            <DownloadButton type="playlist" id={playlistId} />
            {playlist.visibility === 'public' && (
              <ShareButton path={`/playlist/${playlist.id}`} />
            )}
            {canManageMembers && (
              <button
                type="button"
                className="button button--soft"
                onClick={() => setMembersOpen(true)}
              >
                <Users size={16} /> {t('Kolaborator')}
              </button>
            )}
            {canEdit && (
              <>
                <button
                  type="button"
                  className="button button--soft"
                  onClick={() => {
                    setName(playlist.name);
                    setDescription(playlist.description);
                    setVisibility(playlist.visibility);
                    setFolderId(playlist.folderId ?? null);
                    setAutoAdd(playlist.autoAdd);
                    setEditOpen(true);
                  }}
                >
                  <Pencil size={16} /> Edit
                </button>
                <button type="button" className="button button--soft" onClick={() => setAddOpen(true)}>
                  <Plus size={16} /> {t('Tambah lagu')}
                </button>
              </>
            )}
            {canEdit && (
              <Menu
                items={[
                  {
                    label: t('Hapus playlist'),
                    icon: <Trash2 size={16} />,
                    danger: true,
                    onSelect: () => void deletePlaylist(),
                  },
                ]}
              />
            )}
          </div>
        </div>
      </header>

      {detail.tracks.length === 0 ? (
        <EmptyState
          icon={<ListMusic size={30} />}
          title={t('Playlist masih kosong')}
          message={
            canEdit ? t('Tambahkan lagu untuk memulai.') : t('Belum ada lagu di playlist ini.')
          }
          action={
            canEdit ? (
              <button type="button" className="button button--primary" onClick={() => setAddOpen(true)}>
                <Plus size={16} /> {t('Tambah lagu')}
              </button>
            ) : undefined
          }
        />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext
            items={detail.tracks.map((track) => track.itemId)}
            strategy={verticalListSortingStrategy}
          >
            <div className="track-list">
              {detail.tracks.map((track, index) => (
                <SortableTrack
                  key={track.itemId}
                  item={track}
                  index={index}
                  disabled={!canEdit}
                  onPlay={() => {
                    if (current?.id === track.id) usePlayer.getState().toggle();
                    else playQueue(detail.tracks, index, playlist.name);
                  }}
                  onRemove={() => void removeItem(track)}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title={t('Edit playlist')}>
        <form className="stack" onSubmit={saveEdit}>
          <label>
            {t('Nama')}
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={120}
              required
            />
          </label>
          <label>
            {t('Deskripsi')}
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              maxLength={1000}
            />
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={autoAdd}
              onChange={(event) => setAutoAdd(event.target.checked)}
            />
            <span>{t('Auto add lagu baru berdasarkan judul playlist')}</span>
          </label>
          <p className="muted">
            {t('Judul playlist dicocokkan dengan nama artist, album, genre, atau judul lagu.')}
          </p>
          <label>
            {t('Visibilitas')}
            <select
              value={visibility}
              onChange={(event) => setVisibility(event.target.value as Visibility)}
            >
              <option value="private">{t('Private — hanya saya')}</option>
              <option value="public">{t('Public — semua user')}</option>
            </select>
          </label>
          <label>
            {t('Folder')}
            <select
              value={folderId ?? ''}
              onChange={(event) =>
                setFolderId(event.target.value ? Number(event.target.value) : null)
              }
            >
              <option value="">{t('Tanpa folder')}</option>
              {(folders.data?.items ?? []).map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
          </label>
          <div className="row-actions">
            <button type="button" className="button button--ghost" onClick={() => setEditOpen(false)}>
              {t('Batal')}
            </button>
            <button type="submit" className="button button--primary" disabled={busy || !name.trim()}>
              {busy ? t('Menyimpan…') : t('Simpan')}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={membersOpen}
        onClose={() => setMembersOpen(false)}
        title={t('Kolaborator')}
      >
        <div className="stack collab">
          <p className="muted">
            {t('Undang user lain untuk melihat atau mengedit playlist ini.')}
          </p>
          <form className="collab__add" onSubmit={addMember}>
            <input
              value={memberName}
              onChange={(event) => setMemberName(event.target.value)}
              placeholder={t('Username')}
              autoComplete="off"
            />
            <select
              value={memberRole}
              onChange={(event) => setMemberRole(event.target.value as 'editor' | 'viewer')}
            >
              <option value="editor">{t('Editor')}</option>
              <option value="viewer">{t('Viewer')}</option>
            </select>
            <button
              type="submit"
              className="button button--primary"
              disabled={memberBusy || !memberName.trim()}
            >
              <UserPlus size={15} /> {t('Tambah')}
            </button>
          </form>
          {members.isLoading ? (
            <p className="muted">{t('Memuat…')}</p>
          ) : (
            <div className="collab__list">
              {(members.data?.items ?? []).map((member) => (
                <div key={member.userId} className="collab__row">
                  <span className="avatar">{member.username.slice(0, 1).toUpperCase()}</span>
                  <span className="collab__identity">
                    <strong>{member.username}</strong>
                    <small>
                      {member.role === 'owner'
                        ? t('Owner')
                        : member.role === 'editor'
                          ? t('Editor')
                          : t('Viewer')}
                    </small>
                  </span>
                  {member.role !== 'owner' && (
                    <span className="collab__actions">
                      <select
                        value={member.role}
                        onChange={(event) =>
                          void updateMemberRole(
                            member.userId,
                            event.target.value as 'editor' | 'viewer',
                          )
                        }
                      >
                        <option value="editor">{t('Editor')}</option>
                        <option value="viewer">{t('Viewer')}</option>
                      </select>
                      <button
                        type="button"
                        className="icon-button icon-button--small"
                        onClick={() => void removeMember(member)}
                        aria-label={t('Hapus {name}', { name: member.username })}
                      >
                        <Trash2 size={15} />
                      </button>
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <AddTracksModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        playlistId={playlistId}
        existingIds={existingIds}
      />
    </div>
  );
}
