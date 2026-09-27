/**
 * Client-only snapshot helpers for useSyncExternalStore.
 * Avoids cascading renders from sync setState-in-effect for browser APIs.
 */

/** True after hydration / on the client; false during SSR. */
export function subscribeNever(): () => void {
  return () => {};
}

export function clientTrueSnapshot(): boolean {
  return true;
}

export function serverFalseSnapshot(): boolean {
  return false;
}
