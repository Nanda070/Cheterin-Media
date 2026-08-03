"use client";

import { useEffect, useId, useRef } from "react";

type ConfirmProps = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "ОК",
  cancelLabel = "Отмена",
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmProps) {
  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-sm rounded-2xl border border-white/[.08] bg-[var(--surface)] p-5 shadow-2xl"
      >
        <h2 id={titleId} className="text-lg font-semibold text-[var(--fg)]">
          {title}
        </h2>
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[var(--muted)]">
          {message}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            className="btn btn-ghost text-sm"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={
              danger
                ? "btn text-sm bg-[var(--danger)] text-black hover:opacity-90"
                : "btn btn-primary text-sm"
            }
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

type PromptProps = {
  open: boolean;
  title: string;
  message?: string;
  defaultValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: (value: string) => void;
  onCancel: () => void;
};

export function PromptDialog({
  open,
  title,
  message,
  defaultValue = "",
  confirmLabel = "Сохранить",
  cancelLabel = "Отмена",
  onConfirm,
  onCancel,
}: PromptProps) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-sm rounded-2xl border border-white/[.08] bg-[var(--surface)] p-5 shadow-2xl"
        onSubmit={(e) => {
          e.preventDefault();
          const v = inputRef.current?.value?.trim() || "";
          if (!v) return;
          onConfirm(v);
        }}
      >
        <h2 id={titleId} className="text-lg font-semibold text-[var(--fg)]">
          {title}
        </h2>
        {message ? (
          <p className="mt-2 text-sm text-[var(--muted)]">{message}</p>
        ) : null}
        <input
          ref={inputRef}
          className="input mt-3 w-full text-sm"
          defaultValue={defaultValue}
          maxLength={80}
        />
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn btn-ghost text-sm" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="submit" className="btn btn-primary text-sm">
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
