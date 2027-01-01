import { Suspense } from "react";
import type { Metadata } from "next";
import { WrappedStudio } from "@/components/WrappedStudio";

export const metadata: Metadata = {
  title: "Steam Family Wrapped 2026",
  description:
    "Your whole Steam family's 2026 in one story: the game that ate your hours, the achievements you won, the games nobody opened, and who carried. Free, no sign-in.",
  alternates: {
    canonical: "https://steamft.com/wrapped",
  },
  openGraph: {
    title: "Steam Family Wrapped 2026",
    description:
      "The game that ate your hours, the games nobody opened, and who carried. Paste two to six Steam links.",
    url: "https://steamft.com/wrapped",
    siteName: "SteamFT",
    type: "website",
  },
};

export default function WrappedPage() {
  return (
    <Suspense
      fallback={<p className="flex min-h-[70svh] items-center font-condensed text-2xl font-bold text-white">Opening Wrapped</p>}
    >
      <WrappedStudio />
    </Suspense>
  );
}
