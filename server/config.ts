import 'dotenv/config';
import path from 'node:path';
import { z } from 'zod';

const booleanValue = z.preprocess(
  (value) => {
    if (typeof value !== 'string') return value;
    return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
  },
  z.boolean(),
);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(8300),
  MUSIC_DIR: z.string().min(1).default('/var/lib/jellyfin/Music'),
  DATA_DIR: z.string().min(1).default('./data'),
  PUBLIC_URL: z.string().min(1).default('http://localhost:5173'),
  SESSION_SECRET: z.string().min(16).default('nada-dev-secret-please-change-me'),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
  SCAN_ON_START: booleanValue.default(true),
  WATCH_LIBRARY: booleanValue.default(true),
  ENRICHMENT_ENABLED: booleanValue.default(true),
  AUDIOMUSE_ENABLED: booleanValue.default(true),
  AUDIOMUSE_URL: z.string().default(''),
  AUDIOMUSE_API_TOKEN: z.string().default(''),
  LOG_LEVEL: z.string().default('info'),
});

export interface AppConfig {
  env: 'development' | 'production' | 'test';
  isProd: boolean;
  port: number;
  musicDir: string;
  dataDir: string;
  publicUrl: string;
  sessionSecret: string;
  sessionTtlDays: number;
  scanOnStart: boolean;
  watchLibrary: boolean;
  enrichmentEnabled: boolean;
  audiomuseEnabled: boolean;
  audiomuseUrl: string;
  audiomuseApiToken: string;
  logLevel: string;
  rootDir: string;
  webDist: string;
  dbPath: string;
  coversDir: string;
  allowedOrigins: Set<string>;
}

export function loadConfig(overrides: Partial<Record<string, unknown>> = {}): AppConfig {
  const parsed = envSchema.parse({ ...process.env, ...overrides });
  const rootDir = process.cwd();
  const musicDir = path.resolve(parsed.MUSIC_DIR);
  const dataDir = path.resolve(parsed.DATA_DIR);
  const publicUrl = parsed.PUBLIC_URL.replace(/\/$/, '');
  const allowedOrigins = new Set<string>([
    publicUrl,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:8300',
    'http://127.0.0.1:8300',
  ]);
  try {
    allowedOrigins.add(new URL(publicUrl).origin);
  } catch {
    // ignore invalid URL; env validation keeps it a string
  }

  return {
    env: parsed.NODE_ENV,
    isProd: parsed.NODE_ENV === 'production',
    port: parsed.PORT,
    musicDir,
    dataDir,
    publicUrl,
    sessionSecret: parsed.SESSION_SECRET,
    sessionTtlDays: parsed.SESSION_TTL_DAYS,
    scanOnStart: parsed.SCAN_ON_START,
    watchLibrary: parsed.WATCH_LIBRARY,
    enrichmentEnabled: parsed.ENRICHMENT_ENABLED,
    audiomuseEnabled: parsed.AUDIOMUSE_ENABLED,
    audiomuseUrl: parsed.AUDIOMUSE_URL.replace(/\/$/, ''),
    audiomuseApiToken: parsed.AUDIOMUSE_API_TOKEN,
    logLevel: parsed.LOG_LEVEL,
    rootDir,
    webDist: path.join(rootDir, 'dist/web'),
    dbPath: path.join(dataDir, 'nada.db'),
    coversDir: path.join(dataDir, 'covers'),
    allowedOrigins,
  };
}
