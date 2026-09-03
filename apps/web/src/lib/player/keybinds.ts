/** Default player hotkeys — mirrors watch-player hardcoded keys. */
export type PlayerKeyAction =
  | "play_pause"
  | "seek_back"
  | "seek_forward"
  | "fullscreen"
  | "mute"
  | "next_episode"
  | "prev_episode"
  | "skip_opening"
  | "volume_up"
  | "volume_down"
  | "rate_down"
  | "rate_up";

export type PlayerKeybinds = Partial<Record<PlayerKeyAction, string>>;

export const DEFAULT_PLAYER_KEYBINDS: Required<PlayerKeybinds> = {
  play_pause: "Space,k,K",
  seek_back: "j,J,ArrowLeft",
  seek_forward: "l,L,ArrowRight",
  fullscreen: "f,F",
  mute: "m,M",
  next_episode: "n,N",
  prev_episode: "p,P",
  skip_opening: "s,S",
  volume_up: "ArrowUp",
  volume_down: "ArrowDown",
  rate_down: "<,",
  rate_up: ">,.",
};

export function parsePlayerKeybinds(raw: string | null | undefined): PlayerKeybinds {
  if (!raw?.trim()) return { ...DEFAULT_PLAYER_KEYBINDS };
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return { ...DEFAULT_PLAYER_KEYBINDS };
    const out: PlayerKeybinds = { ...DEFAULT_PLAYER_KEYBINDS };
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (typeof val === "string" && val.trim()) out[k as PlayerKeyAction] = val.trim();
    }
    return out;
  } catch {
    return { ...DEFAULT_PLAYER_KEYBINDS };
  }
}

function keyTokens(spec: string): string[] {
  return spec
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Match keyboard event against a comma-separated bind spec. */
export function keybindMatches(e: KeyboardEvent, spec: string | undefined): boolean {
  if (!spec) return false;
  for (const tok of keyTokens(spec)) {
    if (tok === "Space" && e.code === "Space") return true;
    if (tok.startsWith("Arrow") && e.key === tok) return true;
    if (e.key === tok) return true;
  }
  return false;
}

export const KEYBIND_LABELS: Record<PlayerKeyAction, string> = {
  play_pause: "Пауза / play",
  seek_back: "Назад",
  seek_forward: "Вперёд",
  fullscreen: "Полный экран",
  mute: "Звук",
  next_episode: "След. серия",
  prev_episode: "Пред. серия",
  skip_opening: "Пропуск опенинга",
  volume_up: "Громче",
  volume_down: "Тише",
  rate_down: "Скорость −",
  rate_up: "Скорость +",
};
