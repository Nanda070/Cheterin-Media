/**
 * Next.js instrumentation hook (server start).
 *
 * When `SENTRY_DSN` or `ERROR_TRACKING_DSN` is set, register the optional
 * error-reporter slot used by `reportError` / `apiErrorResponse`.
 * No vendor SDK is bundled — replace the reporter body when intentionally
 * adding `@sentry/*` (or another client).
 */

export async function register() {
  const { errorTrackingConfigured, registerErrorReporter } = await import(
    "@/lib/observability"
  );

  if (!errorTrackingConfigured()) return;

  // Hook is armed so reportError can forward. Swap in vendor capture later:
  //   registerErrorReporter((r) => { vendor.captureException(r.error ?? r.message, { extra: r }); });
  registerErrorReporter((_report) => {
    /* intentionally empty until a vendor SDK is added */
  });
}
