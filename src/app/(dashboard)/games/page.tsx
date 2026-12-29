import type { Metadata } from "next";
import { DashboardPage } from "@/components/DashboardPage";
import { TAB_LABELS } from "@/lib/dashboard-nav";

export const metadata: Metadata = { title: TAB_LABELS.overlap };

export default function GamesPage() {
  return <DashboardPage tab="overlap" />;
}
