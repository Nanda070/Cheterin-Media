/** Lightweight pub/sub for soft-nav pending chrome (top progress, etc.). */

type Listener = () => void;

let pending = false;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l();
}

export function startNavPending() {
  if (pending) return;
  pending = true;
  emit();
}

export function clearNavPending() {
  if (!pending) return;
  pending = false;
  emit();
}

export function getNavPending() {
  return pending;
}

export function subscribeNavPending(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
