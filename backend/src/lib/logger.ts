type Level = 'info' | 'warn' | 'error';
type Fields = Record<string, unknown>;

/**
 * Minimal structured logger: one JSON object per line.
 * Callers must never pass passwords, tokens, Authorization headers or request bodies.
 */
function write(level: Level, event: string, fields: Fields = {}): void {
  const line = JSON.stringify({ level, time: new Date().toISOString(), event, ...fields });
  if (level === 'error') {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export const logger = {
  info: (event: string, fields?: Fields) => write('info', event, fields),
  warn: (event: string, fields?: Fields) => write('warn', event, fields),
  error: (event: string, fields?: Fields) => write('error', event, fields),
};

/** Serialises an unknown thrown value for logging (keeps the stack, which is never sent to clients). */
export function serializeError(err: unknown): Fields {
  if (err instanceof Error) {
    return { errorName: err.name, errorMessage: err.message, stack: err.stack };
  }
  return { errorMessage: String(err) };
}
