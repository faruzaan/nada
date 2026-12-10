import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError, notFound } from '../lib/errors';
import type { DeviceRegistry } from '../services/devices';

const registerSchema = z.object({
  deviceId: z.string().min(8).max(120),
  name: z.string().trim().min(1).max(80),
  kind: z.enum(['browser', 'mobile', 'car', 'unknown']).default('browser'),
});

const heartbeatSchema = z.object({
  deviceId: z.string().min(8).max(120),
  state: z.record(z.string(), z.unknown()).optional(),
});

const progressSchema = z.object({
  deviceId: z.string().min(8).max(120),
  trackId: z.number().int().positive().optional(),
  currentTime: z.number().min(0),
  duration: z.number().min(0).optional(),
  isPlaying: z.boolean(),
});

const commandSchema = z.object({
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
    'transfer',
    'jump',
    'remove',
    'clearQueue',
  ]),
  payload: z.unknown().optional(),
});

export function createDevicesRouter(devices: DeviceRegistry): Router {
  const router = Router();

  router.get(
    '/devices',
    asyncHandler(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({ items: devices.list(req.user!.id) });
    }),
  );

  router.post(
    '/devices/register',
    asyncHandler(async (req, res) => {
      const body = registerSchema.parse(req.body);
      const device = devices.register({
        userId: req.user!.id,
        deviceId: body.deviceId,
        name: body.name,
        kind: body.kind,
      });
      res.status(201).json(device);
    }),
  );

  router.post(
    '/devices/heartbeat',
    asyncHandler(async (req, res) => {
      const body = heartbeatSchema.parse(req.body);
      const ok = devices.heartbeat(req.user!.id, body.deviceId, body.state);
      if (!ok) notFound('Perangkat tidak terdaftar');
      res.json({ ok: true });
    }),
  );

  router.post(
    '/devices/progress',
    asyncHandler(async (req, res) => {
      const body = progressSchema.parse(req.body);
      const ok = devices.progress(req.user!.id, body.deviceId, {
        trackId: body.trackId,
        currentTime: body.currentTime,
        duration: body.duration,
        isPlaying: body.isPlaying,
      });
      if (!ok) notFound('Perangkat tidak terdaftar');
      res.json({ ok: true });
    }),
  );

  router.get(
    '/devices/:id/state',
    asyncHandler(async (req, res) => {
      const state = devices.getState(req.user!.id, String(req.params.id));
      res.setHeader('Cache-Control', 'no-store');
      res.json({ state });
    }),
  );

  router.post(
    '/devices/:id/command',
    asyncHandler(async (req, res) => {
      const body = commandSchema.parse(req.body);
      const sent = devices.sendCommand(req.user!.id, String(req.params.id), body);
      if (!sent) {
        throw new HttpError(409, 'Perangkat tujuan sedang offline', 'device_offline');
      }
      res.json({ ok: true });
    }),
  );

  router.delete(
    '/devices/:id',
    asyncHandler(async (req, res) => {
      devices.remove(req.user!.id, String(req.params.id));
      res.json({ ok: true });
    }),
  );

  router.get('/devices/events', (req, res) => {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Content-Encoding', 'identity');
    res.flushHeaders?.();

    const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId : '';
    if (!deviceId) {
      res.write('event: error\ndata: {"message":"deviceId wajib diisi"}\n\n');
      res.end();
      return;
    }

    const unsubscribe = devices.subscribe(req.user!.id, deviceId, res);
    const ping = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        // connection closed
      }
    }, 25_000);
    ping.unref?.();

    req.on('close', () => {
      clearInterval(ping);
      unsubscribe();
    });
  });

  return router;
}
