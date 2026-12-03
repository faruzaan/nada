import { createRequire } from 'node:module';
import pino from 'pino';
import type { AppConfig } from '../config';

const require = createRequire(import.meta.url);

function hasPretty(): boolean {
  try {
    require.resolve('pino-pretty');
    return true;
  } catch {
    return false;
  }
}

export function createLogger(config: AppConfig) {
  return pino({
    level: config.logLevel,
    transport:
      !config.isProd && hasPretty()
        ? {
            target: 'pino-pretty',
            options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
          }
        : undefined,
  });
}

export type Logger = ReturnType<typeof createLogger>;
