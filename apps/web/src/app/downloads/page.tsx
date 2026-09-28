import { DownloadsPageContent } from "@/components/downloads-page";
import {
  fetchLatestAndroidApk,
  fetchLatestDesktopInstaller,
} from "@/lib/downloads";

export const metadata = {
  title: "Скачать",
  description:
    "Скачать ChetMedia: Android APK, Windows и macOS. Публичные сборки на GitHub Releases.",
};

export default async function DownloadsPage() {
  const [android, desktop] = await Promise.all([
    fetchLatestAndroidApk(),
    fetchLatestDesktopInstaller(),
  ]);

  return <DownloadsPageContent android={android} desktop={desktop} />;
}
