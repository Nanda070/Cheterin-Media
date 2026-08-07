import Link from "next/link";

export function FeatureDisabled({ label }: { label: string }) {
  return (
    <div className="page-wrap flex min-h-[50vh] flex-col items-center justify-center py-16 text-center">
      <h1 className="section-title !text-2xl md:!text-3xl">
        <span className="section-bar" />
        {label}
      </h1>
      <p className="mt-4 max-w-md text-[var(--muted)]">Раздел временно отключён</p>
      <Link href="/" className="btn btn-primary mt-8">
        На главную
      </Link>
    </div>
  );
}
