export type GuestProgress = {
  shikimoriId: number;
  slug: string;
  title: string;
  episode: number;
  seconds: number;
  poster?: string;
  /** Last selected dub / озвучка label when known. */
  voice?: string;
  updatedAt: number;
};

export type GuestPrefs = {
  preferredProvider?: "anilibria";
  preferredQuality?: number;
  displayName?: string;
  /** Collapse franchise seasons in search/top (mirrors user.searchFranchiseCollapse). */
  searchFranchiseCollapse?: boolean;
};

const PROGRESS_KEY = "chetmedia.guest.progress";
const PREFS_KEY = "chetmedia.guest.prefs";

function canUseStorage() {
  return typeof window !== "undefined";
}

export function getGuestProgress(): GuestProgress[] {
  if (!canUseStorage()) return [];
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    return raw ? (JSON.parse(raw) as GuestProgress[]) : [];
  } catch {
    return [];
  }
}

export function upsertGuestProgress(entry: GuestProgress) {
  if (!canUseStorage()) return;
  const list = getGuestProgress().filter((x) => x.shikimoriId !== entry.shikimoriId);
  list.unshift(entry);
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(list.slice(0, 40)));
}

export function removeGuestProgress(shikimoriId: number) {
  if (!canUseStorage()) return;
  const list = getGuestProgress().filter((x) => x.shikimoriId !== shikimoriId);
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(list));
}

export function getGuestPrefs(): GuestPrefs {
  if (!canUseStorage()) return {};
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? (JSON.parse(raw) as GuestPrefs) : {};
  } catch {
    return {};
  }
}

export function setGuestPrefs(prefs: GuestPrefs) {
  if (!canUseStorage()) return;
  localStorage.setItem(PREFS_KEY, JSON.stringify({ ...getGuestPrefs(), ...prefs }));
}

export function clearGuestData() {
  if (!canUseStorage()) return;
  localStorage.removeItem(PROGRESS_KEY);
  localStorage.removeItem(PREFS_KEY);
}
