"use client";

import { type CSSProperties, type FormEvent, type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import { MemberFace } from "@/components/FairShareWall";
import type { SteamSessionUser } from "@/components/FamilyLaunchpad";
import { RegionSelect } from "@/components/RegionSelect";
import { SteamFamilyFaq } from "@/components/SteamFamilyFaq";
import {
  FAMILY_SEATS,
  type SetupPerson,
  hasPerson,
  parseProfiles,
  problemWithLinks,
  resolvePerson,
} from "@/lib/setup-people";
import type { FamilyMemberInput, SteamRegion } from "@/lib/types";

interface Friend {
  steamId64: string;
  personaName: string;
  avatarUrl: string;
}

interface FamilySetupProps {
  /** Links pasted on the home page, added right away. */
  initialLinks?: string;
  region: SteamRegion;
  onRegionChange: (region: SteamRegion) => void;
  hasApiKey: boolean;
  steamUser: SteamSessionUser | null;
  onSteamSignIn?: (e: MouseEvent<HTMLAnchorElement>) => void;
  loading: boolean;
  error: string | null;
  onLaunch: (payload: {
    region: SteamRegion;
    members: FamilyMemberInput[];
    waitlist: FamilyMemberInput[];
  }) => void;
}

const FRIENDS_SHOWN = 8;
const focus =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bt-red";

async function readJson<T>(res: Response): Promise<T & { error?: string }> {
  return (await res.json().catch(() => ({}))) as T & { error?: string };
}

function Picture({ name, url }: { name: string; url: string }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" width={44} height={44} className="h-11 w-11 shrink-0 object-cover" />
  ) : (
    <span
      aria-hidden="true"
      className="flex h-11 w-11 shrink-0 items-center justify-center bg-bt-elevated font-condensed text-lg font-bold text-bt-muted"
    >
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}

/** The short line under someone's name on the wall. */
function shortNote(person: SetupPerson): string {
  switch (person.status) {
    case "loading":
      return "Looking them up";
    case "error":
      return "Not found";
    case "private":
      return "Games hidden";
    default:
      return typeof person.games === "number"
        ? `${person.games.toLocaleString("en")} ${person.games === 1 ? "game" : "games"}`
        : "Ready";
  }
}

/** What to do about someone who can't be counted yet. */
function problemOf(person: SetupPerson): string | null {
  if (person.status === "private") {
    return `${person.name}'s games are hidden. In Steam's privacy settings they can set Game details to Public.`;
  }
  if (person.status === "error") {
    return `${person.name}: ${person.message ?? "we couldn't find this profile. Check the link."}`;
  }
  return null;
}

/** How far the cut between two slices leans, and half the gap it leaves. */
const LEAN = 34;
const GAP = 3;

/** One seat of the family: a question mark until someone takes it. */
function Seat({
  person,
  index,
  you,
  next,
  onRemove,
}: {
  person: SetupPerson | undefined;
  index: number;
  /** The person setting this up. */
  you: boolean;
  /** The seat that is filled by the next link or tap. */
  next: boolean;
  onRemove: (key: string) => void;
}) {
  const last = index === FAMILY_SEATS - 1;
  const cut = `polygon(${index === 0 ? 0 : LEAN}px 0, 100% 0, calc(100% - ${last ? 0 : LEAN}px) 100%, 0 100%)`;
  return (
    <li
      className={`relative min-w-0 md:flex-1 ${
        person ? "max-md:h-20" : next ? "max-md:h-14" : "max-md:h-5"
      }`}
    >
      <div className="relative h-full md:h-[280px] 2xl:h-[380px]">
        <span
          style={{ "--cut": cut, "--l": index === 0 ? "0px" : `${GAP - LEAN / 2}px`, "--r": last ? "0px" : `${GAP - LEAN / 2}px` } as CSSProperties}
          className={`absolute inset-0 block overflow-hidden max-md:[clip-path:polygon(0_4px,100%_0,100%_calc(100%_-_4px),0_100%)] md:left-[var(--l)] md:right-[var(--r)] md:[clip-path:var(--cut)] ${
            next ? "bg-[var(--bt-red)]" : "bg-bt-elevated"
          }`}
        >
          {person ? (
            <span key={person.key} className="sft-seat-in block h-full w-full motion-reduce:animate-none">
              <MemberFace
                name={person.name}
                avatarUrl={person.avatarUrl}
                className={`h-full w-full object-[50%_35%] text-5xl md:text-7xl ${
                  person.status === "public" ? "" : "opacity-50"
                }`}
              />
            </span>
          ) : (
            <span
              aria-hidden="true"
              className={`flex h-full items-center justify-center font-display leading-none ${
                next ? "text-5xl text-bt-on-accent md:text-[11rem]" : "text-[8rem] text-bt-border max-md:hidden"
              }`}
            >
              ?
            </span>
          )}
        </span>
        {person && (
          <button
            type="button"
            onClick={() => onRemove(person.key)}
            aria-label={`Remove ${person.name}`}
            className={`absolute right-2 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center bg-bt-bg text-white transition-colors hover:text-bt-red md:top-3 md:translate-y-0 ${
              last ? "md:right-3" : "md:right-1"
            } ${focus}`}
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        )}
      </div>
      {person ? (
        <div className="min-w-0 pr-2 max-md:absolute max-md:bottom-3 max-md:left-0 max-md:max-w-[70%] max-md:bg-bt-bg max-md:px-3 max-md:py-1 md:mt-3">
          <p className="truncate font-condensed text-xl font-bold leading-tight text-white xl:text-2xl">
            {person.name}
            {you && <span className="text-bt-muted"> (you)</span>}
          </p>
          <p className="flex items-center gap-2 font-condensed text-lg font-bold leading-tight text-bt-muted">
            {person.status === "loading" && (
              <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin" />
            )}
            {shortNote(person)}
          </p>
        </div>
      ) : (
        <span className="sr-only">Empty seat</span>
      )}
    </li>
  );
}

/** The first-time page: one box for links, friends to tap, and one button to the board. */
export function FamilySetup({
  initialLinks = "",
  region,
  onRegionChange,
  hasApiKey,
  steamUser,
  onSteamSignIn,
  loading,
  error,
  onLaunch,
}: FamilySetupProps) {
  const [people, setPeople] = useState<SetupPerson[]>([]);
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [friendsState, setFriendsState] = useState<"idle" | "loading" | "ready" | "hidden">("idle");
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  // Lookups finish out of order, so they read and write the latest list through this.
  const peopleRef = useRef<SetupPerson[]>([]);
  const friendsOfRef = useRef<string | null>(null);
  const nextKeyRef = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const commit = useCallback((next: SetupPerson[]) => {
    peopleRef.current = next;
    setPeople(next);
  }, []);

  const loadFriends = useCallback(async (steamId64: string) => {
    if (friendsOfRef.current === steamId64) return;
    friendsOfRef.current = steamId64;
    setFriends([]);
    setFriendsState("loading");
    try {
      const res = await fetch("/api/steam/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: steamId64 }),
      });
      const data = await readJson<{ friends?: Friend[]; isPrivate?: boolean }>(res);
      if (friendsOfRef.current !== steamId64) return;
      const list = Array.isArray(data.friends) ? data.friends : [];
      setFriends(list);
      setFriendsState(res.ok && list.length > 0 ? "ready" : "hidden");
    } catch {
      if (friendsOfRef.current === steamId64) setFriendsState("hidden");
    }
  }, []);

  /** Friends belong to the first person, who is the one setting this up. */
  const syncFriends = useCallback(() => {
    const first = peopleRef.current.find((p) => p.steamId64)?.steamId64;
    if (first) {
      void loadFriends(first);
    } else if (peopleRef.current.length === 0) {
      friendsOfRef.current = null;
      setFriends([]);
      setFriendsState("idle");
    }
  }, [loadFriends]);

  const lookUp = useCallback(
    async (person: SetupPerson) => {
      let found: Partial<SetupPerson>;
      try {
        const res = await fetch("/api/steam/resolve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ input: person.input }),
        });
        const data = await readJson<{
          steamId64?: string;
          personaName?: string;
          avatarUrl?: string;
          isLibraryPublic?: boolean;
          gamesCount?: number | null;
        }>(res);
        found =
          !res.ok || data.error || !data.steamId64
            ? {
                status: "error",
                message:
                  res.status === 429
                    ? "Too many lookups at once. Wait a few minutes, then add them again."
                    : undefined,
              }
            : {
                status: data.isLibraryPublic === false ? "private" : "public",
                steamId64: data.steamId64,
                name: data.personaName?.trim() || person.name,
                avatarUrl: data.avatarUrl || person.avatarUrl,
                games: data.gamesCount,
              };
      } catch {
        found = { status: "error", message: "No connection. Remove them and try again." };
      }
      const before = peopleRef.current.length;
      commit(resolvePerson(peopleRef.current, person.key, found));
      if (peopleRef.current.length < before) setNote(`${found.name} is already on the list.`);
      syncFriends();
    },
    [commit, syncFriends]
  );

  const add = useCallback(
    (entries: { input: string; name?: string; avatarUrl?: string; steamId64?: string }[]) => {
      const fresh = entries.filter((e) => !hasPerson(peopleRef.current, e.input));
      const room = FAMILY_SEATS - peopleRef.current.length;
      const added = fresh.slice(0, room).map((e): SetupPerson => {
        nextKeyRef.current += 1;
        return {
          key: `setup-${nextKeyRef.current}`,
          input: e.input,
          name: e.name || e.input.replace(/\/+$/, "").split("/").pop() || e.input,
          avatarUrl: e.avatarUrl ?? "",
          steamId64: e.steamId64,
          status: "loading",
        };
      });
      if (fresh.length > room) {
        setNote(`A Steam family has six seats, so ${fresh.length - room} didn't fit.`);
      } else {
        setNote(fresh.length === 0 ? "They're already on the list." : null);
      }
      commit([...peopleRef.current, ...added]);
      syncFriends();
      for (const person of added) void lookUp(person);
    },
    [commit, lookUp, syncFriends]
  );

  // Someone signed in is the first member already.
  const signedInId = steamUser?.steamId64;
  const signedInName = steamUser?.personaName;
  const signedInAvatar = steamUser?.avatarUrl;
  const prefilledRef = useRef<string | null>(null);
  useEffect(() => {
    if (!signedInId || !hasApiKey) return;
    queueMicrotask(() => {
      if (prefilledRef.current === signedInId || peopleRef.current.length > 0) return;
      prefilledRef.current = signedInId;
      add([{ input: signedInId, steamId64: signedInId, name: signedInName, avatarUrl: signedInAvatar }]);
    });
  }, [signedInId, signedInName, signedInAvatar, hasApiKey, add]);

  const startedRef = useRef(false);
  useEffect(() => {
    if (!hasApiKey) return;
    queueMicrotask(() => {
      const links = parseProfiles(initialLinks);
      if (startedRef.current) return;
      if (links.length === 0) {
        if (initialLinks.trim()) setNote(problemWithLinks(initialLinks));
        return;
      }
      startedRef.current = true;
      add(links.map((input) => ({ input })));
    });
  }, [initialLinks, hasApiKey, add]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = problemWithLinks(text);
    if (problem) {
      setNote(problem);
      return;
    }
    const links = parseProfiles(text);
    setText("");
    add(links.map((input) => ({ input })));
  };

  const remove = (key: string) => {
    commit(peopleRef.current.filter((p) => p.key !== key));
    setNote(null);
    syncFriends();
    inputRef.current?.focus();
  };

  const ready = people.filter((p) => p.status === "public" || p.status === "private");
  const busy = people.some((p) => p.status === "loading");
  const youKey = people.find((p) => p.status !== "error")?.key;
  const full = people.length >= FAMILY_SEATS;
  const query = search.trim().toLowerCase();
  const openFriends = friends.filter(
    (f) => !hasPerson(people, f.steamId64) && f.personaName.toLowerCase().includes(query)
  );
  const shownFriends = showAll || query ? openFriends : openFriends.slice(0, FRIENDS_SHOWN);

  return (
    <section className="w-full py-4 font-sans text-base lg:py-8">
      <h1 className="origin-left -rotate-2 text-balance font-display text-[clamp(3rem,7vw,8rem)] leading-[0.88] text-white">
        Who&apos;s in your family?
      </h1>

      <div className="mt-8 grid gap-x-14 gap-y-8 lg:grid-cols-2">
        <div className="min-w-0">
        <p className="max-w-[60ch] text-lg text-bt-muted">
          {youKey
            ? "You're in. Tap your friends, or paste their Steam profile links."
            : "Paste your Steam profile link. We'll find your friends, so you only tap the rest."}
        </p>

        {!hasApiKey && (
          <p role="alert" className="mt-5 border-l-4 border-bt-red bg-bt-surface px-4 py-3 text-white">
            Steam lookups are off on this server: STEAM_API_KEY is missing.
          </p>
        )}

        <form onSubmit={submit} className="mt-6 flex max-sm:flex-col">
          <input
            ref={inputRef}
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={!hasApiKey} readOnly={full}
            aria-label={people.length ? "Steam profile link of the next member" : "Your Steam profile link"}
            aria-describedby="setup-note"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={
              full ? "All six seats are taken" : people.length ? "Paste another link" : "steamcommunity.com/id/yourname"
            }
            className="h-16 min-w-0 flex-1 border-2 border-bt-border bg-bt-surface px-4 text-lg text-white placeholder:text-bt-muted focus:border-bt-red focus:outline-none read-only:opacity-60 disabled:opacity-60 max-sm:flex-none"
          />
          <button
            type="submit"
            disabled={!hasApiKey || full}
            className={`h-16 cursor-pointer px-8 font-condensed text-xl font-bold transition-colors ${
              people.length === 0 ? "bg-bt-red text-bt-on-accent hover:bg-bt-red-hover" : "bg-bt-elevated text-white hover:bg-bt-border"
            } disabled:cursor-not-allowed disabled:opacity-60 max-sm:h-14 ${focus}`}
          >
            Add
          </button>
        </form>
        <p id="setup-note" role="status" className="mt-2.5 min-h-6 text-bt-muted">
          {note ??
            (full
              ? ""
              : youKey
                ? "You can paste several links at once."
                : "To get it, open your profile in Steam, right click the page and pick Copy Page URL. Your friend code works too.")}
        </p>

        {!steamUser && hasApiKey && people.length === 0 && (
          <p className="mt-3 text-bt-muted">
            Or{" "}
            <a
              href={`/api/auth/steam?returnTo=${encodeURIComponent("/?start=track")}`}
              onClick={onSteamSignIn}
              className={`inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4 hover:text-bt-red ${focus}`}
            >
              sign in with Steam
            </a>{" "}
            and skip the pasting.
          </p>
        )}

        </div>

        <div className="min-w-0">
        {!full && friendsState === "loading" && (
          <p className="flex items-center gap-2.5 text-bt-muted">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            Finding your Steam friends
          </p>
        )}
        {!full && friendsState === "hidden" && (
          <p className="max-w-[52ch] text-bt-muted">
            We can&apos;t see your friends list, it&apos;s probably private. Paste their links above instead.
          </p>
        )}
        {!full && friendsState === "ready" && (
          <section aria-labelledby="setup-friends">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 id="setup-friends" className="font-condensed text-xl font-bold text-white">
                Your Steam friends
              </h2>
              {friends.length > FRIENDS_SHOWN && (
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search your friends"
                  placeholder="Search"
                  className="h-11 w-56 border border-bt-border bg-bt-surface px-3 text-base text-white placeholder:text-bt-muted focus:border-bt-red focus:outline-none max-sm:w-full"
                />
              )}
            </div>
            <ul className="flex flex-wrap gap-2">
              {shownFriends.map((friend) => (
                <li key={friend.steamId64} className="max-w-full">
                  <button
                    type="button"
                    onClick={() =>
                      add([
                        {
                          input: friend.steamId64,
                          steamId64: friend.steamId64,
                          name: friend.personaName,
                          avatarUrl: friend.avatarUrl,
                        },
                      ])
                    }
                    aria-label={`Add ${friend.personaName}`}
                    className={`flex max-w-[240px] cursor-pointer items-center gap-3 bg-bt-surface pr-4 font-condensed text-lg font-bold text-white transition-colors hover:bg-bt-elevated ${focus}`}
                  >
                    <Picture name={friend.personaName} url={friend.avatarUrl} />
                    <span className="truncate">{friend.personaName}</span>
                  </button>
                </li>
              ))}
            </ul>
            {shownFriends.length === 0 && (
              <p className="text-bt-muted">{query ? "No friend with that name." : "Everyone is on the list."}</p>
            )}
            {shownFriends.length < openFriends.length && (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className={`mt-3 min-h-11 cursor-pointer text-white underline underline-offset-4 hover:text-bt-red ${focus}`}
              >
                Show all {openFriends.length}
              </button>
            )}
          </section>
        )}
        </div>
      </div>

      <ol aria-label="Your family" className="mt-8 flex max-md:flex-col max-md:gap-1">
        {Array.from({ length: FAMILY_SEATS }, (_, i) => (
          <Seat
            key={people[i]?.key ?? `empty-${i}`}
            person={people[i]}
            index={i}
            you={people[i] !== undefined && people[i].key === youKey}
            next={i === people.length}
            onRemove={remove}
          />
        ))}
      </ol>
      {people.some(problemOf) && (
        <ul className="mt-6 max-w-[80ch] space-y-2 border-l-4 border-bt-red bg-bt-surface px-5 py-4 text-white">
          {people.map((p) => problemOf(p) && <li key={p.key}>{problemOf(p)}</li>)}
        </ul>
      )}

      <div>
        {error && (
          <p role="alert" className="mt-8 border-l-4 border-bt-red bg-bt-surface px-4 py-3 text-white">
            {error}
          </p>
        )}

        {people.length > 0 && (
          <div className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-2 text-bt-muted">
            Prices in
            <RegionSelect value={region} onChange={onRegionChange} ariaLabel="Pricing region" compact />
            <span className="max-sm:basis-full">You can add join dates and a waitlist later.</span>
          </div>
        )}
      </div>

      {people.length > 0 && (
        // Stays in reach while the friends list is long.
        <div className="sticky bottom-0 z-20 -mx-4 mt-8 flex items-center justify-between gap-x-6 border-t-4 border-bt-red bg-bt-bg px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <p className="font-condensed text-xl font-bold text-white">
            {ready.length} of {FAMILY_SEATS}
            <span className="max-sm:sr-only"> seats filled</span>
          </p>
          <button
            type="button"
            disabled={ready.length === 0 || busy || loading}
            onClick={() =>
              onLaunch({
                region,
                members: ready.map((p) => ({
                  id: p.key,
                  name: p.name,
                  steamUrlOrId: p.steamId64 ?? p.input,
                  isWaitlist: false,
                })),
                waitlist: [],
              })
            }
            className={`min-h-14 cursor-pointer bg-bt-red px-12 font-condensed text-2xl font-bold text-bt-on-accent transition-colors [clip-path:polygon(14px_0,100%_0,calc(100%_-_14px)_100%,0_100%)] hover:bg-bt-red-hover disabled:cursor-not-allowed disabled:opacity-60 max-sm:flex-1 max-sm:px-6 ${focus} focus-visible:-outline-offset-4 focus-visible:outline-bt-on-accent`}
          >
            {loading ? "Loading your board" : "See our board"}
          </button>
        </div>
      )}

      <div className="mt-16">
        <SteamFamilyFaq />
      </div>
    </section>
  );
}
