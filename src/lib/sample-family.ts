// The real Abou Ali family, with the games each could share on 30 December 2026 (from their public
// page, /leaderboards/families/abou-ali-7af0). Shown on the start screen
// and in the link preview. Avatars live in public/sample-family/.

export type BarTone = "mvp" | "mid" | "slack";

export interface SampleMember {
  name: string;
  games: number;
  avatar: string;
}

export const SAMPLE_FAMILY: SampleMember[] = [
  { name: "MarioBelTeez", games: 92, avatar: "/sample-family/mariobelteez.jpg" },
  { name: "hello33368", games: 48, avatar: "/sample-family/hello33368.jpg" },
  { name: "adam_bel_khara", games: 46, avatar: "/sample-family/adam_bel_khara.jpg" },
  { name: "Smoky", games: 31, avatar: "/sample-family/smoky.jpg" },
  { name: "Amo", games: 27, avatar: "/sample-family/amo.jpg" },
  { name: "Rocker6600", games: 19, avatar: "/sample-family/rocker6600.jpg" },
];

export function barTone(index: number, count: number): BarTone {
  if (index === 0) return "mvp";
  if (index >= count - 2) return "slack";
  return "mid";
}
