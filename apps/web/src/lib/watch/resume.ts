import { getGuestProgress, type GuestProgress } from "@/lib/guest/storage";
import { getPlayerVoice } from "@/lib/player/prefs";

export type ResumeOffer = {
  shikimoriId: number;
  slug: string;
  title: string;
  episode: number;
  seconds: number;
  voice?: string | null;
};

const PENDING_KEY = "chetmedia.resume.pending";
const DISMISS_KEY = "chetmedia.resume.dismissed";

/** Minimum position (seconds) to offer resume on the same episode. */
export const RESUME_MIN_SECONDS = 20;

export function resumeFingerprint(offer: Pick<ResumeOffer, "episode" | "seconds">) {
  return `${offer.episode}:${Math.floor(offer.seconds)}`;
}

export function formatResumeTime(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function formatResumeEpisodeLine(episode: number) {
  // Flat catalogs — no reliable season index.
  return `${episode} серия`;
}

function canUseSession() {
  return typeof window !== "undefined" && typeof sessionStorage !== "undefined";
}

export function setPendingResume(offer: ResumeOffer) {
  if (!canUseSession()) return;
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify(offer));
  } catch {
    /* ignore */
  }
}

export function takePendingResume(shikimoriId: number): ResumeOffer | null {
  if (!canUseSession()) return null;
  try {
    const raw = sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ResumeOffer;
    if (Number(parsed.shikimoriId) !== Number(shikimoriId)) return null;
    sessionStorage.removeItem(PENDING_KEY);
    return parsed;
  } catch {
    return null;
  }
}

export function dismissResumeOffer(shikimoriId: number, fingerprint: string) {
  if (!canUseSession()) return;
  try {
    sessionStorage.setItem(`${DISMISS_KEY}.${shikimoriId}`, fingerprint);
  } catch {
    /* ignore */
  }
}

export function isResumeDismissed(shikimoriId: number, fingerprint: string) {
  if (!canUseSession()) return false;
  try {
    return sessionStorage.getItem(`${DISMISS_KEY}.${shikimoriId}`) === fingerprint;
  } catch {
    return false;
  }
}

export function shouldOfferResume(
  saved: ResumeOffer,
  currentEpisode: number,
): boolean {
  if (!saved.episode || saved.episode < 1) return false;
  if (saved.episode !== currentEpisode) return true;
  return saved.seconds >= RESUME_MIN_SECONDS;
}

export function guestProgressToOffer(item: GuestProgress): ResumeOffer {
  return {
    shikimoriId: item.shikimoriId,
    slug: item.slug,
    title: item.title,
    episode: item.episode,
    seconds: item.seconds || 0,
    voice: item.voice || getPlayerVoice(),
  };
}

/** Prefer newer of guest localStorage vs account API row. */
export function pickResumeOffer(
  shikimoriId: number,
  guest: GuestProgress | undefined,
  api: {
    shikimoriId: number;
    slug: string;
    title: string;
    episode: number;
    seconds?: number;
    updatedAt?: string | number | Date;
    voice?: string | null;
  } | null,
): ResumeOffer | null {
  // Never offer resume from another title's progress row.
  const sameTitle = (id: unknown) => Number(id) === Number(shikimoriId);
  if (guest && !sameTitle(guest.shikimoriId)) guest = undefined;
  if (api && !sameTitle(api.shikimoriId)) api = null;
  const g = guest ? guestProgressToOffer(guest) : null;
  const a = api
    ? {
        shikimoriId: api.shikimoriId,
        slug: api.slug,
        title: api.title,
        episode: api.episode,
        seconds: api.seconds || 0,
        voice: api.voice || getPlayerVoice(),
      }
    : null;
  if (!g && !a) return null;
  if (!g) return a;
  if (!a) return g;
  const gAt = guest?.updatedAt || 0;
  const aAt =
    api?.updatedAt != null
      ? new Date(api.updatedAt).getTime() || 0
      : 0;
  return aAt >= gAt ? a : g;
}

export function findGuestProgressForAnime(shikimoriId: number) {
  return getGuestProgress().find((x) => x.shikimoriId === shikimoriId);
}
