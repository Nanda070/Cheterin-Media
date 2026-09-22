"use client";

import { useEffect, useState } from "react";
import { hasAnyCookieConsent } from "@/lib/cookies/consent";
import { LEGAL_DOC_VERSION, legalAckCookieName } from "@/lib/legal/version";

function readAck(): boolean {
  try {
    return document.cookie.split(";").some((c) => c.trim().startsWith(`${legalAckCookieName()}=`));
  } catch {
    return true;
  }
}

export function LegalAckBanner() {
  const [show, setShow] = useState(false);
  /** Cookie consent takes the bottom slot first; ack waits until consent is stored. */
  const [cookieReady, setCookieReady] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setCookieReady(hasAnyCookieConsent());
      setShow(!readAck() && hasAnyCookieConsent());
    };
    refresh();
    window.addEventListener("chetmedia:cookie-consent", refresh);
    return () => window.removeEventListener("chetmedia:cookie-consent", refresh);
  }, []);

  if (!show || !cookieReady) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-[70] px-3 md:bottom-4">
      <div className="pointer-events-auto mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[.1] bg-[#121212]/95 px-4 py-3 text-sm shadow-xl backdrop-blur">
        <p className="text-[var(--muted)]">
          Обновлены{" "}
          <a href="/legal/terms" className="text-[var(--accent)] hover:underline">
            условия
          </a>
          ,{" "}
          <a href="/legal/privacy" className="text-[var(--accent)] hover:underline">
            политика
          </a>
          ,{" "}
          <a href="/legal/cookies" className="text-[var(--accent)] hover:underline">
            cookies
          </a>{" "}
          и{" "}
          <a href="/legal/community" className="text-[var(--accent)] hover:underline">
            правила
          </a>{" "}
          (v{LEGAL_DOC_VERSION}).
        </p>
        <button
          type="button"
          className="btn btn-primary !rounded-xl !px-3 !py-1.5 text-xs"
          onClick={() => {
            document.cookie = `${legalAckCookieName()}=1;path=/;max-age=${60 * 60 * 24 * 400};samesite=lax`;
            setShow(false);
          }}
        >
          Понятно
        </button>
      </div>
    </div>
  );
}
