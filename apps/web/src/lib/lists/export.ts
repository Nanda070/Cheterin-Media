import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { userCategories, userCategoryItems, userLists, users } from "@/lib/db/schema";
import { DEFAULT_LIST_LABELS, DEFAULT_LIST_STATUSES } from "@/lib/lists/defaults";

export type ListExportItem = {
  shikimoriId: number;
  slug: string;
  title: string;
  poster: string | null;
  status: string;
  score: number | null;
  episodesWatched: number;
  updatedAt: string;
  createdAt: string;
};

export type CategoryExport = {
  name: string;
  slug: string;
  isPublic: boolean;
  items: Array<{
    shikimoriId: number;
    slug: string;
    title: string;
    poster: string | null;
    createdAt: string;
  }>;
};

export type ListsExportPayload = {
  exportedAt: string;
  username: string;
  statuses: Record<string, ListExportItem[]>;
  categories: CategoryExport[];
};

function iso(d: Date) {
  return d.toISOString();
}

export function buildListsExport(userId: string): ListsExportPayload | null {
  const db = getDb();
  const user = db.select().from(users).where(eq(users.id, userId)).get();
  if (!user) return null;

  const lists = db
    .select()
    .from(userLists)
    .where(eq(userLists.userId, userId))
    .all()
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

  const statuses: Record<string, ListExportItem[]> = {};
  for (const status of DEFAULT_LIST_STATUSES) {
    statuses[status] = [];
  }

  for (const row of lists) {
    const item: ListExportItem = {
      shikimoriId: row.shikimoriId,
      slug: row.slug,
      title: row.title,
      poster: row.poster,
      status: row.status,
      score: row.score,
      episodesWatched: row.episodesWatched,
      updatedAt: iso(row.updatedAt),
      createdAt: iso(row.createdAt),
    };
    if (!statuses[row.status]) statuses[row.status] = [];
    statuses[row.status].push(item);
  }

  const cats = db
    .select()
    .from(userCategories)
    .where(eq(userCategories.userId, userId))
    .all()
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

  const categories: CategoryExport[] = cats.map((cat) => {
    const items = db
      .select()
      .from(userCategoryItems)
      .where(eq(userCategoryItems.categoryId, cat.id))
      .all()
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((item) => ({
        shikimoriId: item.shikimoriId,
        slug: item.slug,
        title: item.title,
        poster: item.poster,
        createdAt: iso(item.createdAt),
      }));
    return {
      name: cat.name,
      slug: cat.slug,
      isPublic: cat.isPublic,
      items,
    };
  });

  return {
    exportedAt: new Date().toISOString(),
    username: user.username,
    statuses,
    categories,
  };
}

function csvEscape(value: string | number | boolean | null | undefined) {
  if (value === null || value === undefined) return "";
  const s = String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Flat CSV: default statuses + custom category rows. */
export function listsExportToCsv(payload: ListsExportPayload): string {
  const header = [
    "type",
    "list",
    "listLabel",
    "isPublic",
    "shikimoriId",
    "slug",
    "title",
    "status",
    "score",
    "episodesWatched",
    "poster",
    "updatedAt",
    "createdAt",
  ];

  const rows: string[] = [header.join(",")];

  for (const status of Object.keys(payload.statuses)) {
    const label =
      status in DEFAULT_LIST_LABELS
        ? DEFAULT_LIST_LABELS[status as keyof typeof DEFAULT_LIST_LABELS]
        : status;
    for (const item of payload.statuses[status]) {
      rows.push(
        [
          "status",
          status,
          label,
          "",
          item.shikimoriId,
          item.slug,
          item.title,
          item.status,
          item.score ?? "",
          item.episodesWatched,
          item.poster ?? "",
          item.updatedAt,
          item.createdAt,
        ]
          .map(csvEscape)
          .join(","),
      );
    }
  }

  for (const cat of payload.categories) {
    for (const item of cat.items) {
      rows.push(
        [
          "category",
          cat.slug,
          cat.name,
          cat.isPublic ? "true" : "false",
          item.shikimoriId,
          item.slug,
          item.title,
          "",
          "",
          "",
          item.poster ?? "",
          "",
          item.createdAt,
        ]
          .map(csvEscape)
          .join(","),
      );
    }
  }

  return `${rows.join("\n")}\n`;
}
