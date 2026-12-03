import { badRequest } from './errors';

export function parseId(value: string | string[] | undefined, label = 'id'): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    badRequest(`${label} tidak valid`);
  }
  return id;
}

export function parseLimit(value: unknown, fallback = 50, max = 200): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return fallback;
  return Math.min(Math.floor(number), max);
}

export function parseOffset(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.floor(number);
}
