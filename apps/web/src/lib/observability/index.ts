/**
 * Observability MVP: request ids, structured logs, optional error reporter.
 *
 * Future Sentry (or other) wiring — do **not** add a vendor package here.
 * Example in `instrumentation.ts` once a DSN is set:
 *
 * ```ts
 * import { registerErrorReporter, errorTrackingConfigured } from "@/lib/observability";
 * export async function register() {
 *   if (!errorTrackingConfigured()) return;
 *   // const Sentry = await import("@sentry/node"); …
 *   // registerErrorReporter((r) => Sentry.captureException(…));
 * }
 * ```
 */

export {
  REQUEST_ID_HEADER,
  REQUEST_ID_MAX_LEN,
  createRequestId,
  getRequestId,
  getRequestIdFromHeaders,
  isValidRequestId,
  resolveRequestId,
} from "./request-id";

export { structuredLog, type LogFields, type LogLevel } from "./log";

export {
  errorTrackingConfigured,
  registerErrorReporter,
  reportError,
  type ErrorReport,
  type ErrorReporter,
} from "./report-error";

export { apiErrorResponse, withRequestIdHeader, type ApiErrorOpts } from "./api-error";
