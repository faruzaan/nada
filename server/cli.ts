import fs from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from './config';
import { openDatabase, tableCount } from './db';
import { createLogger } from './lib/logger';
import { generateTempPassword, hashPassword } from './auth/passwords';
import { LibraryScanner } from './scanner/scanner';
import { LibraryEnricher } from './scanner/enrichment';
import { importFromJellyfin } from './migration/jellyfin';
import { nowIso } from './lib/time';

const args = process.argv.slice(2);
const command = args[0] ?? 'help';

function hasFlag(name: string): boolean {
  return args.includes(`--${name}`);
}

function argValue(name: string): string | undefined {
  const index = args.indexOf(`--${name}`);
  if (index === -1) return undefined;
  return args[index + 1];
}

function printHelp(): void {
  console.log(`Nada CLI

Perintah:
  scan                         Scan ulang library
  enrich                       Jalankan enrichment Deezer
  stats                        Tampilkan jumlah data
  create-user --username NAME [--password PASS] [--admin]
  set-password --username NAME [--password PASS]
  import-jellyfin --db PATH [--dry-run] [--no-auto]
  backup [--out DIR]
`);
}

async function main(): Promise<void> {
  const config = loadConfig({
    SCAN_ON_START: 'false',
    WATCH_LIBRARY: 'false',
  });
  const logger = createLogger(config);
  const db = openDatabase(config.dataDir);

  try {
    if (command === 'help' || command === '--help' || command === '-h') {
      printHelp();
      return;
    }

    if (command === 'stats') {
      console.log(
        JSON.stringify(
          {
            tracks: tableCount(db, 'tracks'),
            albums: tableCount(db, 'albums'),
            artists: tableCount(db, 'artists'),
            playlists: tableCount(db, 'playlists'),
            users: tableCount(db, 'users'),
          },
          null,
          2,
        ),
      );
      return;
    }

    if (command === 'scan') {
      const scanner = new LibraryScanner(db, config, logger);
      const status = await scanner.scan('cli');
      console.log(JSON.stringify(status, null, 2));
      return;
    }

    if (command === 'enrich') {
      const enricher = new LibraryEnricher(db, config, logger);
      const status = await enricher.enrich();
      console.log(JSON.stringify(status, null, 2));
      return;
    }

    if (command === 'create-user') {
      const username = argValue('username');
      if (!username) throw new Error('--username wajib diisi');
      const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
      if (exists) throw new Error(`User "${username}" sudah ada`);
      const password = argValue('password') ?? generateTempPassword();
      const role = hasFlag('admin') || argValue('role') === 'admin' ? 'admin' : 'user';
      const passwordHash = await hashPassword(password);
      db.prepare(
        `INSERT INTO users (username, password_hash, role, must_change_password, created_at)
         VALUES (?, ?, ?, 1, ?)`,
      ).run(username, passwordHash, role, nowIso());
      console.log(`User "${username}" dibuat dengan role ${role}.`);
      console.log(`Password sementara: ${password}`);
      console.log('User wajib mengganti password saat login pertama.');
      return;
    }

    if (command === 'set-password') {
      const username = argValue('username');
      if (!username) throw new Error('--username wajib diisi');
      const user = db.prepare('SELECT id FROM users WHERE username = ?').get(username) as
        | { id: number }
        | undefined;
      if (!user) throw new Error(`User "${username}" tidak ditemukan`);
      const password = argValue('password') ?? generateTempPassword();
      const passwordHash = await hashPassword(password);
      db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(
        passwordHash,
        user.id,
      );
      console.log(`Password untuk "${username}" diperbarui: ${password}`);
      return;
    }

    if (command === 'import-jellyfin') {
      const jellyfinDbPath = argValue('db') ?? '/var/lib/jellyfin/data/jellyfin.db';
      const report = await importFromJellyfin(db, config, {
        jellyfinDbPath,
        dryRun: hasFlag('dry-run'),
        includeAuto: !hasFlag('no-auto'),
      });
      console.log(JSON.stringify(report, null, 2));
      return;
    }

    if (command === 'backup') {
      const outRoot = path.resolve(argValue('out') ?? path.join(config.dataDir, 'backups'));
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const target = path.join(outRoot, stamp);
      await fs.mkdir(target, { recursive: true });
      await db.backup(path.join(target, 'nada.db'));
      try {
        await fs.cp(config.coversDir, path.join(target, 'covers'), { recursive: true });
      } catch {
        // covers may not exist yet
      }
      console.log(`Backup dibuat di ${target}`);
      return;
    }

    printHelp();
    process.exitCode = 1;
  } finally {
    db.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
