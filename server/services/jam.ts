import { randomBytes } from 'node:crypto';
import type { Response } from 'express';
import { nowIso } from '../lib/time';

export interface JamMember {
  userId: number;
  username: string;
  deviceId: string;
  deviceName: string;
  role: 'host' | 'guest';
  lastSeenAt: string;
}

interface JamSession {
  code: string;
  name: string;
  hostUserId: number;
  hostDeviceId: string;
  hostName: string;
  state: Record<string, unknown> | null;
  members: Map<string, JamMember>;
  streams: Set<Response>;
  createdAt: string;
  updatedAt: string;
}

const SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_MEMBERS = 32;

function code(): string {
  return randomBytes(3).toString('hex').toUpperCase();
}

export class JamRegistry {
  private readonly sessions = new Map<string, JamSession>();

  private prune(): void {
    const cutoff = Date.now() - SESSION_TTL_MS;
    for (const [key, session] of this.sessions) {
      if (new Date(session.updatedAt).getTime() < cutoff) {
        this.close(session, 'Jam berakhir karena tidak aktif');
        this.sessions.delete(key);
      }
    }
  }

  create(input: {
    userId: number;
    username: string;
    deviceId: string;
    deviceName: string;
    name?: string;
  }): JamSession {
    this.prune();
    for (const [key, session] of this.sessions) {
      if (session.hostUserId === input.userId) {
        this.close(session, 'Host membuat sesi baru');
        this.sessions.delete(key);
      }
    }
    let sessionCode = code();
    while (this.sessions.has(sessionCode)) sessionCode = code();
    const now = nowIso();
    const member: JamMember = {
      userId: input.userId,
      username: input.username,
      deviceId: input.deviceId,
      deviceName: input.deviceName,
      role: 'host',
      lastSeenAt: now,
    };
    const session: JamSession = {
      code: sessionCode,
      name: input.name?.trim() || `${input.username}'s Jam`,
      hostUserId: input.userId,
      hostDeviceId: input.deviceId,
      hostName: input.username,
      state: null,
      members: new Map([[input.deviceId, member]]),
      streams: new Set(),
      createdAt: now,
      updatedAt: now,
    };
    this.sessions.set(sessionCode, session);
    return session;
  }

  join(input: {
    code: string;
    userId: number;
    username: string;
    deviceId: string;
    deviceName: string;
  }): JamSession | null {
    this.prune();
    const session = this.sessions.get(input.code.toUpperCase());
    if (!session) return null;
    if (session.members.size >= MAX_MEMBERS && !session.members.has(input.deviceId)) {
      return null;
    }
    const now = nowIso();
    const existing = session.members.get(input.deviceId);
    session.members.set(input.deviceId, {
      userId: input.userId,
      username: input.username,
      deviceId: input.deviceId,
      deviceName: input.deviceName,
      role: existing?.role ?? 'guest',
      lastSeenAt: now,
    });
    session.updatedAt = now;
    this.broadcast(session, 'members', { members: this.members(session) });
    this.broadcast(session, 'session', { session: this.payload(session) });
    return session;
  }

  get(code: string): JamSession | null {
    return this.sessions.get(code.toUpperCase()) ?? null;
  }

  members(session: JamSession): JamMember[] {
    return [...session.members.values()].sort((a, b) =>
      a.role === b.role ? a.username.localeCompare(b.username) : a.role === 'host' ? -1 : 1,
    );
  }

  payload(session: JamSession) {
    return {
      code: session.code,
      name: session.name,
      hostUserId: session.hostUserId,
      hostDeviceId: session.hostDeviceId,
      hostName: session.hostName,
      state: session.state,
      members: this.members(session),
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    };
  }

  subscribe(code: string, deviceId: string, res: Response): (() => void) | null {
    const session = this.get(code);
    if (!session || !session.members.has(deviceId)) return null;
    session.streams.add(res);
    this.send(res, 'session', { session: this.payload(session) });
    return () => {
      session.streams.delete(res);
    };
  }

  state(code: string, deviceId: string, state: Record<string, unknown>): boolean {
    const session = this.get(code);
    if (!session || session.hostDeviceId !== deviceId) return false;
    session.state = state;
    session.updatedAt = nowIso();
    const member = session.members.get(deviceId);
    if (member) member.lastSeenAt = session.updatedAt;
    this.broadcast(session, 'state', { state });
    return true;
  }

  command(code: string, deviceId: string, type: string, payload?: unknown): boolean {
    const session = this.get(code);
    if (!session || !session.members.has(deviceId)) return false;
    session.updatedAt = nowIso();
    const member = session.members.get(deviceId);
    if (member) member.lastSeenAt = session.updatedAt;
    const from = member?.username ?? '';
    this.broadcast(session, 'command', {
      targetDeviceId: session.hostDeviceId,
      fromDeviceId: deviceId,
      fromName: from,
      type,
      payload,
    });
    return true;
  }

  leave(code: string, deviceId: string): boolean {
    const session = this.get(code);
    if (!session) return false;
    if (session.hostDeviceId === deviceId) {
      this.end(code, session.hostUserId);
      return true;
    }
    session.members.delete(deviceId);
    session.updatedAt = nowIso();
    this.broadcast(session, 'members', { members: this.members(session) });
    return true;
  }

  end(code: string, userId: number): boolean {
    const session = this.get(code);
    if (!session || session.hostUserId !== userId) return false;
    this.close(session, 'Jam diakhiri host');
    this.sessions.delete(session.code);
    return true;
  }

  private close(session: JamSession, reason: string): void {
    for (const res of session.streams) {
      try {
        this.send(res, 'ended', { reason });
        res.end();
      } catch {
        // ignore closed streams
      }
    }
    session.streams.clear();
  }

  private broadcast(session: JamSession, event: string, data: unknown): void {
    for (const res of session.streams) this.send(res, event, data);
  }

  private send(res: Response, event: string, data: unknown): void {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      // subscriber disconnected
    }
  }
}
