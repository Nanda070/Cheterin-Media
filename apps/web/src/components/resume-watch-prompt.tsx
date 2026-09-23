"use client";

import { useEffect } from "react";
import {
  formatResumeEpisodeLine,
  formatResumeTime,
  type ResumeOffer,
} from "@/lib/watch/resume";

export function ResumeWatchPrompt({
  offer,
  onContinue,
  onDismiss,
}: {
  offer: ResumeOffer;
  onContinue: () => void;
  onDismiss: () => void;
}) {
  const voice = (offer.voice || "").trim();

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onDismiss();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onDismiss]);

  return (
    <div
      className="cm-resume"
      role="dialog"
      aria-modal="true"
      aria-label="Продолжить просмотр"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        // Tap dimmed backdrop (not the card) dismisses without seeking.
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div className="cm-resume-card">
        <button
          type="button"
          className="cm-resume-close"
          aria-label="Закрыть"
          onClick={onDismiss}
        >
          ×
        </button>
        <p className="cm-resume-title">
          Вы остановились на: {formatResumeEpisodeLine(offer.episode)}
        </p>
        <p className="cm-resume-meta">
          Время: {formatResumeTime(offer.seconds)}
          {voice ? `, Озвучка: ${voice}` : ""}
        </p>
        <div className="cm-resume-actions">
          <button type="button" className="cm-resume-btn" onClick={onContinue}>
            Продолжить просмотр
          </button>
          <button
            type="button"
            className="cm-resume-dismiss"
            onClick={onDismiss}
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
