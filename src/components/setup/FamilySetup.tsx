"use client";

import { type FormEvent, type MouseEvent, useCallback, useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import type { SteamSessionUser } from "@/components/FamilyLaunchpad";
import { RegionSelect } from "@/components/RegionSelect";
import { SteamFamilyFaq } from "@/components/SteamFamilyFaq";
import {
  FAMILY_SEATS,
  type SetupPerson,
  hasPerson,
  parseProfiles,
  resolvePerson,
} from "@/lib/setup-people";
import type { FamilyMemberInput, SteamRegion } from "@/lib/types";

interface Friend {
  steamId64: string;
  personaName: string;
  avatarUrl: string;
}

interface FamilySetupProps {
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

const FRIENDS_SHOWN = 18;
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

function personNote(person: SetupPerson): string {
  switch (person.status) {
    case "loading":
      return "Looking them up";
    case "error":
      return person.message ?? "We couldn't find this profile. Check the link.";
    case "private":
      return "Their games are hidden. In Steam's privacy settings, set Game details to Public.";
    default:
      return typeof person.games === "number"
        ? `${person.games.toLocaleString("en")} ${person.games === 1 ? "game" : "games"}`
        : "Ready";
  }
}

/** The first-time page: one box for links, friends to tap, and one button to the board. */
export function FamilySetup({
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
    const first = peopleRef.current[0]?.steamId64;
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

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const links = parseProfiles(text);
    if (links.length === 0) {
      setNote("Paste a Steam profile link first.");
      return;
    }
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
  const full = people.length >= FAMILY_SEATS;
  const query = search.trim().toLowerCase();
  const openFriends = friends.filter(
    (f) => !hasPerson(people, f.steamId64) && f.personaName.toLowerCase().includes(query)
  );
  const shownFriends = showAll || query ? openFriends : openFriends.slice(0, FRIENDS_SHOWN);

  return (
    <section className="mx-auto w-full max-w-5xl py-4 font-sans text-base lg:py-8">
      <h1 className="origin-left -rotate-3 font-display text-[clamp(52px,9vw,108px)] leading-[0.9] text-white [text-shadow:4px_4px_0_var(--bt-red)]">
        Who&apos;s in your family?
      </h1>

      <div className="mt-10 max-w-3xl">
        <p className="max-w-[52ch] text-lg text-bt-muted">
          {steamUser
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
            className={`h-16 cursor-pointer bg-bt-elevated px-8 font-condensed text-xl font-bold text-white transition-colors hover:bg-bt-border disabled:cursor-not-allowed disabled:opacity-60 max-sm:h-14 ${focus}`}
          >
            Add
          </button>
        </form>
        <p id="setup-note" role="status" className="mt-2.5 min-h-6 text-bt-muted">
          {note ?? (full ? "" : "You can paste several links at once.")}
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

        {people.length > 0 && (
          <ul aria-label="Your family" className="mt-8">
            {people.map((person, index) => (
              <li key={person.key} className="sft-seat-in flex items-center gap-4 border-b border-bt-border py-3">
                <Picture name={person.name} url={person.avatarUrl} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-semibold text-white">
                    {person.name}
                    {index === 0 && <span className="font-normal text-bt-muted"> (you)</span>}
                  </p>
                  <p className={person.status === "error" ? "text-white" : "text-bt-muted"}>
                    {personNote(person)}
                  </p>
                </div>
                {person.status === "loading" && (
                  <Loader2 className="h-5 w-5 shrink-0 animate-spin text-bt-muted" aria-hidden="true" />
                )}
                <button
                  type="button"
                  onClick={() => remove(person.key)}
                  aria-label={`Remove ${person.name}`}
                  className={`inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center text-bt-muted hover:text-white ${focus}`}
                >
                  <X className="h-5 w-5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {!full && friendsState === "loading" && (
          <p className="mt-8 flex items-center gap-2.5 text-bt-muted">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            Finding your Steam friends
          </p>
        )}
        {!full && friendsState === "hidden" && (
          <p className="mt-8 text-bt-muted">
            We can&apos;t see your friends list, it&apos;s probably private. Paste their links above instead.
          </p>
        )}
        {!full && friendsState === "ready" && (
          <section aria-labelledby="setup-friends" className="mt-8">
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

        {error && (
          <p role="alert" className="mt-8 border-l-4 border-bt-red bg-bt-surface px-4 py-3 text-white">
            {error}
          </p>
        )}

        {people.length > 0 && (
          <div className="mt-10">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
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
                className={`relative h-[68px] -rotate-2 cursor-pointer px-11 font-condensed text-[26px] font-bold text-bt-on-accent disabled:cursor-not-allowed disabled:opacity-60 max-sm:w-full ${focus}`}
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-0 drop-shadow-[6px_6px_0_rgb(var(--bt-accent-rgb)_/_0.4)]"
                >
                  <span className="absolute inset-0 bg-bt-red [clip-path:polygon(14px_0,100%_0,calc(100%_-_14px)_100%,0_100%)]" />
                </span>
                <span className="relative">
                  {loading ? "Loading your board" : `See our board (${ready.length} of ${FAMILY_SEATS})`}
                </span>
              </button>
              <div className="flex items-center gap-3 text-bt-muted">
                Prices in
                <RegionSelect value={region} onChange={onRegionChange} ariaLabel="Pricing region" compact />
              </div>
            </div>
            <p className="mt-5 max-w-[56ch] text-bt-muted">
              Join dates and a waitlist can wait. Add them later with Edit roster.
            </p>
          </div>
        )}
      </div>

      <div className="mt-16">
        <SteamFamilyFaq />
      </div>
    </section>
  );
}
