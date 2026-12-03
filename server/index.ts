import fs from 'node:fs';
import { createApp } from './app';
import { loadConfig } from './config';
import { openDatabase } from './db';
import { createLogger } from './lib/logger';
import { LibraryScanner } from './scanner/scanner';
import { LibraryEnricher } from './scanner/enrichment';

const config = loadConfig();
const logger = createLogger(config);

if (!fs.existsSync(config.musicDir)) {
  logger.warn({ musicDir: config.musicDir }, 'music directory does not exist');
}
if (config.isProd && config.sessionSecret.startsWith('nada-dev-secret')) {
  logger.warn('SESSION_SECRET masih memakai nilai default; ganti sebelum produksi');
}

const db = openDatabase(config.dataDir);
const scanner = new LibraryScanner(db, config, logger);
const enricher = new LibraryEnricher(db, config, logger);
scanner.onScanComplete = () => {
  void enricher.enrich().catch((error) => {
    logger.error({ err: error }, 'background enrichment failed');
  });
};

const app = createApp({ db, config, logger, scanner, enricher });
const server = app.listen(config.port, '0.0.0.0', () => {
  logger.info({ port: config.port, env: config.env }, 'Nada listening');
});

scanner.start();

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  scanner.stop();
  const timeout = setTimeout(() => {
    logger.warn('forced shutdown after timeout');
    process.exit(1);
  }, 10_000);
  timeout.unref();
  server.close(() => {
    clearTimeout(timeout);
    try {
      db.close();
    } catch {
      // ignore
    }
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
