import { Router } from 'express';
import { z } from 'zod';
import type { JamRegistry } from '../services/jam';
import { asyncHandler, forbidden, notFound } from '../lib/errors';

const createSchema = z.object({
  deviceId: z.string().min(8).max(120),
  deviceName: z.string().trim().min(1).max(80),
  name: z.string().trim().max(80).optional(),
});

const joinSchema = z.object({
  code: z.string().trim().length(6),
  deviceId: z.string().min(8).max(120),
  deviceName: z.string().trim().min(1).max(80),
});

const commandSchema = z.object({
  deviceId: z.string().min(8).max(120),
  type: z.enum([
    'play',
    'pause',
    'toggle',
    'next',
    'prev',
    'seek',
    'volume',
    'mute',
    'shuffle',
    'repeat',
    'jump',
    'remove',
    'clearQueue',
    'add',
  ]),
  payload: z.unknown().optional(),
});

const stateSchema = z.object({
  deviceId: z.string().min(8).max(120),
  state: z.record(z.string(), z.unknown()),
});

const deviceSchema = z.object({
  deviceId: z.string().min(8).max(120),
});

export function createJamRouter(jam: JamRegistry): Router {
  const router = Router();

  router.post(
    '/jam',
    asyncHandler(async (req, res) => {
      const body = createSchema.parse(req.body);
      const session = jam.create({
        userId: req.user!.id,
        username: req.user!.username,
        deviceId: body.deviceId,
        deviceName: body.deviceName,
        name: body.name,
      });
      res.status(201).json({ session: jam.payload(session), role: 'host' });
    }),
  );

  router.post(
    '/jam/join',
    asyncHandler(async (req, res) => {
      const body = joinSchema.parse(req.body);
      const session = jam.join({
        code: body.code,
        userId: req.user!.id,
        username: req.user!.username,
        deviceId: body.deviceId,
        deviceName: body.deviceName,
      });
      if (!session) notFound('Jam tidak ditemukan');
      res.json({
        session: jam.payload(session),
        role: session.hostUserId === req.user!.id ? 'host' : 'guest',
      });
    }),
  );

  router.get(
    '/jam/events',
    asyncHandler(async (req, res) => {
      const code = typeof req.query.code === 'string' ? req.query.code : '';
      const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId : '';
      if (!code || !deviceId) {
        res.status(400).json({ error: 'bad_request', message: 'code dan deviceId wajib' });
        return;
      }
      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('Content-Encoding', 'identity');
      res.flushHeaders?.();
      const unsubscribe = jam.subscribe(code, deviceId, res);
      if (!unsubscribe) {
        res.write('event: error\ndata: {"message":"Kamu bukan anggota Jam ini"}\n\n');
        res.end();
        return;
      }
      const ping = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          // closed
        }
      }, 25_000);
      ping.unref?.();
      req.on('close', () => {
        clearInterval(ping);
        unsubscribe();
      });
    }),
  );

  router.get(
    '/jam/:code',
    asyncHandler(async (req, res) => {
      const session = jam.get(String(req.params.code));
      const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId : '';
      if (!session) notFound('Jam tidak ditemukan');
      if (!session.members.has(deviceId)) forbidden('Kamu bukan anggota Jam ini');
      res.setHeader('Cache-Control', 'no-store');
      res.json({ session: jam.payload(session) });
    }),
  );

  router.post(
    '/jam/:code/state',
    asyncHandler(async (req, res) => {
      const body = stateSchema.parse(req.body);
      const ok = jam.state(String(req.params.code), body.deviceId, body.state);
      if (!ok) forbidden('Hanya host yang bisa mengirim state');
      res.json({ ok: true });
    }),
  );

  router.post(
    '/jam/:code/command',
    asyncHandler(async (req, res) => {
      const body = commandSchema.parse(req.body);
      const ok = jam.command(String(req.params.code), body.deviceId, body.type, body.payload);
      if (!ok) forbidden('Kamu bukan anggota Jam ini');
      res.json({ ok: true });
    }),
  );

  router.post(
    '/jam/:code/leave',
    asyncHandler(async (req, res) => {
      const body = deviceSchema.parse(req.body);
      jam.leave(String(req.params.code), body.deviceId);
      res.json({ ok: true });
    }),
  );

  router.post(
    '/jam/:code/end',
    asyncHandler(async (req, res) => {
      const ok = jam.end(String(req.params.code), req.user!.id);
      if (!ok) forbidden('Hanya host yang bisa mengakhiri Jam');
      res.json({ ok: true });
    }),
  );

  return router;
}
