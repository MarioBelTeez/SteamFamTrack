// The real Abou Ali family, shown as the sample chart on the start screen
// and in the link preview. Avatars live in public/sample-family/.

export type BarTone = "mvp" | "mid" | "slack";

export interface SampleMember {
  name: string;
  games: number;
  avatar: string;
}

export const SAMPLE_FAMILY: SampleMember[] = [
  { name: "MarioBelTeez", games: 68, avatar: "/sample-family/mariobelteez.jpg" },
  { name: "adam_bel_khara", games: 48, avatar: "/sample-family/adam_bel_khara.jpg" },
  { name: "hello33368", games: 43, avatar: "/sample-family/hello33368.jpg" },
  { name: "Smoky", games: 28, avatar: "/sample-family/smoky.jpg" },
  { name: "Amo", games: 23, avatar: "/sample-family/amo.jpg" },
  { name: "Rocker6600", games: 20, avatar: "/sample-family/rocker6600.jpg" },
];

export function barTone(index: number, count: number): BarTone {
  if (index === 0) return "mvp";
  if (index >= count - 2) return "slack";
  return "mid";
}
