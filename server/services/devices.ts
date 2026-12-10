import type { Response } from 'express';
import type { Db } from '../db';
import { nowIso } from '../lib/time';

export type DeviceKind = 'browser' | 'mobile' | 'car' | 'unknown';

export interface DeviceState extends Record<string, unknown> {
  track?: unknown;
  isPlaying?: boolean;
  currentTime?: number;
  duration?: number;
  volume?: number;
  muted?: boolean;
  shuffle?: boolean;
  repeat?: string;
  contextLabel?: string | null;
  queue?: unknown[];
  index?: number;
}

export interface DeviceSummary {
  id: string;
  name: string;
  kind: DeviceKind;
  lastSeenAt: string;
  isActive: boolean;
  state?: DeviceState | null;
}

interface DeviceRow {
  id: string;
  name: string;
  kind: string;
  last_seen_at: string;
  state_json: string | null;
}

const ONLINE_WINDOW_MS = 60_000;

function toKind(value: string): DeviceKind {
  if (value === 'mobile' || value === 'car' || value === 'browser') return value;
  return 'unknown';
}

function parseState(value: string | null): DeviceState | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as DeviceState;
  } catch {
    return null;
  }
}

export class DeviceRegistry {
  private readonly db: Db;
  private readonly streams = new Map<number, Map<string, Set<Response>>>();

  constructor(db: Db) {
    this.db = db;
  }

  register(input: { userId: number; deviceId: string; name: string; kind: DeviceKind }): DeviceSummary {
    const seen = nowIso();
    this.db
      .prepare(
        `INSERT INTO devices (id, user_id, name, kind, last_seen_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           user_id = excluded.user_id,
           name = excluded.name,
           kind = excluded.kind,
           last_seen_at = excluded.last_seen_at`,
      )
      .run(input.deviceId, input.userId, input.name, input.kind, seen, seen);
    this.broadcastDevices(input.userId);
    return {
      id: input.deviceId,
      name: input.name,
      kind: input.kind,
      lastSeenAt: seen,
      isActive: true,
    };
  }

  heartbeat(userId: number, deviceId: string, state?: DeviceState): boolean {
    const result = state
      ? this.db
          .prepare(
            'UPDATE devices SET last_seen_at = ?, state_json = ? WHERE id = ? AND user_id = ?',
          )
          .run(nowIso(), JSON.stringify(state), deviceId, userId)
      : this.db
          .prepare('UPDATE devices SET last_seen_at = ? WHERE id = ? AND user_id = ?')
          .run(nowIso(), deviceId, userId);
    if (result.changes === 0) return false;
    this.broadcastDevices(userId);
    if (state) this.broadcast(userId, 'state', { deviceId, state });
    return true;
  }

  progress(
    userId: number,
    deviceId: string,
    progress: {
      trackId?: number;
      currentTime: number;
      duration?: number;
      isPlaying: boolean;
    },
  ): boolean {
    const row = this.db
      .prepare('SELECT state_json FROM devices WHERE id = ? AND user_id = ?')
      .get(deviceId, userId) as { state_json: string | null } | undefined;
    if (!row) return false;
    const state = parseState(row.state_json);
    if (!state) return false;

    // Ignore progress that belongs to a track the target has already left.
    if (progress.trackId !== undefined) {
      const track = state.track as { id?: number } | null | undefined;
      if (!track || track.id !== progress.trackId) return true;
    }

    state.currentTime = progress.currentTime;
    if (progress.duration !== undefined) state.duration = progress.duration;
    state.isPlaying = progress.isPlaying;
    this.db
      .prepare('UPDATE devices SET last_seen_at = ?, state_json = ? WHERE id = ? AND user_id = ?')
      .run(nowIso(), JSON.stringify(state), deviceId, userId);
    this.broadcast(userId, 'progress', {
      deviceId,
      currentTime: state.currentTime,
      duration: state.duration,
      isPlaying: state.isPlaying,
    });
    return true;
  }

  list(userId: number, includeState = false): DeviceSummary[] {
    const cutoff = new Date(Date.now() - ONLINE_WINDOW_MS).toISOString();
    this.db
      .prepare(
        "DELETE FROM devices WHERE user_id = ? AND last_seen_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days')",
      )
      .run(userId);
    const rows = this.db
      .prepare(
        `SELECT id, name, kind, last_seen_at, state_json FROM devices
         WHERE user_id = ? ORDER BY last_seen_at DESC`,
      )
      .all(userId) as DeviceRow[];
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      kind: toKind(row.kind),
      lastSeenAt: row.last_seen_at,
      isActive: row.last_seen_at >= cutoff,
      ...(includeState ? { state: parseState(row.state_json) } : {}),
    }));
  }

  getState(userId: number, deviceId: string): DeviceState | null {
    const row = this.db
      .prepare('SELECT state_json FROM devices WHERE id = ? AND user_id = ?')
      .get(deviceId, userId) as { state_json: string | null } | undefined;
    if (!row) return null;
    return parseState(row.state_json);
  }

  remove(userId: number, deviceId: string): void {
    this.db.prepare('DELETE FROM devices WHERE id = ? AND user_id = ?').run(deviceId, userId);
    this.disconnect(userId, deviceId);
    this.broadcastDevices(userId);
  }

  subscribe(userId: number, deviceId: string, res: Response): () => void {
    const byDevice = this.streams.get(userId) ?? new Map<string, Set<Response>>();
    const subscribers = byDevice.get(deviceId) ?? new Set<Response>();
    subscribers.add(res);
    byDevice.set(deviceId, subscribers);
    this.streams.set(userId, byDevice);
    this.send(res, 'devices', { items: this.list(userId, true) });
    return () => {
      const current = this.streams.get(userId);
      const set = current?.get(deviceId);
      if (set) {
        set.delete(res);
        if (set.size === 0) current?.delete(deviceId);
      }
      if (current && current.size === 0) this.streams.delete(userId);
    };
  }

  sendCommand(
    userId: number,
    targetDeviceId: string,
    command: { type: string; payload?: unknown },
  ): boolean {
    const target = this.db
      .prepare('SELECT id FROM devices WHERE id = ? AND user_id = ?')
      .get(targetDeviceId, userId) as { id: string } | undefined;
    if (!target) return false;
    const subscribers = this.streams.get(userId)?.get(targetDeviceId);
    if (!subscribers || subscribers.size === 0) return false;
    for (const res of subscribers) {
      this.send(res, 'command', { targetDeviceId, ...command, sentAt: nowIso() });
    }
    return true;
  }

  private disconnect(userId: number, deviceId: string): void {
    const current = this.streams.get(userId);
    const subscribers = current?.get(deviceId);
    if (!subscribers) return;
    for (const res of subscribers) {
      try {
        res.end();
      } catch {
        // already closed
      }
    }
    current?.delete(deviceId);
  }

  private broadcastDevices(userId: number): void {
    this.broadcast(userId, 'devices', { items: this.list(userId) });
  }

  private broadcast(userId: number, event: string, data: unknown): void {
    const byDevice = this.streams.get(userId);
    if (!byDevice) return;
    for (const subscribers of byDevice.values()) {
      for (const res of subscribers) this.send(res, event, data);
    }
  }

  private send(res: Response, event: string, data: unknown): void {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      // subscriber disconnected; it will be cleaned up by its close handler
    }
  }
}
