import { isTeam404Member } from "@/lib/auth/team";

import { seasonBadgeMeta } from "@/lib/season-pass";

export type ProfileBadge = {
  id: string;
  label: string;
  rare?: boolean;
  description: string;
};

export type BadgeUserInput = {
  id: string;
  role: string;
  email?: string | null;
  username?: string | null;
  /** Effective Val Qauym flags (already gated by VALQAUYM_ENABLED) + owner toggle. */
  valqauym?: { member: boolean; admin: boolean; show: boolean };
};

export type BadgeStatsInput = {
  currentStreak: number;
  completedCount: number;
  watchingCount: number;
  /** Multi-title franchise groups (groupedCount >= 2). */
  completedFranchiseCount: number;
  hasDropNightCreated: boolean;
  /** Season pass badge ids earned this season. */
  seasonBadgeIds?: string[];
};

const CAP = 8;

/** All badge definitions; earned set is filtered in computeProfileBadges. */
const DEFS: Record<
  string,
  Omit<ProfileBadge, "id"> & { id: string }
> = {
  admin: {
    id: "admin",
    label: "Администратор",
    rare: true,
    description: "Роль администратора ChetMedia",
  },
  moderator: {
    id: "moderator",
    label: "Модератор",
    rare: true,
    description: "Роль модератора ChetMedia",
  },
  valqauym_member: {
    id: "valqauym_member",
    label: "VALQAUYM × Chetmedia",
    rare: true,
    description: "Участник сервера Val Qauym",
  },
  valqauym_admin: {
    id: "valqauym_admin",
    label: "ValQauym Admin",
    rare: true,
    description: "Админ сервера Val Qauym",
  },
  team404: {
    id: "team404",
    label: "Команда 404",
    rare: true,
    description: "Участник команды 404",
  },
  streak_7: {
    id: "streak_7",
    label: "Серия 7 дней",
    description: "7 дней просмотра подряд",
  },
  streak_30: {
    id: "streak_30",
    label: "Серия 30 дней",
    rare: true,
    description: "30 дней просмотра подряд",
  },
  completed_10: {
    id: "completed_10",
    label: "10+ просмотрено",
    description: "10 и более тайтлов в «Просмотрено»",
  },
  completed_50: {
    id: "completed_50",
    label: "50+ просмотрено",
    description: "50 и более тайтлов в «Просмотрено»",
  },
  completed_100: {
    id: "completed_100",
    label: "100+ просмотрено",
    rare: true,
    description: "100 и более тайтлов в «Просмотрено»",
  },
  watching_active: {
    id: "watching_active",
    label: "Сейчас смотрит",
    description: "Есть хотя бы один тайтл в «Смотрю»",
  },
  franchise_collector: {
    id: "franchise_collector",
    label: "Коллекционер франшиз",
    rare: true,
    description: "3 и более завершённых франшизы (несколько сезонов)",
  },
  drop_fan: {
    id: "drop_fan",
    label: "Drop Night",
    rare: true,
    description: "Создал Drop Night",
  },
};

export function computeProfileBadges(
  user: BadgeUserInput,
  stats: BadgeStatsInput,
): ProfileBadge[] {
  const out: ProfileBadge[] = [];

  if (user.role === "admin") out.push(DEFS.admin);
  if (user.role === "moderator") out.push(DEFS.moderator);
  if (isTeam404Member(user)) out.push(DEFS.team404);
  if (user.valqauym?.show && user.valqauym.member) {
    out.push(DEFS.valqauym_member);
    if (user.valqauym.admin) out.push(DEFS.valqauym_admin);
  }

  if (stats.currentStreak >= 7) out.push(DEFS.streak_7);
  if (stats.currentStreak >= 30) out.push(DEFS.streak_30);

  if (stats.completedCount >= 10) out.push(DEFS.completed_10);
  if (stats.completedCount >= 50) out.push(DEFS.completed_50);
  if (stats.completedCount >= 100) out.push(DEFS.completed_100);

  if (stats.watchingCount >= 1) out.push(DEFS.watching_active);

  if (stats.completedFranchiseCount >= 3) out.push(DEFS.franchise_collector);

  if (stats.hasDropNightCreated) out.push(DEFS.drop_fan);

  const seasonMeta = new Map(seasonBadgeMeta().map((b) => [b.id, b]));
  for (const id of stats.seasonBadgeIds || []) {
    const meta = seasonMeta.get(id);
    if (meta && !out.some((b) => b.id === id)) {
      out.push({
        id,
        label: meta.label,
        rare: id === "season_legend",
        description: `Сезонный пропуск · ${meta.label}`,
      });
    }
  }

  return out;
}

function parseShowcaseIds(raw: string | null | undefined): string[] | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    const ids = parsed.filter((x): x is string => typeof x === "string" && x.length > 0);
    return ids.length ? ids : null;
  } catch {
    return null;
  }
}

/** Showcase order first (intersect earned); otherwise all earned, capped. */
export function resolveShowcaseBadges(
  earned: ProfileBadge[],
  showcaseJson: string | null | undefined,
): ProfileBadge[] {
  const byId = new Map(earned.map((b) => [b.id, b]));
  const preferred = parseShowcaseIds(showcaseJson);
  if (preferred) {
    const picked: ProfileBadge[] = [];
    for (const id of preferred) {
      const b = byId.get(id);
      if (b) picked.push(b);
      if (picked.length >= CAP) break;
    }
    if (picked.length) return picked;
  }
  return earned.slice(0, CAP);
}
