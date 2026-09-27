/**
 * Error reporting hook (AUDIT backlog).
 *
 * Always structured-logs. Optional vendor (e.g. Sentry) is **not** bundled —
 * wire it later via {@link registerErrorReporter} when `SENTRY_DSN` /
 * `ERROR_TRACKING_DSN` is set (see `instrumentation` note in index).
 */

import { structuredLog } from "./log";

export type ErrorReport = {
  message: string;
  error?: unknown;
  requestId?: string | null;
  route?: string | null;
  method?: string | null;
  status?: number | null;
  extra?: Record<string, unknown>;
};

export type ErrorReporter = (report: ErrorReport) => void | Promise<void>;

let customReporter: ErrorReporter | null = null;

/** Register / clear an optional external reporter (Sentry, etc.). */
export function registerErrorReporter(fn: ErrorReporter | null): void {
  customReporter = fn;
}

/** True when a DSN env is present (intent to use external tracking). */
export function errorTrackingConfigured(): boolean {
  return Boolean(
    process.env.SENTRY_DSN?.trim() || process.env.ERROR_TRACKING_DSN?.trim(),
  );
}

/**
 * Structured-log an error and optionally forward to a registered reporter.
 * Never throws. Does not import any vendor SDK.
 */
export function reportError(report: ErrorReport): void {
  structuredLog("error", report.message, {
    requestId: report.requestId ?? undefined,
    route: report.route ?? undefined,
    method: report.method ?? undefined,
    status: report.status ?? undefined,
    err: report.error,
    ...(report.extra || {}),
  });

  if (!customReporter) return;
  try {
    void customReporter(report);
  } catch {
    /* reporter must not break the app */
  }
}
