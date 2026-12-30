import type { Metadata } from "next";
import { Suspense } from "react";
import { FamilyShowcase } from "@/components/universal/FamilyShowcase";

export const metadata: Metadata = {
  title: "Steam family",
  description: "Who is in this Steam family and the games they share.",
  // People are shown here, so search engines stay out.
  robots: { index: false, follow: false },
};

async function Family({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <FamilyShowcase slug={slug} />;
}

export default function FamilyPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <Suspense>
      <Family params={params} />
    </Suspense>
  );
}
