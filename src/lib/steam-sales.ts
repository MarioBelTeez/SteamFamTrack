/**
 * Valve's seasonal sales, used for the banner above the deals. Add the next
 * one here when Valve publishes its dates; outside every window the banner
 * stays hidden. Times are Valve's 10:00 PT start/end, stored in UTC.
 */
export interface SteamSaleWindow {
  name: string;
  startsAt: Date;
  endsAt: Date;
}

export const STEAM_SALES: SteamSaleWindow[] = [
  {
    // https://steamdb.com/en/steam/steam-winter-sale-2026
    name: "Steam Winter Sale",
    startsAt: new Date("2026-12-17T18:00:00Z"),
    endsAt: new Date("2027-01-04T18:00:00Z"),
  },
];

const DAY_MS = 24 * 60 * 60 * 1000;

export function getActiveSteamSale(
  now: Date = new Date()
): (SteamSaleWindow & { daysLeft: number }) | null {
  const t = now.getTime();
  const sale = STEAM_SALES.find(
    (s) => t >= s.startsAt.getTime() && t < s.endsAt.getTime()
  );
  if (!sale) return null;
  return { ...sale, daysLeft: Math.ceil((sale.endsAt.getTime() - t) / DAY_MS) };
}
