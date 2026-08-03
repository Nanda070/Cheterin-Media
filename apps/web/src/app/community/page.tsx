import { DISCORD_INVITE } from "@/lib/utils";

export const metadata = { title: "Сообщество" };

export default function CommunityPage() {
  return (
    <div className="page-wrap py-8 md:py-10">
      <h1 className="section-title !text-3xl md:!text-4xl">
        <span className="section-bar" />
        Сообщество
      </h1>
      <p className="section-sub">Discord ChetMedia</p>
      <a
        href={DISCORD_INVITE}
        target="_blank"
        rel="noopener noreferrer"
        className="btn btn-primary inline-flex"
      >
        discord.gg/cheterin
      </a>
    </div>
  );
}
