"use client";

import Link from "next/link";
import { Heart, ShieldCheck } from "lucide-react";
import { getTipJarUrl } from "@/lib/monetization";

const TIP_JAR_URL = getTipJarUrl();

export function SiteFooter() {
  return (
    <footer className="relative z-10 mt-auto border-t border-bt-border bg-bt-surface/75">
      <div className="mx-auto w-full max-w-[1720px] px-4 sm:px-6 lg:px-8 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-x-12 gap-y-3">
        <p className="font-sans text-base max-w-[90ch] text-bt-muted leading-relaxed">
          SteamFT is an independent, open-source community tool by{" "}
          <a
            href="https://belteez.studio"
            target="_blank"
            rel="noopener noreferrer"
            className="text-white hover:text-bt-red transition-colors underline underline-offset-2"
          >
            BelTeez Studio
          </a>{" "}
          and is <span className="text-white">not affiliated with, endorsed by, or sponsored by Valve Corporation</span>.
          Steam and the Steam logo are trademarks of Valve Corporation. Store and library data are provided as-is via the Steam Web API.
        </p>

        <nav
          aria-label="Legal and project links"
          className="sft-footer-links flex flex-wrap items-center gap-x-6 gap-y-0 shrink-0 font-sans text-base text-bt-muted font-medium"
        >
          <Link
            href="/wrapped"
            className="inline-flex min-h-11 items-center text-white hover:text-bt-red transition-colors"
          >
            2026 Wrapped
          </Link>
          <Link
            href="/leaderboards"
            className="inline-flex min-h-11 items-center text-white hover:text-bt-red transition-colors"
          >
            Leaderboards
          </Link>
          <Link
            href="/privacy"
            className="inline-flex min-h-11 items-center gap-1.5 hover:text-bt-red transition-colors"
          >
            <ShieldCheck className="h-5 w-5 text-bt-red" aria-hidden="true" />
            <span>Privacy &amp; Data</span>
          </Link>
          <Link
            href="/terms"
            className="inline-flex min-h-11 items-center hover:text-bt-red transition-colors"
          >
            Terms
          </Link>
          <a
            href="https://github.com/MarioBelTeez/SteamFamTrack"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center hover:text-bt-red transition-colors"
          >
            GitHub
          </a>
          <a
            href="https://github.com/MarioBelTeez/SteamFamTrack/blob/main/LICENSE"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center hover:text-bt-red transition-colors"
          >
            AGPL-3.0
          </a>
          {TIP_JAR_URL && (
            <a
              href={TIP_JAR_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 text-white hover:text-bt-red transition-colors"
            >
              <Heart className="h-5 w-5 text-bt-red" aria-hidden="true" />
              <span>Support</span>
            </a>
          )}
        </nav>
      </div>
    </footer>
  );
}
