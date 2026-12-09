import { safeHttpsUrl } from "./monetization";

export const DISCORD_SERVER_URL = safeHttpsUrl(
  process.env.NEXT_PUBLIC_DISCORD_SERVER_URL,
  "https://discord.gg/3FBZdMJe8m"
);
