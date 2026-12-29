import type { Metadata } from "next";
import { UniversalBoard } from "@/components/universal/UniversalBoard";

const title = "Top Steam Families";
const description =
  "Which Steam Family has the most valuable library, the most games and the most hours? The leaderboard of every family on SteamFT, counted once a week.";
const url = "https://steamft.com/leaderboards/families";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: { title, description, url, siteName: "SteamFT", type: "website" },
};

export default function FamiliesLeaderboardPage() {
  return <UniversalBoard kind="family" />;
}
