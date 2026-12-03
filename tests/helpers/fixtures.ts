import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import supertest from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../server/app';
import { loadConfig, type AppConfig } from '../../server/config';
import { openDatabase, type Db } from '../../server/db';
import { createLogger } from '../../server/lib/logger';
import { LibraryScanner } from '../../server/scanner/scanner';
import { LibraryEnricher } from '../../server/scanner/enrichment';
import { hashPassword } from '../../server/auth/passwords';

export interface Fixture {
  root: string;
  musicDir: string;
  dataDir: string;
  config: AppConfig;
  db: Db;
  scanner: LibraryScanner;
  enricher: LibraryEnricher;
  app: Express;
  agent: ReturnType<typeof supertest.agent>;
  cleanup: () => Promise<void>;
}

function ffmpeg(args: string[]): void {
  execFileSync('ffmpeg', args, { stdio: 'ignore' });
}

async function makeTrack(
  filePath: string,
  meta: { title: string; artist: string; album: string; albumArtist: string; track: number },
): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  ffmpeg([
    '-y',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:duration=1',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '128k',
    '-id3v2_version',
    '3',
    '-metadata',
    `title=${meta.title}`,
    '-metadata',
    `artist=${meta.artist}`,
    '-metadata',
    `album=${meta.album}`,
    '-metadata',
    `album_artist=${meta.albumArtist}`,
    '-metadata',
    `track=${meta.track}`,
    '-metadata',
    'date=2024',
    '-metadata',
    'genre=Pop',
    '-metadata',
    'TSRC=USAAA2400001',
    filePath,
  ]);
}

export async function createFixture(): Promise<Fixture> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nada-test-'));
  const musicDir = path.join(root, 'music');
  const dataDir = path.join(root, 'data');
  const albumOne = path.join(musicDir, 'Artist One', 'Album One');
  const albumTwo = path.join(musicDir, 'Artist Two', 'Album Two');
  await fs.mkdir(albumOne, { recursive: true });
  await fs.mkdir(albumTwo, { recursive: true });

  const cover = await sharp({
    create: {
      width: 64,
      height: 64,
      channels: 3,
      background: { r: 139, g: 92, b: 246 },
    },
  })
    .jpeg()
    .toBuffer();
  await fs.writeFile(path.join(albumOne, 'cover.jpg'), cover);
  await fs.writeFile(path.join(albumTwo, 'cover.jpg'), cover);

  await makeTrack(path.join(albumOne, '01 - First Song.mp3'), {
    title: 'First Song',
    artist: 'Artist One',
    album: 'Album One',
    albumArtist: 'Artist One',
    track: 1,
  });
  await makeTrack(path.join(albumOne, '02 - Second Song.mp3'), {
    title: 'Second Song',
    artist: 'Artist One',
    album: 'Album One',
    albumArtist: 'Artist One',
    track: 2,
  });
  await makeTrack(path.join(albumTwo, 'Only Song.mp3'), {
    title: 'Only Song',
    artist: 'Artist Two',
    album: 'Album Two',
    albumArtist: 'Artist Two',
    track: 1,
  });
  await fs.writeFile(
    path.join(albumOne, '01 - First Song.lrc'),
    '[ar:Artist One]\n[ti:First Song]\n[00:00.00]First line\n[00:00.50]Second line\n',
  );

  const config = loadConfig({
    NODE_ENV: 'test',
    MUSIC_DIR: musicDir,
    DATA_DIR: dataDir,
    PUBLIC_URL: 'http://localhost:5173',
    SESSION_SECRET: 'test-secret-nada-1234567890',
    SCAN_ON_START: 'false',
    WATCH_LIBRARY: 'false',
    ENRICHMENT_ENABLED: 'false',
    LOG_LEVEL: 'silent',
  });
  const db = openDatabase(dataDir);
  const logger = createLogger(config);
  const scanner = new LibraryScanner(db, config, logger);
  const enricher = new LibraryEnricher(db, config, logger);
  await scanner.scan('test');

  const passwordHash = await hashPassword('test-password');
  db.prepare(
    `INSERT INTO users (username, password_hash, role, must_change_password, created_at)
     VALUES ('admin', ?, 'admin', 0, ?)`,
  ).run(passwordHash, new Date().toISOString());

  const app = createApp({ db, config, logger, scanner, enricher });
  const agent = supertest.agent(app);
  await agent
    .post('/api/auth/login')
    .send({ username: 'admin', password: 'test-password' })
    .expect(200);

  return {
    root,
    musicDir,
    dataDir,
    config,
    db,
    scanner,
    enricher,
    app,
    agent,
    cleanup: async () => {
      scanner.stop();
      db.close();
      await fs.rm(root, { recursive: true, force: true });
    },
  };
}
