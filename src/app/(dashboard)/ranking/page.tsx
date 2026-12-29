import type { Metadata } from "next";
import { DashboardPage } from "@/components/DashboardPage";
import { TAB_LABELS } from "@/lib/dashboard-nav";

export const metadata: Metadata = { title: TAB_LABELS.leaderboard };

export default function RankingPage() {
  return <DashboardPage tab="leaderboard" />;
}
