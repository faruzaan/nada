export type Role = 'admin' | 'user';
export type Visibility = 'private' | 'public';

export interface User {
  id: number;
  username: string;
  role: Role;
  mustChangePassword: boolean;
  likedVisibility: Visibility;
}

export interface AlbumSummary {
  id: number;
  title: string;
  artistId: number | null;
  artistName: string;
  year: number | null;
  genre: string | null;
  color: string | null;
  coverVersion: number;
  trackCount: number;
  durationMs: number;
  addedAt: string;
  isFavorite: boolean;
}

export interface Track {
  id: number;
  title: string;
  artistId: number | null;
  artistName: string;
  albumId: number;
  albumTitle: string;
  albumArtist: string;
  trackNo: number | null;
  discNo: number | null;
  durationMs: number;
  fileSize: number;
  coverVersion: number;
  color: string | null;
  isFavorite: boolean;
  hasLyrics: boolean;
  rating?: number;
  playCount?: number;
  lastPlayedAt?: string | null;
}

export interface PlaylistTrack extends Track {
  itemId: number;
  position: number;
}

export interface PlaylistSummary {
  id: number;
  name: string;
  description: string;
  ownerId: number | null;
  ownerName: string | null;
  isShared: boolean;
  visibility: Visibility;
  role?: 'owner' | 'editor' | 'viewer' | null;
  memberCount?: number;
  folderId?: number | null;
  isAuto: boolean;
  autoAdd: boolean;
  trackCount: number;
  durationMs: number;
  updatedAt: string;
  coverAlbumId: number | null;
  coverVersion: number;
  color: string | null;
}

export interface PlaylistDetail extends PlaylistSummary {
  tracks: PlaylistTrack[];
}

export interface PlaylistMember {
  userId: number;
  username: string;
  role: 'owner' | 'editor' | 'viewer';
  createdAt: string | null;
}

export interface PlaylistFolder {
  id: number;
  name: string;
  playlistCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PlaylistImportMatch {
  trackId: number;
  title: string;
  artistName: string;
  albumTitle: string;
  albumId: number;
  coverVersion: number;
  color: string | null;
  durationMs: number;
  score: number;
}

export interface PlaylistImportRow {
  line: number;
  title: string;
  artists: string;
  album: string;
  durationMs: number | null;
  isrc: string | null;
  match: PlaylistImportMatch | null;
  ambiguous: boolean;
  candidates: PlaylistImportMatch[];
}

export interface PlaylistImportPreview {
  rows: PlaylistImportRow[];
  total: number;
  matched: number;
  unmatched: number;
  ambiguous: number;
}

export interface ArtistSummary {
  id: number;
  name: string;
  albumCount: number;
  trackCount: number;
  color: string | null;
  coverVersion: number;
  coverAlbumId: number | null;
  isFavorite: boolean;
}

export interface ArtistDetail extends ArtistSummary {
  topTracks: Track[];
  albums: AlbumSummary[];
  appearsOn: AlbumSummary[];
}

export interface AlbumDetail {
  album: AlbumSummary;
  tracks: Track[];
  moreByArtist: AlbumSummary[];
}

export interface HomeData {
  recentlyPlayed: Track[];
  recentlyAdded: AlbumSummary[];
  mostPlayed: Track[];
  playlists: PlaylistSummary[];
  discover: AlbumSummary[];
  likedCount: number;
}

export interface RadioResponse {
  seed: Track;
  genre: string | null;
  source: 'sonic' | 'metadata';
  items: Track[];
}

export interface SearchResults {
  tracks: Track[];
  albums: AlbumSummary[];
  artists: ArtistSummary[];
  playlists: PlaylistSummary[];
}

export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface LyricsResponse {
  synced: boolean;
  lines: LyricLine[];
  plain?: string;
  offsetMs: number;
}

export interface Paginated<T> {
  items: T[];
  total: number;
}

export interface ScanStatus {
  running: boolean;
  phase: string;
  filesSeen: number;
  filesTotal: number;
  tracksAdded: number;
  tracksUpdated: number;
  tracksRemoved: number;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
}

export interface EnrichmentStatus {
  running: boolean;
  processed: number;
  total: number;
  updated: number;
  failed: number;
  startedAt: string | null;
  finishedAt: string | null;
  error: string | null;
}

export interface AdminStats {
  tracks: number;
  albums: number;
  artists: number;
  playlists: number;
  users: number;
  coversBytes: number;
  dbBytes: number;
  scan: ScanStatus;
  enrichment: EnrichmentStatus;
}

export interface ListeningStatTotals {
  plays: number;
  durationMs: number;
  uniqueTracks: number;
  uniqueArtists: number;
  uniqueAlbums: number;
}

export interface ListeningStats {
  year: number;
  availableYears: number[];
  totals: ListeningStatTotals;
  topTracks: Array<{ track: Track; plays: number; durationMs: number }>;
  topAlbums: Array<{ album: AlbumSummary; plays: number; durationMs: number }>;
  topArtists: Array<{ artist: ArtistSummary; plays: number; durationMs: number }>;
  monthly: Array<{ month: number; plays: number; durationMs: number }>;
  topGenre: string | null;
}

export interface DailyMix {
  id: string;
  title: string;
  subtitle: string;
  color: string | null;
  coverAlbumId: number | null;
  coverVersion: number;
  tracks: Track[];
}

export interface JamPlayerState {
  track?: Track | null;
  isPlaying?: boolean;
  currentTime?: number;
  duration?: number;
  volume?: number;
  muted?: boolean;
  shuffle?: boolean;
  repeat?: 'off' | 'all' | 'one';
  contextLabel?: string | null;
  queue?: Track[];
  index?: number;
}

export interface JamMember {
  userId: number;
  username: string;
  deviceId: string;
  deviceName: string;
  role: 'host' | 'guest';
  lastSeenAt: string;
}

export interface JamSession {
  code: string;
  name: string;
  hostUserId: number;
  hostDeviceId: string;
  hostName: string;
  state: JamPlayerState | null;
  members: JamMember[];
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  user: User;
}

export interface ApiErrorBody {
  error: string;
  message?: string;
  issues?: unknown;
}

export interface HealthResponse {
  ok: boolean;
  version: string;
  tracks: number;
  albums: number;
  artists: number;
  scan: ScanStatus;
}

export interface DuplicateTrack {
  id: number;
  title: string;
  artistName: string;
  albumTitle: string;
  year: number | null;
  filePath: string;
  fileSize: number;
  bitrate: number | null;
  durationMs: number;
  addedAt: string;
}

export interface DuplicateGroup {
  title: string;
  artist: string;
  count: number;
  wastedBytes: number;
  recommendedId: number;
  tracks: DuplicateTrack[];
}

export interface UploadFileItem {
  id: number;
  originalName: string;
  filePath: string;
  fileSize: number;
  createdAt: string;
  trackId: number | null;
  title: string;
  artistName: string | null;
  albumTitle: string | null;
}
