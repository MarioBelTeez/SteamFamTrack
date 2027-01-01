import type { ReactNode } from "react";
import BoardLayout from "@/app/leaderboards/layout";

/** The story runs to both edges of the window, so nothing may scroll sideways. */
export default function WrappedLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <BoardLayout>{children}</BoardLayout>
    </div>
  );
}
