"use client";

import { useMemo } from "react";
import { SourceTrustBadge } from "@/components/source-trust-badge";
import type { ProviderTrust } from "@/lib/watch/source-trust-shared";
import { trustLevelLabel } from "@/lib/watch/source-trust-shared";
import type { WatchSource } from "@/lib/watch/sources";

const PROVIDER_LABEL: Record<string, string> = {
  anilibria: "AniLibria",
  alloha: "Alloha",
  collaps: "Collaps",
  kodik: "Kodik",
  animevost: "AnimeVost",
};

function voiceOf(s: WatchSource): string {
  return (s.voiceLabel || s.translation || "").trim() || "—";
}

function sourceCaption(s: WatchSource): string {
  const voice = voiceOf(s);
  const q = s.quality ? `${s.quality}p` : "";
  const parts = [PROVIDER_LABEL[s.provider] || s.provider, voice !== "—" ? voice : "", q].filter(
    Boolean,
  );
  return parts.join(" · ");
}

export type SourceCompareBarProps = {
  sources: WatchSource[];
  activeIndex: number;
  compareBIndex: number | null;
  compareMode: boolean;
  trustByProvider: Map<string, ProviderTrust>;
  onToggleCompare: () => void;
  onPickB: (idx: number) => void;
  onFlip: () => void;
  onFocusPane: (pane: "a" | "b") => void;
  audioFocus: "a" | "b";
};

/**
 * A|B voice/quality compare: pick a second source, flip with shared timecode,
 * optional side-by-side panes (wired by parent player).
 */
export function SourceCompareBar({
  sources,
  activeIndex,
  compareBIndex,
  compareMode,
  trustByProvider,
  onToggleCompare,
  onPickB,
  onFlip,
  onFocusPane,
  audioFocus,
}: SourceCompareBarProps) {
  const candidates = useMemo(() => {
    return sources
      .map((s, i) => ({ s, i }))
      .filter(({ i }) => i !== activeIndex);
  }, [sources, activeIndex]);

  const sourceA = sources[activeIndex];
  const sourceB =
    compareBIndex != null && compareBIndex >= 0 ? sources[compareBIndex] : null;

  if (candidates.length < 1 || !sourceA) return null;

  return (
    <div className="cm-compare-bar page-wrap mt-2 mb-1">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={`rounded-md px-2.5 py-1 text-xs transition-colors ${
            compareMode
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : "text-[var(--muted)] hover:bg-white/5 hover:text-[var(--fg)]"
          }`}
          aria-pressed={compareMode}
          onClick={onToggleCompare}
        >
          Сравнить A|B
        </button>
        {compareMode ? (
          <>
            <label className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
              B
              <select
                className="max-w-[14rem] rounded-md border border-white/10 bg-transparent px-1.5 py-1 text-[var(--fg)]"
                value={compareBIndex ?? ""}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n)) onPickB(n);
                }}
              >
                <option value="" disabled>
                  Выбери источник
                </option>
                {candidates.map(({ s, i }) => (
                  <option key={`${s.provider}-${i}`} value={i}>
                    {sourceCaption(s)}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="rounded-md px-2.5 py-1 text-xs text-[var(--muted)] hover:bg-white/5 hover:text-[var(--fg)]"
              disabled={compareBIndex == null}
              onClick={onFlip}
              title="Поменять A↔B, таймкод сохранится"
            >
              A↔B
            </button>
            {sourceB && !isIframeish(sourceA) && !isIframeish(sourceB) ? (
              <span className="flex gap-1">
                <button
                  type="button"
                  className={`rounded-md px-2 py-1 text-[10px] ${
                    audioFocus === "a"
                      ? "bg-white/10 text-[var(--fg)]"
                      : "text-[var(--muted)] hover:bg-white/5"
                  }`}
                  onClick={() => onFocusPane("a")}
                >
                  Звук A
                </button>
                <button
                  type="button"
                  className={`rounded-md px-2 py-1 text-[10px] ${
                    audioFocus === "b"
                      ? "bg-white/10 text-[var(--fg)]"
                      : "text-[var(--muted)] hover:bg-white/5"
                  }`}
                  onClick={() => onFocusPane("b")}
                >
                  Звук B
                </button>
              </span>
            ) : null}
          </>
        ) : null}
      </div>

      {compareMode && sourceA ? (
        <div className="cm-compare-cards mt-2 grid gap-2 sm:grid-cols-2">
          <CompareCard
            slot="A"
            source={sourceA}
            trust={trustByProvider.get(sourceA.provider)}
            activeAudio={audioFocus === "a"}
          />
          {sourceB ? (
            <CompareCard
              slot="B"
              source={sourceB}
              trust={trustByProvider.get(sourceB.provider)}
              activeAudio={audioFocus === "b"}
            />
          ) : (
            <div className="rounded-lg border border-dashed border-white/10 px-3 py-2 text-xs text-[var(--muted)]">
              Выбери второй источник (озвучка / качество), чтобы сравнить рядом.
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

function isIframeish(s: WatchSource) {
  return s.type === "iframe" || /\.html?(?:\?|$)/i.test(s.hlsUrl || "");
}

function CompareCard({
  slot,
  source,
  trust,
  activeAudio,
}: {
  slot: "A" | "B";
  source: WatchSource;
  trust?: ProviderTrust;
  activeAudio: boolean;
}) {
  return (
    <div
      className={`rounded-lg border px-3 py-2 text-xs ${
        activeAudio ? "border-[var(--accent)]/40 bg-[var(--accent-soft)]/30" : "border-white/10"
      }`}
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="font-medium text-[var(--fg)]">{slot}</span>
        {trust ? (
          <SourceTrustBadge level={trust.level} uptime={trust.uptime} />
        ) : (
          <SourceTrustBadge level="unknown" />
        )}
      </div>
      <p className="text-[var(--fg)]">
        {PROVIDER_LABEL[source.provider] || source.provider}
      </p>
      <p className="mt-0.5 text-[var(--muted)]">
        Озвучка: {voiceOf(source)}
        {source.quality ? ` · ${source.quality}p` : ""}
      </p>
      {trust ? (
        <p className="mt-0.5 text-[10px] text-[var(--muted)]">
          {trustLevelLabel(trust.level)}
          {trust.samples >= 5 ? ` · ${trust.uptime}% · ${trust.samples} проб` : ""}
          {trust.avgLatencyMs != null ? ` · ~${trust.avgLatencyMs} мс` : ""}
        </p>
      ) : null}
    </div>
  );
}

/** Hint used when ranking providers for «Авто»-style pick. */
export function providerTrustHint(
  provider: string,
  trustByProvider: Map<string, ProviderTrust>,
): ProviderTrust | undefined {
  return trustByProvider.get(provider);
}
