"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export function FranchiseMap({ shikimoriId }: { shikimoriId: number }) {
  const [nodes, setNodes] = useState<
    Array<{ id: string; name: string; russian: string | null; season: string | null; slug: string }>
  >([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!shikimoriId) return;
    void fetch(`/api/franchise?id=${shikimoriId}`)
      .then(async (r) => {
        const d = (await r.json()) as {
          nodes?: typeof nodes;
          error?: string;
        };
        if (!r.ok) throw new Error(d.error || "fail");
        setNodes(d.nodes || []);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Ошибка"));
  }, [shikimoriId]);

  if (error) {
    return <p className="text-sm text-[var(--muted)]">Карта франшизы недоступна</p>;
  }
  if (!nodes.length) return null;

  return (
    <section className="mt-6 space-y-2">
      <h2 className="text-lg font-semibold">Карта франшизы</h2>
      <ol className="flex flex-wrap gap-2">
        {nodes.map((n) => (
          <li key={n.id}>
            <Link
              href={`/anime/${n.slug}`}
              className="inline-block rounded-lg border border-white/10 px-2 py-1 text-sm hover:border-[var(--accent)]/50"
            >
              {n.russian || n.name}
              {n.season ? (
                <span className="ml-1 text-[var(--muted)]">· {n.season}</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
