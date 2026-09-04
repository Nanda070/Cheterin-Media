import type { ButtonHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";

/** Shared surface for every settings panel card. */
export const SETTINGS_CARD =
  "rounded-2xl border border-white/[.07] bg-white/[.02] p-5 sm:p-6";

export const SETTINGS_CARD_TALL = `${SETTINGS_CARD} flex h-full min-h-[18rem] flex-col`;

export function SettingsCard({
  title,
  description,
  children,
  className = "",
  tall = false,
}: {
  title?: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Stretch to match sibling column height. */
  tall?: boolean;
}) {
  return (
    <div className={`${tall ? SETTINGS_CARD_TALL : SETTINGS_CARD} ${className}`.trim()}>
      {title || description ? (
        <div className={children ? "mb-5 space-y-1.5" : "space-y-1.5"}>
          {title ? (
            <h3 className="text-sm font-semibold tracking-wide text-[var(--muted-2)]">{title}</h3>
          ) : null}
          {description ? (
            <p className="text-sm leading-relaxed text-[var(--muted)]">{description}</p>
          ) : null}
        </div>
      ) : null}
      {children}
    </div>
  );
}

/** Label + control on one full-width row (toggles, short actions). */
export function SettingsRow({
  label,
  hint,
  children,
  className = "",
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-4 rounded-xl bg-white/[.03] px-4 py-3.5 ${className}`.trim()}
    >
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[var(--muted-2)]">{label}</p>
        {hint ? <p className="mt-0.5 text-xs leading-snug text-[var(--muted)]">{hint}</p> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

type ActionVariant = "primary" | "ghost" | "danger";

const ACTION_VARIANT: Record<ActionVariant, string> = {
  primary: "btn btn-primary",
  ghost: "btn btn-ghost",
  danger: "btn btn-ghost text-[var(--danger)]",
};

/** Full-width settings action — primary or secondary. */
export function SettingsActionButton({
  variant = "primary",
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ActionVariant;
}) {
  return (
    <button
      type="button"
      className={`${ACTION_VARIANT[variant]} w-full !rounded-xl !px-4 !py-2.5 text-sm ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
}

/** Full-width link styled as a settings action button. */
export function SettingsActionLink({
  href,
  variant = "primary",
  className = "",
  children,
}: {
  href: string;
  variant?: ActionVariant;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      className={`${ACTION_VARIANT[variant]} w-full !rounded-xl !px-4 !py-2.5 text-sm ${className}`.trim()}
    >
      {children}
    </a>
  );
}

/** Equal-width choice / preset tiles. */
export function SettingsChoice({
  active,
  label,
  hint,
  disabled,
  onClick,
}: {
  active: boolean;
  label: string;
  hint?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex min-h-[4.5rem] w-full flex-col justify-center rounded-xl border px-4 py-3.5 text-left transition ${
        active
          ? "border-[var(--accent)] bg-[var(--accent)]/15 text-white"
          : "border-white/[.08] bg-white/[.03] text-[var(--muted-2)] hover:border-white/[.14] hover:bg-white/[.05]"
      }`}
    >
      <span className="block text-sm font-semibold tracking-wide">{label}</span>
      {hint ? (
        <span className="mt-1 block text-xs leading-snug text-[var(--muted)]">{hint}</span>
      ) : null}
    </button>
  );
}

export function SettingsChoiceGrid({ children }: { children: ReactNode }) {
  return <div className="grid w-full grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">{children}</div>;
}

/** Select matching card language — fixed height so native text is vertically centered. */
export function SettingsSelect({
  className = "",
  compact = false,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  /** Narrow control for row trailing selects (franchise / evening slot). */
  compact?: boolean;
}) {
  return (
    <select
      className={`input appearance-none bg-[length:12px_8px] bg-[right_0.75rem_center] bg-no-repeat text-sm font-medium leading-none ${
        compact
          ? "h-10 w-auto min-w-[9rem] !py-0 pl-3.5 pr-9"
          : "h-11 w-full !py-0 pl-3.5 pr-9"
      } ${className}`.trim()}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8' fill='none'%3E%3Cpath d='M1 1.5L6 6.5L11 1.5' stroke='%23aaa' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\")",
      }}
      {...props}
    />
  );
}

/** Stack of full-width actions under a service tile header. */
export function SettingsActionStack({ children }: { children: ReactNode }) {
  return <div className="mt-auto flex w-full flex-col gap-2.5">{children}</div>;
}
