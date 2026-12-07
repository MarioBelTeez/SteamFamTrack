import { Suspense } from "react";
import type { Metadata } from "next";
import { WrappedStudio } from "@/components/WrappedStudio";

export const metadata: Metadata = {
  title: "Steam Family Wrapped 2026 — Squad Year in Review | SteamFamTrack",
  description:
    "Steam Replay covers solo players — SteamFT Wrapped covers your whole 6-player Steam Family. See your squad MVP vs freeloaders, overlap money saved, co-played 2026 games, and rarest squad achievement.",
  alternates: {
    canonical: "https://steamft.com/wrapped",
  },
  openGraph: {
    title: "Steam Family Wrapped 2026 — Squad Year in Review",
    description:
      "Free 16:9 & 9:16 shareable 2026 Wrapped card for your 2–6 player Steam Family squad. No login required.",
    url: "https://steamft.com/wrapped",
    siteName: "SteamFamTrack",
    type: "website",
  },
};

export default function WrappedPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-bt-bg flex items-center justify-center font-mono text-xs uppercase tracking-wider text-bt-muted">
          Loading SteamFT 2026 Family Wrapped...
        </div>
      }
    >
      <WrappedStudio />
    </Suspense>
  );
}
