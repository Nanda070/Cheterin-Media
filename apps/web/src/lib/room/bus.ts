import { EventEmitter } from "node:events";

/**
 * In-process room change bus: PATCH handlers call `notifyRoom(code)` so SSE
 * subscribers push immediately instead of waiting for the next DB poll.
 * Single Node process only — the 2 s DB poll in the SSE hub is the fallback
 * for multi-process deployments.
 */
type RoomBusGlobal = typeof globalThis & { __chetmediaRoomBus?: EventEmitter };

function bus(): EventEmitter {
  const g = globalThis as RoomBusGlobal;
  if (!g.__chetmediaRoomBus) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(0);
    g.__chetmediaRoomBus = emitter;
  }
  return g.__chetmediaRoomBus;
}

export function notifyRoom(code: string): void {
  bus().emit(`room:${String(code || "").toUpperCase()}`);
}

export function onRoomChange(code: string, fn: () => void): () => void {
  const event = `room:${String(code || "").toUpperCase()}`;
  bus().on(event, fn);
  return () => {
    bus().off(event, fn);
  };
}
