"use client";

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
  return (
    <div className="cm-resume" role="dialog" aria-label="Продолжить просмотр">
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
        <span className="cm-resume-caret" aria-hidden />
      </div>
      <button type="button" className="cm-resume-btn" onClick={onContinue}>
        Продолжить просмотр
      </button>
    </div>
  );
}
