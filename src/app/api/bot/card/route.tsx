import { ImageResponse } from "next/og";
import { loadProfileCardFonts } from "@/app/api/og/profile/fonts";
import type { BotCard } from "@/lib/bot-cards";
import { readBotRequest } from "@/lib/bot-request";
import { fetchArtAsDataUri, steamArtCandidates } from "@/lib/profile-card";
import { listableCovers } from "@/lib/family-page";
import { showableGames } from "@/lib/universal-board";
import { fetchStoreArt } from "@/lib/universal-board-store";
import { HEIGHT, WIDTH, coverKey, drawCard, type Pictures } from "./cards";
import { emblemPicture } from "./emblem-picture";

const STORE = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps";

/** A game's widest picture first. */
const gameArt = (appid?: number, art?: string) => [
  ...(art ? [art] : []),
  ...(appid ? [`${STORE}/${appid}/library_hero.jpg`, ...steamArtCandidates(appid)] : []),
];

/** Fetches every picture first, so one that doesn't load leaves a dark patch and not an error. */
async function loadPictures(card: BotCard): Promise<Pictures> {
  const pictures: Pictures = { art: new Map(), emblems: new Map() };
  const art = (key: string | number | undefined, from: string[]) =>
    key && from.length > 0 && !pictures.art.has(key)
      ? [fetchArtAsDataUri(from).then((data) => void (data && pictures.art.set(key, data)))]
      : [];
  const emblem = (raw: unknown, small: boolean) =>
    raw ? [emblemPicture(raw, small).then((data) => void (data && pictures.emblems.set(raw, data)))] : [];
  const face = (url?: string) => art(url, url ? [url] : []);

  switch (card.type) {
    case "wall":
      await Promise.all([...card.people.flatMap((p) => face(p.avatarUrl)), ...emblem(card.emblem, false)]);
      break;
    case "rows":
      await Promise.all([
        ...emblem(card.emblem, false),
        ...emblem(card.top?.emblem, false),
        ...art(card.top?.art, gameArt(undefined, card.top?.art)),
        ...card.rows.flatMap((r) => [
          ...face(r.face),
          ...emblem(r.emblem, true),
          ...art(r.art ?? r.appid, gameArt(r.appid, r.art)),
        ]),
      ]);
      break;
    case "kos":
      await Promise.all(face(card.avatarUrl));
      break;
    case "swap":
      await Promise.all([...face(card.out.avatarUrl), ...face(card.in.avatarUrl)]);
      break;
    case "game":
      await Promise.all([
        ...art(card.appid, [...gameArt(card.appid), ...(card.art ? [card.art] : [])]),
        ...card.faces.flatMap(face),
      ]);
      break;
    case "profile": {
      const ids = card.games.map((g) => g.appid);
      // Newer games have their pictures at an address only the store knows. It also says which
      // games are for adults only: those show their name and no picture.
      const items = ids.length > 0 ? await fetchStoreArt(ids).catch(() => null) : [];
      const covers = items && listableCovers(items);
      const wide = items && showableGames(items);
      const behind = wide ? ids.find((id) => wide.has(id)) : ids[0];
      await Promise.all([
        ...face(card.avatarUrl),
        ...art("behind", behind ? gameArt(wide ? undefined : behind, wide?.get(behind)?.image) : []),
        ...ids.flatMap((id) => {
          const cover = covers ? covers.get(id) : "";
          if (cover === undefined) return [];
          return art(coverKey(id), [...(card.games.length <= 3 ? gameArt(id, wide?.get(id)?.image) : []), ...(cover ? [cover] : []), `${STORE}/${id}/library_600x900.jpg`, ...steamArtCandidates(id)]);
        }),
      ]);
    }
  }
  return pictures;
}

/** Draws a picture for the Discord bot. Only for our own bot: anyone else gets nothing. */
export async function POST(req: Request) {
  const card = await readBotRequest<BotCard>(req);
  if (!card) return new Response("Not allowed", { status: 401 });
  try {
    const [pictures, fonts] = await Promise.all([loadPictures(card), loadProfileCardFonts()]);
    const drawing = drawCard(card, pictures);
    if (!drawing) return new Response("Unknown picture", { status: 400 });
    // Read to the end here, so a drawing that fails is an error and not half a picture.
    const image = await new ImageResponse(drawing, { width: WIDTH, height: HEIGHT, fonts }).arrayBuffer();
    if (image.byteLength === 0) throw new Error("The picture came out empty");
    return new Response(image, { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("Drawing a bot picture failed:", err);
    return new Response("The picture could not be drawn", { status: 500 });
  }
}
