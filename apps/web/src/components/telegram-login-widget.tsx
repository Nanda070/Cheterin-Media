"use client";

import { useEffect, useRef } from "react";

export function TelegramLoginWidget({
  botUsername,
  callbackUrl,
}: {
  botUsername: string;
  callbackUrl: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const script = document.createElement("script");
    script.async = true;
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.setAttribute("data-telegram-login", botUsername);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "10");
    script.setAttribute("data-auth-url", callbackUrl);
    script.setAttribute("data-request-access", "write");
    container.replaceChildren(script);

    return () => container.replaceChildren();
  }, [botUsername, callbackUrl]);

  return <div ref={containerRef} className="flex justify-center" />;
}
