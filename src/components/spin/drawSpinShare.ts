import { STEAM_CDN_URL_MAPPINGS, isDiscordActivityEnvironment } from "@/lib/discord-activity";
import {
  fitText,
  initialOf,
  layoutSpinShare,
  shareImageUrl,
  textDirection,
  wrapText,
  type Box,
  type CardLayout,
  type SpinShareFormat,
  type SpinShareGame,
  type SpinShareModel,
  type SpinSharePerson,
} from "@/lib/spin-share";
import type { AppTheme } from "@/lib/themes";

/** Loaded pictures by address, kept while the share window is open so switching shape is instant. */
export type ImageCache = Map<string, Promise<HTMLImageElement | null>>;

const IMAGE_TIMEOUT_MS = 5000;
/** The picture is drawn with whatever has arrived by then. */
const ALL_IMAGES_BUDGET_MS = 9000;

function loadImage(url: string, cache: ImageCache): Promise<HTMLImageElement | null> {
  const known = cache.get(url);
  if (known) return known;
  const loading = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), IMAGE_TIMEOUT_MS);
    const settle = (result: HTMLImageElement | null) => {
      window.clearTimeout(timer);
      resolve(result);
    };
    // Without this the canvas is "tainted" and the browser refuses to export it.
    img.crossOrigin = "anonymous";
    img.onload = () => settle(img.naturalWidth > 0 ? img : null);
    img.onerror = () => settle(null);
    img.src = url;
  });
  cache.set(url, loading);
  return loading;
}

async function loadFirst(
  urls: ReadonlyArray<string | undefined>,
  cache: ImageCache
): Promise<HTMLImageElement | null> {
  const mappings = isDiscordActivityEnvironment() ? STEAM_CDN_URL_MAPPINGS : undefined;
  for (const raw of urls) {
    const url = shareImageUrl(raw, mappings);
    const img = url ? await loadImage(url, cache) : null;
    if (img) return img;
  }
  return null;
}

interface Pictures {
  avatars: Map<SpinSharePerson, HTMLImageElement>;
  art: Map<number, HTMLImageElement>;
}

/** Loads avatars and the art that has a slot in this layout. Anything missing is left out. */
async function loadPictures(
  model: SpinShareModel,
  cards: CardLayout[],
  cache: ImageCache
): Promise<Pictures> {
  const avatars: Pictures["avatars"] = new Map();
  const art: Pictures["art"] = new Map();
  const jobs: Promise<unknown>[] = [];
  const asked = new Set<number>();
  model.people.forEach((person, i) => {
    jobs.push(
      loadFirst([person.avatarUrl], cache).then((img) => img && avatars.set(person, img))
    );
    for (const game of person.games.slice(0, cards[i].games.shown)) {
      if (asked.has(game.appid)) continue;
      asked.add(game.appid);
      jobs.push(loadFirst(game.artUrls, cache).then((img) => img && art.set(game.appid, img)));
    }
  });
  await Promise.race([
    Promise.all(jobs),
    new Promise((resolve) => window.setTimeout(resolve, ALL_IMAGES_BUDGET_MS)),
  ]);
  return { avatars, art };
}

interface Fonts {
  display: string;
  body: string;
}

/** The site's own fonts. Letters they lack (Arabic, Japanese, emoji) come from the device. */
async function loadFonts(): Promise<Fonts> {
  const style = getComputedStyle(document.body);
  const family = (name: string) =>
    [style.getPropertyValue(name).trim(), "system-ui", "sans-serif"].filter(Boolean).join(", ");
  const fonts = { display: family("--font-display"), body: family("--font-condensed") };
  await Promise.all(
    [`400 40px ${fonts.display}`, `600 40px ${fonts.body}`, `700 40px ${fonts.body}`].map(
      (font) => document.fonts.load(font).catch(() => [])
    )
  );
  return fonts;
}

class Painter {
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly fonts: Fonts,
    readonly theme: AppTheme
  ) {}

  font(kind: "display" | "body", size: number, weight = kind === "display" ? 400 : 700) {
    this.ctx.font = `${weight} ${size}px ${this.fonts[kind]}`;
  }

  measure = (text: string) => this.ctx.measureText(text).width;

  /** Draws one line at a vertical middle and returns its width. */
  line(text: string, x: number, middle: number, color: string, align: CanvasTextAlign = "left") {
    const { ctx } = this;
    ctx.direction = textDirection(text);
    ctx.textAlign = align;
    ctx.fillStyle = color;
    // Capitals and digits, not the emoji or accents in this text, set the middle.
    ctx.textBaseline = "alphabetic";
    const caps = ctx.measureText("H").actualBoundingBoxAscent;
    ctx.fillText(text, x, middle + caps / 2);
    return this.measure(text);
  }

  rect(b: Box, fill: string) {
    this.ctx.fillStyle = fill;
    this.ctx.fillRect(b.x, b.y, b.w, b.h);
  }

  /** The app's signature shape: a box with two cut corners. */
  chamfer(b: Box, cut: number) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x + b.w - cut, b.y);
    ctx.lineTo(b.x + b.w, b.y + cut);
    ctx.lineTo(b.x + b.w, b.y + b.h);
    ctx.lineTo(b.x + cut, b.y + b.h);
    ctx.lineTo(b.x, b.y + b.h - cut);
    ctx.closePath();
  }

  cover(img: HTMLImageElement, b: Box) {
    const scale = Math.max(b.w / img.naturalWidth, b.h / img.naturalHeight);
    const sw = b.w / scale;
    const sh = b.h / scale;
    this.ctx.drawImage(
      img,
      (img.naturalWidth - sw) / 2,
      (img.naturalHeight - sh) / 2,
      sw,
      sh,
      b.x,
      b.y,
      b.w,
      b.h
    );
  }

  outline(b: Box, color: string, width = 1) {
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.strokeRect(b.x + width / 2, b.y + width / 2, b.w - width, b.h - width);
  }

  /** A picture, or a letter on the accent colour when there is none. */
  picture(img: HTMLImageElement | undefined, letter: string, b: Box, accent: boolean) {
    const { tokens } = this.theme;
    if (img) {
      this.cover(img, b);
    } else {
      this.rect(b, accent ? tokens.accent : tokens.elevated);
      this.font("display", Math.round(b.h * 0.56));
      this.line(letter, b.x + b.w / 2, b.y + b.h / 2, accent ? tokens.onAccent : tokens.muted, "center");
    }
    this.outline(b, tokens.border);
  }
}

function paintBackground(p: Painter, width: number, height: number, story: boolean) {
  const { ctx, theme } = p;
  const rgb = theme.tokens.accentRgb.split(" ").join(",");
  p.rect({ x: 0, y: 0, w: width, h: height }, theme.tokens.bg);

  // The corner of a wheel, so the picture says "spin" before anyone reads it.
  const cx = width - (story ? 90 : 150);
  const cy = story ? 60 : -40;
  const radius = story ? 620 : 430;
  const slices = 14;
  for (let i = 0; i < slices; i++) {
    const from = (i / slices) * Math.PI * 2 + 0.12;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius, from, from + (Math.PI * 2) / slices);
    ctx.closePath();
    ctx.fillStyle = `rgba(${rgb},${i % 2 ? 0.2 : 0.09})`;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(${rgb},0.55)`;
  ctx.lineWidth = story ? 8 : 5;
  ctx.stroke();
}

function paintHeader(p: Painter, model: SpinShareModel, b: Box, story: boolean) {
  const { tokens } = p.theme;
  if (story) {
    p.font("display", 128);
    let size = 128;
    while (p.measure(model.headline.toUpperCase()) > b.w && size > 60) p.font("display", (size -= 4));
    p.line(model.headline.toUpperCase(), b.x, b.y + 56, tokens.ink);
    p.font("body", 42, 600);
    p.line(model.subline, b.x, b.y + 148, tokens.muted);
    p.font("display", 76);
    p.line(`${model.total}${model.total === "Free" ? "" : " total"}`.toUpperCase(), b.x, b.y + 232, tokens.accent);
    return;
  }
  p.font("display", 64);
  const totalW = p.line(model.total.toUpperCase(), b.x + b.w, b.y + 30, tokens.ink, "right");
  p.font("body", 22, 600);
  p.line("Total", b.x + b.w, b.y + 74, tokens.muted, "right");
  p.font("display", 72);
  p.line(fitText(model.headline.toUpperCase(), b.w - totalW - 40, p.measure), b.x, b.y + 28, tokens.ink);
  p.font("body", 24, 600);
  p.line(model.subline, b.x, b.y + 74, tokens.muted);
}

function paintHead(p: Painter, person: SpinSharePerson, avatar: HTMLImageElement | undefined, card: CardLayout, story: boolean) {
  const { tokens } = p.theme;
  const { kind, box } = card.head;

  if (kind === "bar") {
    const size = box.h;
    p.picture(avatar, person.initial, { x: box.x, y: box.y, w: size, h: size }, true);
    p.font("display", story ? 50 : 34);
    const totalW = p.line(person.total.toUpperCase(), box.x + box.w, box.y + size / 2, tokens.accent, "right");
    p.font("body", story ? 38 : 27);
    const left = box.x + size + (story ? 16 : 11);
    const room = box.x + box.w - totalW - 14 - left;
    p.line(fitText(person.name, room, p.measure), left, box.y + size / 2, tokens.ink);
    return;
  }

  // One winner: a poster with their picture as the hero.
  const side = kind === "side";
  const size = side ? 190 : box.h;
  p.picture(avatar, person.initial, { x: box.x, y: box.y, w: size, h: size }, true);
  const left = side ? box.x : box.x + size + 32;
  const room = side ? box.w : box.x + box.w - left;
  const nameSize = side ? 40 : 64;
  p.font("body", nameSize);
  const lines = wrapText(person.name, room, 2, p.measure);
  const step = nameSize * 1.05;
  let y = side ? box.y + size + 38 : box.y + box.h / 2 - ((lines.length - 1) * step) / 2 - 42;
  for (const text of lines) {
    p.line(text, left, y, tokens.ink);
    y += step;
  }
  p.font("display", side ? 64 : 96);
  let totalSize = side ? 64 : 96;
  while (p.measure(person.total) > room && totalSize > 30) p.font("display", (totalSize -= 3));
  p.line(person.total.toUpperCase(), left, y + (side ? 18 : 32), tokens.accent);
}

function paintGame(p: Painter, game: SpinShareGame, art: HTMLImageElement | undefined, card: CardLayout, b: Box, story: boolean) {
  const { tokens } = p.theme;
  const { kind, art: size } = card.games;
  const artY = kind === "tiles" ? b.y : b.y + (b.h - size.h) / 2;
  p.picture(art, initialOf(game.name), { x: b.x, y: artY, ...size }, false);

  if (kind === "tiles") {
    const text = story ? 34 : 24;
    p.font("body", text);
    const top = b.y + size.h + (story ? 28 : 20);
    const priceW = p.line(game.price, b.x + b.w, top, tokens.accent, "right");
    const lines = wrapText(game.name, b.w - priceW - 14, 2, p.measure);
    lines.forEach((line, i) => p.line(line, b.x, top + i * text * 1.1, tokens.ink));
    return;
  }

  const text = Math.min(story ? 32 : 23, Math.round(b.h * 0.56));
  const middle = b.y + b.h / 2;
  p.font("body", text);
  const priceW = p.line(game.price, b.x + b.w, middle, tokens.accent, "right");
  const left = b.x + size.w + (story ? 16 : 10);
  const twoLines = b.h >= text * 2.2;
  const lines = wrapText(game.name, b.x + b.w - priceW - 12 - left, twoLines ? 2 : 1, p.measure);
  const step = text * 1.1;
  lines.forEach((line, i) =>
    p.line(line, left, middle + (i - (lines.length - 1) / 2) * step, tokens.ink)
  );
}

function paintCard(p: Painter, person: SpinSharePerson, card: CardLayout, pictures: Pictures, story: boolean) {
  const { ctx, theme } = p;
  const { tokens } = theme;
  const cut = story ? 26 : 18;
  ctx.save();
  p.chamfer(card.box, cut);
  ctx.fillStyle = tokens.surface;
  ctx.fill();
  ctx.clip();
  p.rect({ ...card.box, h: story ? 5 : 3 }, tokens.accent);
  paintHead(p, person, pictures.avatars.get(person), card, story);
  card.games.slots.forEach((slot, i) => {
    if (i < card.games.shown) {
      const game = person.games[i];
      paintGame(p, game, pictures.art.get(game.appid), card, slot, story);
      return;
    }
    p.font("body", story ? 32 : 23);
    p.rect(slot, tokens.elevated);
    p.line(`+${card.games.hidden} more`, slot.x + slot.w / 2, slot.y + slot.h / 2, tokens.ink, "center");
  });
  ctx.restore();
  p.chamfer(card.box, cut);
  ctx.strokeStyle = tokens.border;
  ctx.lineWidth = story ? 2 : 1.5;
  ctx.stroke();
}

/** Draws the picture and returns it as a PNG. */
export async function renderSpinShare(
  model: SpinShareModel,
  format: SpinShareFormat,
  theme: AppTheme,
  cache: ImageCache
): Promise<Blob> {
  const layout = layoutSpinShare(
    model.people.map((person) => person.games.length),
    format
  );
  const [fonts, pictures] = await Promise.all([
    loadFonts(),
    loadPictures(model, layout.cards, cache),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot draw pictures.");
  ctx.imageSmoothingQuality = "high";

  const story = format === "story";
  const p = new Painter(ctx, fonts, theme);
  paintBackground(p, layout.width, layout.height, story);
  paintHeader(p, model, layout.header, story);
  layout.cards.forEach((card, i) => paintCard(p, model.people[i], card, pictures, story));

  const foot = layout.footer;
  const middle = foot.y + foot.h / 2;
  p.font("body", story ? 42 : 26);
  const siteW = p.line("steamft.com", foot.x + foot.w, middle, theme.tokens.ink, "right");
  if (model.footnote) {
    p.font("body", story ? 34 : 23, 600);
    p.line(fitText(model.footnote, foot.w - siteW - 32, p.measure), foot.x, middle, theme.tokens.muted);
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The browser could not save the picture."))),
      "image/png"
    )
  );
}
