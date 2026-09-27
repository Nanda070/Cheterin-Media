"use client";

import { useSearchParams } from "next/navigation";
import "./tv-ime.css";

export function TvSearchForm({ defaultQuery }: { defaultQuery?: string }) {
  const searchParams = useSearchParams();
  const q = defaultQuery ?? searchParams.get("q") ?? "";

  return (
    <form className="tv-ime-panel space-y-5" action="/tv/search" method="get">
      <label className="block">
        <span className="tv-ime-label">Запрос</span>
        <input
          className="tv-ime-input"
          name="q"
          defaultValue={q}
          placeholder="Название, алиасы (jjk, aot…)"
          autoComplete="off"
          data-tv-focus
        />
      </label>
      <button type="submit" className="tv-ime-submit" data-tv-focus>
        Искать
      </button>
    </form>
  );
}
