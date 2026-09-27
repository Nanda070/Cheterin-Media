"use client";

import { useEffect, useState, useTransition } from "react";

type JobRow = {
  id: string;
  type: string;
  status: string;
  createdAt: string;
  finishedAt?: string | null;
  error?: string | null;
};

const JOB_LABELS: Record<string, string> = {
  catalog_refresh: "Обновление каталога",
  catalog_warmup: "Прогрев каталога",
  resolve_warmup: "Прогрев источников",
};

function jobLabel(type: string) {
  return JOB_LABELS[type] || type.replaceAll("_", " ");
}

export function AdminCachePanel() {
  const [pending, startTransition] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [failedJobs, setFailedJobs] = useState<JobRow[]>([]);

  function loadJobs() {
    void fetch("/api/admin/jobs")
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data: { jobs?: JobRow[]; items?: JobRow[] } | null) => {
        if (data?.jobs) setJobs(data.jobs);
        else if (data?.items) setJobs(data.items);
      })
      .catch(() => undefined);
    void fetch("/api/admin/jobs?status=failed")
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data: { jobs?: JobRow[] } | null) => {
        if (data?.jobs) setFailedJobs(data.jobs);
      })
      .catch(() => undefined);
  }

  useEffect(() => {
    loadJobs();
  }, []);

  function run(action: "refresh_catalog" | "warm_ongoing") {
    setMsg(null);
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/admin/cache", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
          message?: string;
          catalogTotal?: number;
          ongoingCount?: number;
        };
        if (!res.ok) {
          setError(data.error || "Ошибка");
          return;
        }
        setMsg(
          data.message ||
            (action === "refresh_catalog"
              ? `Каталог обновлён · ${data.catalogTotal ?? "?"} тайтлов`
              : `Онгоинги прогреты · ${data.ongoingCount ?? "?"} шт`),
        );
        loadJobs();
      } catch {
        setError("Сеть недоступна");
      }
    });
  }

  function retryFailed(id: string) {
    setMsg(null);
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/admin/jobs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "retry", id }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setError(data.error || "Не удалось перезапустить задачу");
          return;
        }
        setMsg("Задача снова в очереди");
        loadJobs();
      } catch {
        setError("Сеть недоступна");
      }
    });
  }

  function enqueue(type: "catalog_refresh" | "catalog_warmup" | "resolve_warmup") {
    setMsg(null);
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/admin/jobs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          setError(data.error || "Не удалось поставить задачу");
          return;
        }
        setMsg(`Задача «${jobLabel(type)}» поставлена в очередь`);
        loadJobs();
      } catch {
        setError("Сеть недоступна");
      }
    });
  }

  return (
    <section className="mt-8 rounded-2xl border border-white/[.08] bg-[#0e0e0e] p-5">
      <h2 className="font-logo text-xl font-bold">Кэш / прогрев / jobs</h2>
      <p className="mt-1 text-sm text-white/45">
        Сброс unified-каталога, прогрев онгоингов и фоновые задачи.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-primary !rounded-xl text-sm"
          disabled={pending}
          onClick={() => run("refresh_catalog")}
        >
          Сбросить каталог
        </button>
        <button
          type="button"
          className="btn btn-ghost !rounded-xl text-sm"
          disabled={pending}
          onClick={() => run("warm_ongoing")}
        >
          Прогреть онгоинги
        </button>
        <button
          type="button"
          className="btn btn-ghost !rounded-xl text-sm"
          disabled={pending}
          onClick={() => enqueue("catalog_refresh")}
        >
          Обновить каталог
        </button>
        <button
          type="button"
          className="btn btn-ghost !rounded-xl text-sm"
          disabled={pending}
          onClick={() => enqueue("catalog_warmup")}
        >
          Прогреть каталог
        </button>
        <button
          type="button"
          className="btn btn-ghost !rounded-xl text-sm"
          disabled={pending}
          onClick={() => enqueue("resolve_warmup")}
        >
          Прогреть источники
        </button>
      </div>
      {msg ? <p className="mt-3 text-sm text-[var(--success)]">{msg}</p> : null}
      {error ? <p className="mt-3 text-sm text-red-400">{error}</p> : null}

      {failedJobs.length ? (
        <div className="mt-5 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-400/90">
            Сбойные задачи (DLQ)
          </p>
          {failedJobs.slice(0, 12).map((job) => (
            <div
              key={job.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/20 bg-red-500/[.06] px-3 py-2 text-sm"
            >
              <span className="min-w-0 flex-1">
                {jobLabel(job.type)}
                {job.error ? (
                  <span className="mt-0.5 block truncate text-xs text-red-300/80">{job.error}</span>
                ) : null}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-xs text-[var(--muted)]">
                  {(job.finishedAt ? new Date(job.finishedAt) : new Date(job.createdAt)).toLocaleString(
                    "ru-RU",
                  )}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost !rounded-lg !px-2 !py-1 text-xs"
                  disabled={pending}
                  onClick={() => retryFailed(job.id)}
                >
                  Retry
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {jobs.length ? (
        <div className="mt-5 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
            Последние задачи
          </p>
          {jobs.slice(0, 8).map((job) => (
            <div
              key={job.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/[.03] px-3 py-2 text-sm"
            >
              <span>
                {jobLabel(job.type)} · <span className="text-[var(--muted)]">{job.status}</span>
              </span>
              <span className="text-xs text-[var(--muted)]">
                {new Date(job.createdAt).toLocaleString("ru-RU")}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
