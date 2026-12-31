import type { Metadata, Viewport } from "next";
import { ConfirmHost } from "@/components/ConfirmDialog";
import {
  Barlow_Condensed,
  Bebas_Neue,
  DM_Mono,
  Inter,
} from "next/font/google";
import "./globals.css";
import { buildThemeInitScript } from "@/lib/themes";
import { buildAttributionInitScript } from "@/lib/attribution";
import { TAB_LABELS, pathForTab, type TabId } from "@/lib/dashboard-nav";
import { buildStartScreenInitScript } from "@/lib/start-screen";
import { buildStructuredDataJsonLd } from "@/lib/seo-faq";
import { Analytics } from "@vercel/analytics/next";

const bebasNeue = Bebas_Neue({
  weight: "400",
  variable: "--font-display",
  subsets: ["latin"],
});

const barlowCondensed = Barlow_Condensed({
  weight: ["400", "600", "700", "800"],
  variable: "--font-condensed",
  subsets: ["latin"],
});

const dmMono = DM_Mono({
  weight: ["400", "500"],
  variable: "--font-mono",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

/** Where the visitor's own dashboard lives. */
const dashboardPaths = ["/", ...(Object.keys(TAB_LABELS) as TabId[]).map((tab) => pathForTab(tab))];

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL || "https://steamft.com";

const siteTitle =
  "SteamFT — Steam Family Tracker, Share Checker & Library Analyzer";
// Kept under ~155 characters so search results show it whole.
const siteDescription =
  "Free Steam Family tracker and share checker. See who carries your shared library, which games you can share, when seats unlock, and spin for who buys next.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: siteTitle,
    template: "%s | SteamFT",
  },
  description: siteDescription,
  keywords: [
    "Steam Family tracking",
    "Steam Family tracker",
    "Steam Family Sharing",
    "Steam Family Share checker",
    "Steam library overlap",
    "Steam Family contribution tracker",
    "Steam slot cooldown calculator",
    "Steam Family Discord bot",
    "waitlist swap simulator",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    siteName: "SteamFT",
    title: siteTitle,
    description: siteDescription,
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: siteTitle,
    description: siteDescription,
  },
};

// viewport-fit=cover lets the phone layout read env(safe-area-inset-*) around
// the notch and home indicator.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="belteez-crimson"
      data-theme-mode="dark"
      data-theme-on-accent="light"
      suppressHydrationWarning
      className={`${bebasNeue.variable} ${barlowCondensed.variable} ${dmMono.variable} ${inter.variable} h-full dark`}
    >
      <head>
        {/* Impact (affiliate network) site check; it reads `value`, not `content`. */}
        <meta name="impact-site-verification" {...{ value: "c8811da1-9f6f-4575-b12f-3bf4f0023e16" }} />
        <script
          dangerouslySetInnerHTML={{ __html: buildThemeInitScript() }}
        />
        <script
          dangerouslySetInnerHTML={{ __html: buildAttributionInitScript() }}
        />
        <script
          dangerouslySetInnerHTML={{ __html: buildStartScreenInitScript(dashboardPaths) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(buildStructuredDataJsonLd(siteUrl)),
          }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-bt-bg text-bt-ink antialiased selection:bg-bt-red selection:text-bt-on-accent">
        {children}
        <ConfirmHost />
        <Analytics />
      </body>
    </html>
  );
}
