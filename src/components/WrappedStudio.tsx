"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { RegionSelect } from "@/components/RegionSelect";
import { WrappedStory, type ShareProps } from "@/components/wrapped/WrappedStory";
import { FAMILY_SEATS, parseProfiles, problemWithLinks } from "@/lib/setup-people";
import { STEAM_REGIONS, type SteamRegion } from "@/lib/types";
import { readUnsavedFamily } from "@/lib/unsaved-family";
import { isFamily, type WrappedData } from "@/lib/wrapped-story";

const REGION_STORAGE_KEY = "steamfam_preferred_region";
const SQUAD_STORAGE_KEY = "steamfam_wrapped_squad";
const COVER = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/library_hero.jpg";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-bt-red";
const LINK = `inline-flex min-h-11 cursor-pointer items-center font-condensed text-2xl font-bold underline decoration-[#e50000] decoration-[3px] underline-offset-[6px] hover:text-[#ff5a5a] ${FOCUS}`;
const BLEED = "mx-[calc(50%_-_50vw)] w-screen";

/** What to make a Wrapped of: a family saved here, or the people behind some links. */
type Ask = { slug: string } | { links: string[]; name: string };

interface SavedFamily {
  slug: string;
  name: string;
}

const isRegion = (value: unknown): value is SteamRegion => typeof value === "string" && value in STEAM_REGIONS;

function stored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function keep(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked: it just isn't filled in next time.
  }
}

/** Who was in it last time, or the family they put together here but haven't saved. */
function lastPeople(): { links: string; name: string } | null {
  try {
    const last = JSON.parse(stored(SQUAD_STORAGE_KEY) ?? "null") as { members?: unknown; squadName?: unknown } | null;
    const members = Array.isArray(last?.members) ? last.members.filter((m) => typeof m === "string" && m) : [];
    if (members.length > 0) {
      return { links: members.join("\n"), name: typeof last?.squadName === "string" ? last.squadName : "" };
    }
    const unsaved = readUnsavedFamily(window.localStorage);
    return unsaved ? { links: unsaved.members.map((m) => m.steamUrlOrId).join("\n"), name: "" } : null;
  } catch {
    return null;
  }
}

async function fetchWrapped(ask: Ask, region: SteamRegion): Promise<{ data: WrappedData; left: string[] }> {
  const res =
    "slug" in ask
      ? await fetch(`/api/wrapped/family?${new URLSearchParams({ slug: ask.slug, region })}`)
      : ask.links.length === 1
        ? await fetch(`/api/wrapped/player?${new URLSearchParams({ query: ask.links[0], region })}`)
        : await fetch("/api/wrapped/family", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ members: ask.links, familyName: ask.name, region }),
          });
  const body = (await res.json().catch(() => ({}))) as {
    wrapped?: WrappedData;
    warnings?: Array<{ steamInput: string }>;
    error?: string;
  };
  if (!res.ok || !body.wrapped) throw new Error(body.error || "That didn't work. Try again in a minute.");
  return { data: body.wrapped, left: (body.warnings ?? []).map((w) => w.steamInput) };
}

function shareOf(data: WrappedData): ShareProps {
  const tidy = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "steam";
  if (!isFamily(data)) {
    const query = { region: data.region };
    return {
      pictureUrl: (format) => `/api/og/wrapped?${new URLSearchParams({ query: data.steamId64, ...query, format })}`,
      fileName: `steamft-${tidy(data.personaName)}-wrapped-${data.year}`,
      link: `${window.location.origin}/wrapped?${new URLSearchParams({ mode: "player", steam: data.steamId64, ...query })}`,
    };
  }
  const ids = data.adHocSteamIds;
  const who: Record<string, string> = ids ? { members: ids.join(","), name: data.familyName } : { slug: data.slug };
  return {
    pictureUrl: (format) => `/api/og/wrapped/family?${new URLSearchParams({ ...who, region: data.region, format })}`,
    fileName: `steamft-${tidy(data.familyName)}-wrapped-${data.year}`,
    link: ids && `${window.location.origin}/wrapped?${new URLSearchParams({ ...who, region: data.region })}`,
  };
}

export function WrappedStudio() {
  const params = useSearchParams();
  const [region, setRegion] = useState<SteamRegion>("us");
  const [links, setLinks] = useState("");
  const [name, setName] = useState("");
  const [saved, setSaved] = useState<SavedFamily[]>([]);
  /** Null until the account check answered. */
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [result, setResult] = useState<{ data: WrappedData; left: string[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState("");
  /** Somebody sent them this one, so the form below is for their own. */
  const [fromLink, setFromLink] = useState(false);
  const latest = useRef(0);

  const make = useCallback(async (next: Ask, prices: SteamRegion) => {
    const turn = ++latest.current;
    setAsk(next);
    setLoading(true);
    setProblem("");
    try {
      const made = await fetchWrapped(next, prices);
      if (turn !== latest.current) return;
      setResult(made);
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (turn === latest.current) setProblem(err instanceof Error ? err.message : "That didn't work.");
    } finally {
      if (turn === latest.current) setLoading(false);
    }
  }, []);

  // Once: what the address asks for, else the family saved on this account, else who was here last.
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    const get = (key: string) => params.get(key)?.trim() ?? "";
    const chosen = [get("region"), stored(REGION_STORAGE_KEY)].find(isRegion);
    const steam = get("steam") || get("query");
    const members = get("members").split(/[\n,]+/).map((m) => m.trim()).filter(Boolean).slice(0, FAMILY_SEATS);
    const people = members.length > 0 ? members : steam ? [steam] : [];
    const wanted: Ask | null = people.length > 0 ? { links: people, name: get("name") } : get("slug") ? { slug: get("slug") } : null;

    void (async () => {
      const me = (await fetch("/api/me/families")
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({}))) as {
        user?: { steamId64: string } | null;
        activeFamily?: SavedFamily | null;
        waitlistedIn?: SavedFamily[];
        suggestedRegion?: unknown;
      };
      const prices = chosen ?? (isRegion(me.suggestedRegion) ? me.suggestedRegion : "us");
      setRegion(prices);
      setSignedIn(Boolean(me.user));
      setSaved([...(me.activeFamily ? [me.activeFamily] : []), ...(me.waitlistedIn ?? [])]);
      const last = lastPeople();
      setFromLink(wanted !== null);
      // Whatever they typed while this loaded stays.
      setLinks((typed) => typed || (last?.links ?? me.user?.steamId64 ?? ""));
      setName((typed) => typed || (last?.name ?? ""));
      if (wanted) void make(wanted, prices);
      else if (me.activeFamily) void make({ slug: me.activeFamily.slug }, prices);
    })();
  }, [params, make]);

  const people = parseProfiles(links);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const wrong =
      problemWithLinks(links) ??
      (people.length > FAMILY_SEATS ? "A Steam family has six seats, so six links is the most." : null);
    if (wrong) {
      setProblem(wrong);
      return;
    }
    keep(SQUAD_STORAGE_KEY, JSON.stringify({ squadName: name.trim(), members: people }));
    setFromLink(false);
    void make({ links: people, name: name.trim() }, region);
  };

  const changePrices = (next: SteamRegion) => {
    setRegion(next);
    keep(REGION_STORAGE_KEY, next);
    if (ask && result) void make(ask, next);
  };

  const form = (
    <form onSubmit={submit} className="w-full max-w-[44rem]">
      <label htmlFor="wrapped-links" className="block font-condensed text-2xl font-bold">
        Everyone&apos;s Steam links, one on each line
      </label>
      <textarea
        id="wrapped-links"
        value={links}
        onChange={(e) => setLinks(e.target.value)}
        rows={Math.min(6, Math.max(3, links.split("\n").length))}
        placeholder={"steamcommunity.com/id/you\nsteamcommunity.com/id/yourfriend"}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        aria-describedby="wrapped-note"
        className="mt-3 block w-full resize-y bg-[#f6f2f3] px-4 py-3 font-sans text-lg leading-relaxed text-[#08060a] placeholder:text-[#5a4d52] focus:outline-4 focus:-outline-offset-4 focus:outline-[#e50000]"
      />
      <div className="mt-3 flex gap-3 max-sm:flex-col">
        {people.length !== 1 && (
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={42}
            aria-label="Family name"
            placeholder="Family name, if you have one"
            className="min-h-16 min-w-0 flex-1 bg-[#f6f2f3] px-4 font-sans text-lg text-[#08060a] placeholder:text-[#5a4d52] focus:outline-4 focus:-outline-offset-4 focus:outline-[#e50000]"
          />
        )}
        <button
          type="submit"
          disabled={loading}
          className="min-h-16 cursor-pointer bg-[#e50000] px-8 font-condensed text-2xl font-bold text-[#fff] transition-colors hover:bg-[#c40000] focus-visible:outline-4 focus-visible:-outline-offset-8 focus-visible:outline-[#fff] disabled:opacity-60"
        >
          {loading ? "Counting" : people.length === 1 ? "Make my Wrapped" : "Make our Wrapped"}
        </button>
      </div>
      <p id="wrapped-note" role="status" className={`mt-4 max-w-[56ch] font-sans text-lg ${problem ? "border-l-4 border-[#e50000] bg-[#08060a] px-4 py-2" : ""}`}>
        {problem || (loading ? "Counting everyone's games. This can take half a minute." : "Two to six links make a family, one link makes your own. Everyone's game details have to be public on Steam.")}
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-2">
        {saved.map((f) => (
          <button key={f.slug} type="button" disabled={loading} onClick={() => void make({ slug: f.slug }, region)} className={LINK}>
            Use {f.name}
          </button>
        ))}
        {signedIn === false && (
          <a href="/api/auth/steam?returnTo=%2Fwrapped" className={LINK}>
            Sign in to use your saved family
          </a>
        )}
        <span className="flex items-center gap-3 font-sans text-lg">
          Prices in <RegionSelect value={region} onChange={changePrices} ariaLabel="Prices in" compact />
        </span>
      </div>
    </form>
  );

  if (result) {
    const { data, left } = result;
    return (
      <div aria-busy={loading}>
        <h1 className="sr-only">Steam Family Wrapped {data.year}</h1>
        {/* A new Wrapped starts at its first screen. */}
        <WrappedStory key={JSON.stringify([ask, data.region])} data={data} share={shareOf(data)} />
        <section className="py-16 text-white lg:py-24">
          <h2 className="origin-left -rotate-2 font-display text-[clamp(3.25rem,7vw,8rem)] leading-[0.88]">{fromLink ? "Now make yours" : "Make another"}</h2>
          {left.length > 0 && (
            <p className="mt-8 max-w-[65ch] border-l-4 border-bt-red bg-bt-surface px-5 py-4 font-sans text-lg">
              Left out, because their games are private or the link is wrong: {left.join(", ")}.
            </p>
          )}
          <div className="mt-10">{form}</div>
        </section>
      </div>
    );
  }

  return (
    <section className={`relative isolate overflow-hidden bg-[#08060a] text-[#fff] ${BLEED}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={COVER} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover object-[60%_30%]" />
      <span className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,#08060af2,#08060a99_55%,#08060a33)]" />
      <div className="flex min-h-[max(38rem,calc(100svh_-_4.2rem))] flex-col justify-center gap-10 px-4 py-14 sm:px-6 lg:px-8">
        <h1 className="origin-left -rotate-2 text-balance font-display text-[clamp(4rem,min(12vw,20svh),13rem)] leading-[0.86]">
          Your family&apos;s <span className="whitespace-nowrap">2026 on Steam</span>
        </h1>
        {form}
      </div>
    </section>
  );
}
