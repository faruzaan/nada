import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

export const COVER_SIZES = [160, 320, 640, 1200] as const;
export type CoverSize = (typeof COVER_SIZES)[number];

export interface CoverResult {
  hash: string;
  changed: boolean;
  color: string | null;
}

export function isCoverSize(value: number): value is CoverSize {
  return (COVER_SIZES as readonly number[]).includes(value);
}

export function coverFilePath(
  coversDir: string,
  albumId: number,
  hash: string,
  size: CoverSize,
): string {
  return path.join(coversDir, String(albumId), `${hash}-${size}.webp`);
}

export function originalCoverPath(coversDir: string, albumId: number, hash: string): string {
  return path.join(coversDir, String(albumId), `${hash}-original.webp`);
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function toHex(color: { r: number; g: number; b: number }): string {
  return `#${[color.r, color.g, color.b]
    .map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0'))
    .join('')}`;
}

/**
 * Store one normalized original per album and compute its dominant colour.
 * Resized variants are generated lazily when a client requests them, which
 * keeps a 1,000-track library scan well under a minute.
 */
export async function processCover(
  buffer: Buffer,
  albumId: number,
  coversDir: string,
  oldHash: string | null,
): Promise<CoverResult> {
  const hash = createHash('sha1').update(buffer).digest('hex');
  const original = originalCoverPath(coversDir, albumId, hash);

  if (hash === oldHash && (await fileExists(original))) {
    return { hash, changed: false, color: null };
  }

  await fs.mkdir(path.join(coversDir, String(albumId)), { recursive: true });
  await sharp(buffer)
    .rotate()
    .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 90 })
    .toFile(original);

  let color: string | null = null;
  try {
    const stats = await sharp(buffer).resize(64, 64, { fit: 'cover' }).stats();
    const dominant = stats.dominant;
    if (dominant) color = toHex(dominant);
  } catch {
    color = null;
  }

  return { hash, changed: true, color };
}

const pendingSizes = new Map<string, Promise<string | null>>();

export async function ensureCoverSize(
  coversDir: string,
  albumId: number,
  hash: string,
  size: CoverSize,
): Promise<string | null> {
  const target = coverFilePath(coversDir, albumId, hash, size);
  if (await fileExists(target)) return target;
  const pending = pendingSizes.get(target);
  if (pending) return pending;

  const job = (async () => {
    const original = originalCoverPath(coversDir, albumId, hash);
    if (!(await fileExists(original))) return null;
    await fs.mkdir(path.join(coversDir, String(albumId)), { recursive: true });
    const temporary = `${target}.tmp-${process.pid}-${Date.now()}`;
    await sharp(original)
      .resize(size, size, { fit: 'cover', position: 'centre' })
      .webp({ quality: size >= 1200 ? 80 : 84 })
      .toFile(temporary);
    await fs.rename(temporary, target);
    return target;
  })();
  pendingSizes.set(target, job);
  try {
    return await job;
  } finally {
    pendingSizes.delete(target);
  }
}

export async function findFolderCover(
  directory: string,
  fileNames: string[],
): Promise<Buffer | null> {
  const candidates = new Set(['cover', 'folder', 'front', 'album', 'artwork']);
  const extensions = new Set(['.jpg', '.jpeg', '.png', '.webp']);
  const match = fileNames.find((name) => {
    const ext = path.extname(name).toLowerCase();
    const base = path.basename(name, ext).toLowerCase();
    return candidates.has(base) && extensions.has(ext);
  });
  if (!match) return null;
  try {
    return await fs.readFile(path.join(directory, match));
  } catch {
    return null;
  }
}

export async function removeAlbumCovers(coversDir: string, albumId: number): Promise<void> {
  await fs.rm(path.join(coversDir, String(albumId)), { recursive: true, force: true });
}
