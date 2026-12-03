import type {
  AdminStats,
  AlbumDetail,
  AlbumSummary,
  ArtistDetail,
  ArtistSummary,
  AuthResponse,
  HomeData,
  LyricsResponse,
  Paginated,
  PlaylistDetail,
  PlaylistSummary,
  RadioResponse,
  SearchResults,
  Track,
  User,
} from '../shared/types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: 'include',
      ...init,
      headers,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'Tidak bisa terhubung ke server', 'network_error');
  }

  if (response.status === 401) {
    window.dispatchEvent(new Event('nada:unauthorized'));
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const body = payload as { message?: string; error?: string } | null;
    throw new ApiError(
      response.status,
      body?.message ?? `Permintaan gagal (${response.status})`,
      body?.error ?? 'error',
    );
  }

  return payload as T;
}

export const api = {
  get<T>(path: string, init?: RequestInit): Promise<T> {
    return request<T>(path, { ...init, method: 'GET' });
  },
  post<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, {
      method: 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  },
  put<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, {
      method: 'PUT',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  },
  patch<T>(path: string, body?: unknown): Promise<T> {
    return request<T>(path, {
      method: 'PATCH',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  },
  delete<T>(path: string): Promise<T> {
    return request<T>(path, { method: 'DELETE' });
  },
};

export function queryString(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const result = search.toString();
  return result ? `?${result}` : '';
}

export function coverUrl(albumId: number | null | undefined, version: number, size = 320): string | null {
  if (!albumId || !version) return null;
  return `/api/covers/${albumId}/${size}.webp?v=${version}`;
}

export function streamUrl(trackId: number): string {
  return `/api/stream/${trackId}`;
}

export function reportPlay(trackId: number, playedMs: number, completed: boolean): void {
  const payload = JSON.stringify({ trackId, playedMs, completed });
  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/plays', blob);
      return;
    }
  } catch {
    // fall through to fetch
  }
  void fetch('/api/plays', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: true,
  }).catch(() => undefined);
}

export type {
  AdminStats,
  AlbumDetail,
  AlbumSummary,
  ArtistDetail,
  ArtistSummary,
  AuthResponse,
  HomeData,
  LyricsResponse,
  Paginated,
  PlaylistDetail,
  PlaylistSummary,
  RadioResponse,
  SearchResults,
  Track,
  User,
};
