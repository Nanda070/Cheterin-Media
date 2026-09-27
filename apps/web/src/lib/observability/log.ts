/**
 * Structured JSON logging (one object per line) for ops / future log shippers.
 * Always safe to call — never throws.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogFields = {
  requestId?: string | null;
  route?: string | null;
  method?: string | null;
  status?: number | null;
  err?: unknown;
  [key: string]: unknown;
};

function serializeError(err: unknown): Record<string, unknown> | string {
  if (err instanceof Error) {
    return {
      name: err.name,
      message: err.message,
      ...(err.stack ? { stack: err.stack } : {}),
    };
  }
  if (typeof err === "string") return err;
  try {
    return { value: JSON.stringify(err) };
  } catch {
    return { value: String(err) };
  }
}

function normalizeFields(fields?: LogFields): Record<string, unknown> {
  if (!fields) return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (key === "err") {
      out.err = serializeError(value);
      continue;
    }
    out[key] = value;
  }
  return out;
}

/**
 * Emit one JSON log line. Use `reportError` for errors that may also hit
 * an optional tracking reporter.
 */
export function structuredLog(
  level: LogLevel,
  message: string,
  fields?: LogFields,
): void {
  try {
    const payload = {
      ts: new Date().toISOString(),
      level,
      msg: message,
      ...normalizeFields(fields),
    };
    const line = JSON.stringify(payload);
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.log(line);
  } catch {
    /* never break the request path for logging */
  }
}
