import Link from "next/link";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/SiteFooter";

export default function LeaderboardsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-bt-border bg-bt-bg/95 backdrop-blur-md">
        <div className="h-[2px] w-full bg-bt-red" />
        <div className="mx-auto flex w-full max-w-[1720px] items-center justify-between gap-6 px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2" aria-label="SteamFT Home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="h-9 w-9" />
            <span className="font-display text-2xl tracking-wider text-white">STEAMFT</span>
          </Link>
          <Link
            href="/ranking"
            className="inline-flex min-h-11 items-center font-condensed text-lg font-bold text-white transition-colors hover:text-bt-red focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red"
          >
            Your family&apos;s ranking
          </Link>
        </div>
      </header>
      <main className="relative z-10 mx-auto w-full max-w-[1720px] flex-1 px-4 sm:px-6 lg:px-8">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
