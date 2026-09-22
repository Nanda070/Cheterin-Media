"use client";

import Link from "next/link";
import { useState } from "react";
import {
  splitMentionSegments,
  truncateQuotePreview,
} from "@/lib/comments/mentions";

export type CommentQuote = {
  id: string;
  username: string;
  body: string;
  isSpoiler?: boolean;
};

function MentionText({ body }: { body: string }) {
  const parts = splitMentionSegments(body);
  return (
    <>
      {parts.map((p, i) =>
        p.type === "mention" ? (
          <Link
            key={`${p.value}-${i}`}
            href={`/u/${encodeURIComponent(p.value)}`}
            className="font-semibold text-[var(--accent)] hover:underline"
          >
            @{p.value}
          </Link>
        ) : (
          <span key={i}>{p.value}</span>
        ),
      )}
    </>
  );
}

function SpoilerWrap({ body }: { body: string }) {
  const [open, setOpen] = useState(false);
  if (open) {
    return (
      <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--muted-2)]">
        <MentionText body={body} />
      </p>
    );
  }
  return (
    <button
      type="button"
      className="mt-1 w-full rounded-xl border border-white/[.08] bg-white/[.03] px-3 py-3 text-left"
      onClick={() => setOpen(true)}
    >
      <span className="block blur-sm select-none whitespace-pre-wrap text-sm text-[var(--muted-2)]">
        <MentionText body={body} />
      </span>
      <span className="mt-2 block text-xs font-semibold text-[var(--accent)]">
        Спойлер — нажми, чтобы показать
      </span>
    </button>
  );
}

export function QuoteBlock({ quote }: { quote: CommentQuote }) {
  const preview = quote.isSpoiler
    ? "Спойлер (скрыто)"
    : truncateQuotePreview(quote.body);
  return (
    <div className="mb-2 rounded-lg border-l-2 border-[var(--accent)] bg-white/[.03] px-3 py-2">
      <p className="text-[11px] font-semibold text-[var(--accent)]">
        @{quote.username}
      </p>
      <p className="mt-0.5 line-clamp-3 text-xs text-[var(--muted)]">{preview}</p>
    </div>
  );
}

export function CommentBody({
  body,
  isSpoiler,
  quote,
}: {
  body: string;
  isSpoiler?: boolean;
  quote?: CommentQuote | null;
}) {
  return (
    <div>
      {quote ? <QuoteBlock quote={quote} /> : null}
      {isSpoiler ? (
        <SpoilerWrap body={body} />
      ) : (
        <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--muted-2)]">
          <MentionText body={body} />
        </p>
      )}
    </div>
  );
}
