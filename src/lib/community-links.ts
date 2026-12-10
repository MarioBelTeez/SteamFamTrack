import { safeHttpsUrl } from "./monetization";

export const DISCORD_SERVER_URL = safeHttpsUrl(
  process.env.NEXT_PUBLIC_DISCORD_SERVER_URL,
  "https://discord.gg/3FBZdMJe8m"
);

export const DISCORD_BOT_INSTALL_URL =
  "https://discord.com/oauth2/authorize?client_id=1575252351776989296";
