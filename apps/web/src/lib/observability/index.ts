/**
 * Observability MVP: request ids, structured logs, optional error reporter.
 *
 * Vendor SDK is optional — see `src/instrumentation.ts` which calls
 * {@link registerErrorReporter} when `SENTRY_DSN` / `ERROR_TRACKING_DSN` is set.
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

export {
  apiErrorResponse,
  withApiErrorBoundary,
  withRequestIdHeader,
  type ApiErrorOpts,
} from "./api-error";
