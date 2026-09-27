"use client";

import { useCallback, useEffect, useState } from "react";

export function AdminMegaPanel() {
  const [sla, setSla] = useState<
    Array<{ provider: string; uptime: number; samples: number; avgLatencyMs: number | null }>
  >([]);
  const [maint, setMaint] = useState(false);
  const [maintMsg, setMaintMsg] = useState("");
  const [ab, setAb] = useState<
    Array<{ id: string; impressions: number; plays: number; conversion: number }>
  >([]);
  const [dry, setDry] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [s, m, a, d] = await Promise.all([
        fetch("/api/admin/mega?kind=sla").then((r) => r.json()),
        fetch("/api/admin/mega?kind=maintenance").then((r) => r.json()),
        fetch("/api/admin/mega?kind=ab").then((r) => r.json()),
        fetch("/api/admin/mega?kind=cron_dry_run").then((r) => r.json()),
      ]);
      setSla(s.providers || []);
      setMaint(Boolean(m.enabled));
      setMaintMsg(m.message || "");
      setAb(a.variants || []);
      setDry((d.wouldEnqueue || []).join(", "));
    } catch {
      setError("Не удалось загрузить mega-ops");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  return (
    <section className="mt-6 space-y-6">
      <h2 className="text-lg font-semibold">Mega ops</h2>
      {error ? <p className="text-sm text-[var(--danger)]">{error}</p> : null}

      <div className="rounded-xl border border-white/10 p-4 space-y-2">
        <h3 className="font-medium">Maintenance</h3>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={maint}
            onChange={async (e) => {
              const next = e.target.checked;
              setMaint(next);
              setError(null);
              try {
                const res = await fetch("/api/admin/mega", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "maintenance",
                    enabled: next,
                    message: maintMsg,
                  }),
                });
                if (!res.ok) {
                  setMaint(!next);
                  setError("Не удалось переключить maintenance");
                }
              } catch {
                setMaint(!next);
                setError("Не удалось переключить maintenance");
              }
            }}
          />
          Режим обслуживания
        </label>
        <input
          className="w-full rounded-lg border border-white/10 bg-transparent px-2 py-1 text-sm"
          placeholder="Сообщение на сплэше"
          value={maintMsg}
          onChange={(e) => setMaintMsg(e.target.value)}
        />
      </div>

      <div className="rounded-xl border border-white/10 p-4">
        <h3 className="font-medium">Provider SLA 7д</h3>
        <ul className="mt-2 space-y-1 text-sm">
          {sla.map((p) => (
            <li key={p.provider}>
              {p.provider}: {p.uptime}% · {p.samples} проб · avg{" "}
              {p.avgLatencyMs ?? "—"} мс
            </li>
          ))}
          {!sla.length ? (
            <li className="text-[var(--muted)]">Пока нет семплов</li>
          ) : null}
        </ul>
      </div>

      <div className="rounded-xl border border-white/10 p-4">
        <h3 className="font-medium">A/B play conversion</h3>
        <ul className="mt-2 text-sm space-y-1">
          {ab.map((v) => (
            <li key={v.id}>
              {v.id}: {v.plays}/{v.impressions} = {v.conversion}%
            </li>
          ))}
          {!ab.length ? <li className="text-[var(--muted)]">Нет данных</li> : null}
        </ul>
      </div>

      <div className="rounded-xl border border-white/10 p-4 text-sm">
        <h3 className="font-medium">Cron dry-run</h3>
        <p className="mt-1 text-[var(--muted)]">{dry || "—"}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-lg border border-white/10 px-3 py-1.5"
            onClick={async () => {
              await fetch("/api/admin/mega", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "snapshot_remember", label: "manual" }),
              });
              await load();
            }}
          >
            Сохранить snapshot
          </button>
          <button
            type="button"
            className="rounded-lg border border-white/10 px-3 py-1.5"
            onClick={async () => {
              await fetch("/api/admin/mega", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "white_label_upsert",
                  slug: "uni-club",
                  name: "Uni Anime Club",
                  primaryColor: "#3b82f6",
                }),
              });
            }}
          >
            White-label stub
          </button>
        </div>
      </div>
    </section>
  );
}
