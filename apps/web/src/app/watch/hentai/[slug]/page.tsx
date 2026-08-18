import { notFound, redirect } from "next/navigation";
import { AdultContentBlocked } from "@/components/adult-content-blocked";
import { HentaiPlayer } from "@/components/hentai-player";
import { getCurrentUser } from "@/lib/auth/session";
import {
  fetchHanimeWatch,
  probeHanimeBridge,
} from "@/lib/hanime/client";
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
  const [video, status] = await Promise.all([
    fetchHanimeWatch(slug, { metaOnly: true }),
    probeHanimeBridge(),
  ]);
  if (!video) notFound();

  if (status.streamsOk !== false) {
    const full = await fetchHanimeWatch(slug);
    if (full?.streams.length) {
      return (
        <HentaiPlayer
          title={full.name}
          slug={full.slug}
          poster={full.poster_url || full.cover_url}
          streams={full.streams}
          streamError={full.stream_error}
          episodes={full.episodes.map((e) => ({
            slug: e.slug,
            name: e.name,
          }))}
        />
      );
    }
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
      streamError={video.stream_error || "handshake_blocked"}
      episodes={video.episodes.map((e) => ({
        slug: e.slug,
        name: e.name,
      }))}
    />
  );
}
