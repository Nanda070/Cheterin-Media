import Link from "next/link";

export const metadata = {
  title: "API ChetMedia",
  description: "Публичный JSON API ChetMedia: ресурсы, ключи и лимиты",
};

const resources = [
  { path: "/api/public?resource=changelog", auth: "—", desc: "Что нового и последние записи changelog." },
  { path: "/api/public?resource=status", auth: "—", desc: "Статус сайта, мосты, техработы, последние инциденты." },
  { path: "/api/public?resource=fan", auth: "X-Api-Key", desc: "Проверка ключа и небольшой образец каталога." },
  {
    path: "/api/public?resource=catalog&limit=20&cursor=0",
    auth: "X-Api-Key",
    desc: "Каталог постранично: limit 1–100 (по умолчанию 20), cursor — смещение; nextCursor = null на последней странице.",
  },
];

export default function DevelopersPage() {
  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
      <header>
        <h1 className="text-3xl font-bold">API ChetMedia</h1>
        <p className="mt-2 text-[var(--muted)]">
          Только чтение, JSON. Каждый ответ содержит <code>apiVersion</code> (сейчас 1). CORS
          открыт для GET.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Ресурсы</h2>
        <ul className="space-y-3 text-sm">
          {resources.map((r) => (
            <li
              key={r.path}
              className="rounded-xl border border-white/[.07] bg-[var(--card)] px-4 py-3"
            >
              <code className="break-all">{r.path}</code>
              <div className="text-[var(--muted)]">Авторизация: {r.auth}</div>
              <div>{r.desc}</div>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2 text-sm">
        <h2 className="text-xl font-semibold">Ключ</h2>
        <p>
          Ключ вида <code>cm_…</code> создаётся в настройках аккаунта и показывается один раз (у
          нас хранится только хэш). Передавайте его в заголовке <code>X-Api-Key</code>; параметр{" "}
          <code>?key=</code> не поддерживается. Отозванные или истёкшие ключи отвечают{" "}
          <code>403</code> (<code>key_revoked</code> / <code>key_expired</code>). На аккаунт — до
          10 активных ключей.
        </p>
      </section>

      <section className="space-y-2 text-sm">
        <h2 className="text-xl font-semibold">Лимиты</h2>
        <p>
          120 запросов/мин на IP, для ключа — его лимит (по умолчанию 60/мин). При превышении:{" "}
          <code>429</code> с заголовками <code>Retry-After</code> и <code>X-RateLimit-*</code>.
        </p>
      </section>

      <section className="space-y-2 text-sm">
        <h2 className="text-xl font-semibold">Ошибки</h2>
        <pre className="overflow-x-auto rounded-xl border border-white/[.07] bg-[var(--card)] p-3">
          {`{ "error": "invalid_key", "apiVersion": 1 }`}
        </pre>
        <p>
          Коды: <code>bad_request</code> (400, с <code>issues</code>), <code>api_key_required</code>{" "}
          (401), <code>invalid_key</code> / <code>key_revoked</code> / <code>key_expired</code>{" "}
          (403), <code>rate_limited</code> (429).
        </p>
      </section>

      <p className="text-sm text-[var(--muted)]">
        <Link href="/status" className="text-[var(--accent)] hover:underline">
          Статус
        </Link>
        {" · "}
        <Link href="/" className="text-[var(--accent)] hover:underline">
          На главную
        </Link>
      </p>
    </main>
  );
}
