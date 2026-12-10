import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { JoinInviteCard } from "@/components/JoinInviteCard";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Confirm your spot | SteamFamTrack",
  description: "Confirm that you are in this Steam Family on SteamFT.",
  robots: { index: false, follow: false },
};

interface PageProps {
  params: Promise<{ token: string }>;
}

async function JoinContent({ params }: PageProps) {
  const { token } = await params;
  return <JoinInviteCard token={token} />;
}

export default function JoinPage({ params }: PageProps) {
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
        <Suspense
          fallback={
            <div className="mx-auto max-w-xl py-16 flex items-center gap-2 text-sm text-bt-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading invite...
            </div>
          }
        >
          <JoinContent params={params} />
        </Suspense>
      </main>
      <SiteFooter />
    </>
  );
}
