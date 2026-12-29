import { FamilyDashboard } from "@/components/FamilyDashboard";
import type { TabId } from "@/lib/dashboard-nav";
import { hasSupabaseConfig } from "@/lib/supabase";

/** The visitor's own dashboard, opened on one of its pages. */
export function DashboardPage({ tab }: { tab: TabId }) {
  return (
    <FamilyDashboard
      initialTab={tab}
      initialHasApiKey={Boolean(process.env.STEAM_API_KEY)}
      initialHasDatabase={hasSupabaseConfig()}
    />
  );
}
