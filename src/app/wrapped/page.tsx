import { Suspense } from "react";
import type { Metadata } from "next";
import { WrappedStudio } from "@/components/WrappedStudio";

export const metadata: Metadata = {
  title: "Steam Wrapped 2026 & Family Year in Review — SteamFamTrack",
  description:
    "Generate your free 2026 Steam Wrapped & Steam Family Wrapped shareable card. See games booted in 2026, shareable pool value, player archetype, and squad MVP.",
  alternates: {
    canonical: "https://steamft.com/wrapped",
  },
  openGraph: {
    title: "Steam Wrapped 2026 & Family Year in Review — SteamFamTrack",
    description:
      "Free 1200×675 shareable 2026 Steam Wrapped card for solo players and Steam Families.",
    url: "https://steamft.com/wrapped",
    siteName: "SteamFamTrack",
    type: "website",
  },
};

export default function WrappedPage() {
  const hasApiKey = Boolean(process.env.STEAM_API_KEY);
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-bt-bg flex items-center justify-center font-mono text-xs uppercase tracking-wider text-bt-muted">
          Loading SteamFT 2026 Wrapped...
        </div>
      }
    >
      <WrappedStudio hasApiKey={hasApiKey} />
    </Suspense>
  );
}
