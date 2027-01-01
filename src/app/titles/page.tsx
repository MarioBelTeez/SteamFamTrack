import type { Metadata } from "next";
import { TitleWall } from "@/components/titles/TitleWall";

const title = "Titles";
const description =
  "Unlock titles for the way you play on Steam, and wear one on the SteamFT leaderboard and on Discord.";
const url = "https://steamft.com/titles";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: { title, description, url, siteName: "SteamFT", type: "website" },
};

export default function TitlesPage() {
  return <TitleWall />;
}
