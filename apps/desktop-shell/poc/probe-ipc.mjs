/**
 * Probe Discord Desktop IPC pipes (Windows named pipes \\.\pipe\discord-ipc-*).
 * No Application ID required — only checks that Discord exposes IPC locally.
 */

import net from "node:net";

const MAX = 10;
const results = [];

function probe(n) {
  return new Promise((resolve) => {
    const path = `\\\\.\\pipe\\discord-ipc-${n}`;
    const socket = net.createConnection(path);
    const done = (ok, detail) => {
      try {
        socket.destroy();
      } catch {
        /* ignore */
      }
      resolve({ n, path, ok, detail });
    };
    socket.setTimeout(800);
    socket.once("connect", () => done(true, "connected"));
    socket.once("error", (err) => done(false, err.code || err.message));
    socket.once("timeout", () => done(false, "timeout"));
  });
}

const list = await Promise.all(Array.from({ length: MAX }, (_, i) => probe(i)));
for (const r of list) results.push(r);

const open = results.filter((r) => r.ok);
console.log(`[chetmedia-rpc-poc] Discord IPC probe (0..${MAX - 1})`);
for (const r of results) {
  console.log(`  ipc-${r.n}: ${r.ok ? "OPEN" : "closed"} (${r.detail})`);
}
if (open.length === 0) {
  console.log("[chetmedia-rpc-poc] No Discord IPC pipes — start Discord Desktop and retry.");
  process.exit(1);
}
console.log(`[chetmedia-rpc-poc] OK — ${open.length} pipe(s) reachable (Discord Desktop running).`);
process.exit(0);
