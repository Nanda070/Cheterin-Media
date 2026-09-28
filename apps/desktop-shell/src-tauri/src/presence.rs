//! Phase 2 stub — Discord Rich Presence (classic IPC).
//!
//! Bot token is **not** required and must never be shipped in this app.
//! Application ID is public (same ChetMedia Discord app as site OAuth).

/// Public Discord Application ID — OK in client / env `DISCORD_RPC_CLIENT_ID`.
pub const DISCORD_RPC_CLIENT_ID: &str = "1533660325725868084";

/// Wire RPC connect + site bridge in Phase 2. No-op for Phase 1 shell.
pub fn init_stub() {
    // Phase 2: connect classic discord-rpc IPC, reconnect backoff,
    // map presence payloads → SET_ACTIVITY / CLEAR_ACTIVITY.
    let _ = DISCORD_RPC_CLIENT_ID;
}
