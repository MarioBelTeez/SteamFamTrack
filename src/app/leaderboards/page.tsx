import type { Metadata } from "next";
import { UniversalBoard } from "@/components/universal/UniversalBoard";

const title = "Top players on SteamFT";
const description =
  "Who has the most valuable Steam library, the most games and the most hours? The leaderboard of every player on SteamFT, counted once a week.";
const url = "https://steamft.com/leaderboards";

export const metadata: Metadata = {
  title: `${title} | SteamFT`,
  description,
  alternates: { canonical: url },
  openGraph: { title, description, url, siteName: "SteamFT", type: "website" },
};

export default function PlayersLeaderboardPage() {
  return <UniversalBoard kind="player" />;
}
