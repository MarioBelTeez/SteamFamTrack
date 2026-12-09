import type { Metadata } from "next";
import Link from "next/link";
import { FindFamilyWizard } from "@/components/lfg/FindFamilyWizard";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Find a Steam Family | SteamFamTrack",
  description:
    "Looking for a Steam Family? Get matched with players and families in your country who own the games on your wishlist. Free, and nothing is shared until both sides accept.",
  alternates: {
    canonical: "https://steamft.com/lfg",
  },
  openGraph: {
    title: "Find a Steam Family",
    description:
      "Get matched with players and families in your country who own the games on your wishlist.",
    url: "https://steamft.com/lfg",
    siteName: "SteamFamTrack",
    type: "website",
  },
};

export default function LfgPage() {
  return (
    <>
      <header className="sticky top-0 z-30 bg-bt-bg/95 backdrop-blur-md border-b border-bt-border">
        <div className="h-[2px] w-full bg-bt-red" />
        <div className="mx-auto w-full max-w-[1720px] px-4 sm:px-6 lg:px-8 py-3 flex items-center">
          <Link href="/" className="flex items-center gap-2" aria-label="SteamFamTrack Home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="h-9 w-9" />
            <span className="font-display text-2xl tracking-wider text-white">STEAMFT</span>
          </Link>
        </div>
      </header>
      <main className="relative z-10 mx-auto w-full max-w-[1720px] flex-1 px-4 sm:px-6 lg:px-8">
        <FindFamilyWizard />
      </main>
      <SiteFooter />
    </>
  );
}
