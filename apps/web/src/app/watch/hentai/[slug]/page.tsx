import { notFound, redirect } from "next/navigation";
import { AdultContentBlocked } from "@/components/adult-content-blocked";
import { HentaiPlayer } from "@/components/hentai-player";
import { getCurrentUser } from "@/lib/auth/session";
import { fetchHanimeWatch } from "@/lib/hanime/client";
import { findPlayableAdultByTitle } from "@/lib/hanime/match-adult";

export const metadata = {
  robots: { index: false, follow: false },
};

export default async function WatchHentaiPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const user = await getCurrentUser();
  if (!user?.canViewAdult) {
    return <AdultContentBlocked />;
  }

  const { slug } = await params;
  const video = await fetchHanimeWatch(slug);
  if (!video) notFound();

  if (video.streams.length) {
    return (
      <HentaiPlayer
        title={video.name}
        slug={video.slug}
        poster={video.poster_url || video.cover_url}
        streams={video.streams}
        streamError={video.stream_error}
        episodes={video.episodes.map((e) => ({
          slug: e.slug,
          name: e.name,
        }))}
      />
    );
  }

  const match = await findPlayableAdultByTitle(video.name);
  if (match) {
    redirect(`/watch/${match.slug}/1`);
  }

  return (
    <HentaiPlayer
      title={video.name}
      slug={video.slug}
      poster={video.poster_url || video.cover_url}
      streams={[]}
      streamError={video.stream_error || "no_sources"}
      episodes={video.episodes.map((e) => ({
        slug: e.slug,
        name: e.name,
      }))}
    />
  );
}
