/** Dark ChetMedia loading placeholders for catalog / home. */

function Bone({ className = "" }: { className?: string }) {
  return <div className={`cm-skeleton ${className}`} aria-hidden />;
}

export function AnimeCardSkeleton() {
  return (
    <div className="anime-card pointer-events-none" aria-hidden>
      <Bone className="anime-card-poster-wrapper !rounded-xl" />
      <Bone className="mt-2 h-3.5 w-[85%] rounded" />
    </div>
  );
}

export function AnimeGridSkeleton({ count = 21 }: { count?: number }) {
  return (
    <div
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7"
      aria-busy="true"
      aria-label="Загрузка каталога"
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="w-full [&_.anime-card]:w-full">
          <AnimeCardSkeleton />
        </div>
      ))}
    </div>
  );
}

export function AnimeCarouselSkeleton({
  title,
  count = 8,
}: {
  title?: string;
  count?: number;
}) {
  return (
    <section className="page-wrap mt-10 md:mt-12" aria-busy="true">
      {title ? (
        <h2 className="section-title">
          <span className="section-bar" />
          {title}
        </h2>
      ) : (
        <Bone className="mb-2 h-7 w-48 rounded" />
      )}
      <Bone className="mb-5 mt-1 h-3.5 w-36 rounded" />
      <div className="anime-carousel">
        {Array.from({ length: count }, (_, i) => (
          <AnimeCardSkeleton key={i} />
        ))}
      </div>
    </section>
  );
}

export function CatalogFiltersSkeleton() {
  return (
    <div className="mt-5 space-y-3" aria-hidden>
      <Bone className="h-11 max-w-xl rounded-full" />
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Bone key={i} className="h-[2.125rem] w-20 rounded-full" />
        ))}
      </div>
      <div className="flex gap-2 overflow-hidden">
        {Array.from({ length: 10 }, (_, i) => (
          <Bone key={i} className="h-[2.125rem] w-[4.5rem] shrink-0 rounded-full" />
        ))}
      </div>
    </div>
  );
}

export function CatalogPageSkeleton() {
  return (
    <div className="page-wrap py-8 md:py-10">
      <Bone className="h-9 w-40 rounded md:h-10" />
      <Bone className="mt-3 h-3.5 w-56 rounded" />
      <CatalogFiltersSkeleton />
      <div className="mt-8">
        <AnimeGridSkeleton />
      </div>
    </div>
  );
}

export function HomePageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Загрузка">
      <section className="relative flex h-[52vh] min-h-[420px] w-full items-end overflow-hidden bg-[#050505] md:h-[64vh] md:min-h-[600px]">
        <Bone className="absolute inset-0 !rounded-none opacity-40" />
        <div className="page-wrap relative z-10 w-full pb-10 md:pb-14">
          <Bone className="mb-3 h-8 w-64 max-w-[80%] rounded md:h-10" />
          <Bone className="mb-2 h-3.5 w-full max-w-xl rounded" />
          <Bone className="mb-5 h-3.5 w-full max-w-lg rounded" />
          <div className="flex gap-3">
            <Bone className="h-11 w-28 rounded-full" />
            <Bone className="h-11 w-28 rounded-full" />
          </div>
        </div>
      </section>
      <AnimeCarouselSkeleton title="Сегодня выйдет" count={8} />
      <AnimeCarouselSkeleton title="Онгоинги сезона" count={8} />
      <AnimeCarouselSkeleton title="Рекомендуем" count={8} />
    </div>
  );
}
