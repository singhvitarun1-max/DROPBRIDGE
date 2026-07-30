import { config } from './config.js';

type Level = 'debug' | 'info' | 'warn' | 'error';

const RANK: Record<Level | 'silent', number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

/**
 * Deliberately tiny structured logger.
 *
 * Note what is *not* logged anywhere in this server: pairing codes, file names,
 * file bytes, or anything derived from them. Room ids are random and short
 * lived, so they are safe to correlate on.
 */
function emit(level: Level, message: string, fields?: Record<string, unknown>): void {
  if (RANK[level] < RANK[config.LOG_LEVEL]) return;

  const line = {
    ts: new Date().toISOString(),
    level,
    msg: message,
    ...fields,
  };

  const serialised = config.NODE_ENV === 'production' ? JSON.stringify(line) : format(line);
  if (level === 'error') console.error(serialised);
  else if (level === 'warn') console.warn(serialised);
  else console.log(serialised);
}

function format(line: Record<string, unknown>): string {
  const { ts, level, msg, ...rest } = line as {
    ts: string;
    level: string;
    msg: string;
    [k: string]: unknown;
  };
  const extras = Object.keys(rest).length ? ` ${JSON.stringify(rest)}` : '';
  return `${ts} ${level.toUpperCase().padEnd(5)} ${msg}${extras}`;
}

export const logger = {
  debug: (msg: string, fields?: Record<string, unknown>) => emit('debug', msg, fields),
  info: (msg: string, fields?: Record<string, unknown>) => emit('info', msg, fields),
  warn: (msg: string, fields?: Record<string, unknown>) => emit('warn', msg, fields),
  error: (msg: string, fields?: Record<string, unknown>) => emit('error', msg, fields),
};
