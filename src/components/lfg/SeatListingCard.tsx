"use client";

import { confirmAction } from "@/components/ConfirmDialog";
import { useState } from "react";
import { Check, ChevronDown, ChevronUp, Loader2, Plus, Trash2, UserPlus, X } from "lucide-react";
import { CountryPicker } from "@/components/lfg/CountryPicker";
import { JoinDateGuide } from "@/components/JoinDateGuide";
import { InviteLinkControls } from "@/components/lfg/InviteLinkControls";
import { PrivacyGuide } from "@/components/lfg/PrivacyGuide";
import { DISCORD_SERVER_URL } from "@/lib/community-links";
import { countryName, MAX_FAMILY_MEMBERS, seatsComplete, type LfgVisibility, type OpenSeat } from "@/lib/lfg";
import { MAX_REPLACEMENTS, replacementSeat } from "@/lib/lfg-replace";
import type { LfgProfileRow } from "@/lib/lfg-store";

interface ListingState {
  family: { id: string; name: string; activeMembers: number };
  members: Array<{
    steamId64: string | null;
    name: string;
    isOwner: boolean;
    /** null when not checked: unconfirmed members are never fetched from Steam. */
    visibility: LfgVisibility | null;
    /** Their games count toward the family's library. */
    sharing: boolean;
    confirmed: boolean;
    joinDate: string | null;
  }>;
  ownerVisibility: LfgVisibility;
  suggestedReplaceSteamId64: string | null;
  listing: LfgProfileRow | null;
  invite: { token: string };
  discord: { linked: boolean; username: string | null; belteezMember: boolean | null };
}

const RETURN_TO = "/";
const btn =
  "cursor-pointer inline-flex items-center gap-1.5 border border-bt-border bg-bt-elevated px-3 py-1.5 font-condensed text-xs font-bold uppercase tracking-wider text-white hover:border-bt-red transition-colors disabled:opacity-40";
const primary =
  "cursor-pointer inline-flex w-full items-center justify-center gap-2 bg-bt-red px-4 py-2.5 font-condensed text-sm font-bold uppercase tracking-wider text-white hover:bg-bt-red-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

function formatSeat(seat: OpenSeat): string {
  return seat.unlocksOn ? `Unlocks ${seat.unlocksOn}` : "Free now";
}

export function SeatListingCard({
  familyId,
  slug,
  memberCount,
}: {
  familyId: string;
  slug: string;
  /** Active members, known before the card loads, so a full family sees the right title straight away. */
  memberCount?: number;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<ListingState | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  const [seats, setSeats] = useState<OpenSeat[]>([{ unlocksOn: null }]);
  const [replaceIds, setReplaceIds] = useState<string[] | null>(null);
  const [notify, setNotify] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/lfg/family-listing", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Couldn't load your listing.");
      const next = data as ListingState;
      setState(next);
      // Keep the owner's own pick across a re-check; otherwise start from the saved or suggested member.
      setReplaceIds(
        (cur) =>
          cur ??
          (next.listing && next.listing.replaceMemberSteamIds.length > 0
            ? next.listing.replaceMemberSteamIds
            : next.suggestedReplaceSteamId64
              ? [next.suggestedReplaceSteamId64]
              : [])
      );
      if (next.listing) {
        setCountry(next.listing.country);
        if (next.listing.replaceMemberSteamIds.length === 0) setSeats(next.listing.openSeats ?? [{ unlocksOn: null }]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load your listing.");
    } finally {
      setLoading(false);
    }
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !state) void load();
  };

  const isFull = (state?.family.activeMembers ?? memberCount ?? 0) >= MAX_FAMILY_MEMBERS;

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/lfg/family-listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isFull
            ? { country, mode: "replace_member", replaceSteamIds: picked, notify }
            : { country, openSeats: seats }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error ?? "Couldn't save your listing.");
        return;
      }
      setState((prev) => (prev ? { ...prev, listing: data.listing as LfgProfileRow } : prev));
      setEditing(false);
      // The notice goes out once per newly chosen member; start the next edit unticked.
      setNotify(false);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    const ok = await confirmAction({
      title: "Remove your listing?",
      body: "Players looking for a family will no longer be matched with yours.",
      confirmLabel: "Remove listing",
    });
    if (!ok) return;
    setSaving(true);
    try {
      const res = await fetch("/api/lfg/family-listing", { method: "DELETE" });
      if (res.ok) {
        setState((prev) => (prev ? { ...prev, listing: null } : prev));
        setEditing(false);
      } else {
        setError("Couldn't remove your listing.");
      }
    } finally {
      setSaving(false);
    }
  };

  const maxSeats = state ? MAX_FAMILY_MEMBERS - state.family.activeMembers : 0;
  const ownerPublic = state?.ownerVisibility.allPublic === true;
  const sharingCount = state?.members.filter((m) => m.sharing).length ?? 0;
  const pendingMembers = state?.members.filter((m) => !m.confirmed) ?? [];
  const missingDates = state?.members.filter((m) => !m.joinDate) ?? [];
  const picked = replaceIds ?? [];
  const chosen = (state?.members ?? []).filter((m) => m.steamId64 !== null && picked.includes(m.steamId64));
  // Read the clock only once members are picked (after the card has loaded), never during the first render.
  const today = chosen.length > 0 ? new Date().toISOString().slice(0, 10) : "";
  const replacePreview = chosen.map((m) => ({
    name: m.name,
    seat: m.joinDate ? replacementSeat(m.joinDate, today) : null,
  }));
  const togglePick = (id: string) =>
    setReplaceIds((cur) => {
      const list = cur ?? [];
      return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
    });
  const listedReplacements = (state?.listing?.replaceMemberSteamIds ?? []).flatMap((id) => {
    const m = state?.members.find((x) => x.steamId64 === id);
    return m ? [m.name] : [];
  });
  const discordHref = `/api/auth/discord?returnTo=${encodeURIComponent(RETURN_TO)}`;
  const choiceReady = isFull
    ? chosen.length > 0 && chosen.length <= MAX_REPLACEMENTS && replacePreview.every((p) => p.seat !== null)
    : seatsComplete(seats);
  const ready =
    Boolean(country) &&
    choiceReady &&
    missingDates.length === 0 &&
    ownerPublic &&
    state?.discord.linked === true &&
    state.discord.belteezMember === true;

  const title = isFull
    ? state?.listing
      ? "Your replacement listing is live"
      : "List to replace a member"
    : state?.listing
      ? "Your open seats are listed"
      : "List your open seats";

  return (
    <div className="sft-panel bg-bt-border" data-family-id={familyId}>
      <div className="bg-bt-surface p-4 space-y-3">
        <button type="button" onClick={toggle} className="cursor-pointer max-lg:min-h-11 flex w-full items-center justify-between gap-2 text-left">
          <span className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-bt-red" />
            <span className="font-condensed text-sm font-bold uppercase tracking-[0.18em] text-white">{title}</span>
          </span>
          {open ? <ChevronUp className="h-4 w-4 text-bt-muted" /> : <ChevronDown className="h-4 w-4 text-bt-muted" />}
        </button>

        {!open && !state?.listing && (
          <p className="text-xs text-bt-muted">
            {isFull
              ? "Full family? Let players in your country who want your games find you when you want to swap a member."
              : "Let players in your country who want your games find your family."}
          </p>
        )}

        {open && (
          <div className="space-y-4">
            {loading && (
              <div className="flex items-center gap-2 text-xs text-bt-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> Checking your members on Steam...
              </div>
            )}
            {error && <div role="alert" className="border border-bt-red/60 bg-bt-red/10 px-3 py-2 text-xs text-white">{error}</div>}

            {state && state.listing && !editing && (
              <div className="space-y-3 text-sm text-bt-muted">
                <div className="text-white">{countryName(state.listing.country)}</div>
                {listedReplacements.length > 0 && (
                  <p>
                    Looking to replace <span className="text-white">{listedReplacements.join(", ")}</span>. Only you can see who.
                  </p>
                )}
                <ul className="space-y-1">
                  {(state.listing.openSeats ?? []).map((seat, i) => (
                    <li key={i}>{`Seat ${i + 1}`}: {formatSeat(seat)}</li>
                  ))}
                </ul>
                <div className="flex gap-2">
                  <button type="button" className={btn} onClick={() => setEditing(true)}>Edit</button>
                  <button type="button" className={btn} disabled={saving} onClick={() => void remove()}>
                    <Trash2 className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              </div>
            )}

            {state && (!state.listing || editing) && (
              <>
                <div className="space-y-2">
                  <div className="font-condensed text-xs font-bold uppercase tracking-[0.18em] text-white">Whose games count</div>
                  <p className="text-xs text-bt-muted">
                    {sharingCount} of {state.members.length} members share their games. Members who haven&apos;t confirmed
                    or aren&apos;t public keep their seat, but their games are left out.
                  </p>
                  <ul className="space-y-1 text-xs">
                    {state.members.map((m) => (
                      <li key={`${m.steamId64}-${m.name}`} className="flex flex-wrap items-center gap-2 text-bt-muted">
                        {m.sharing ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <X className="h-3.5 w-3.5 text-bt-muted" />}
                        <span className={m.sharing ? "text-white" : ""}>{m.name}</span>
                        {!m.confirmed && (
                          <span className="border border-amber-400/50 px-1.5 py-0.5 font-condensed text-[10px] font-bold uppercase tracking-wider text-amber-300">
                            Waiting for confirmation
                          </span>
                        )}
                        {m.confirmed && !m.sharing && (
                          <span className="border border-bt-border px-1.5 py-0.5 font-condensed text-[10px] font-bold uppercase tracking-wider text-bt-muted">
                            Game details private
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                  {!ownerPublic && (
                    <PrivacyGuide visibility={state.ownerVisibility} checking={loading} onRecheck={() => void load()} />
                  )}
                  {pendingMembers.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="text-xs text-bt-muted">
                        To add their games, send the invite link to each pending member. They sign in with Steam and confirm.
                      </p>
                      <InviteLinkControls
                        slug={slug}
                        token={state.invite.token}
                        onRotated={(token) => setState((prev) => (prev ? { ...prev, invite: { token } } : prev))}
                      />
                      <button type="button" className={btn} disabled={loading} onClick={() => void load()}>
                        Re-check
                      </button>
                    </div>
                  )}
                </div>

                {missingDates.length > 0 && (
                  <div className="space-y-2 border border-amber-400/50 bg-amber-400/10 px-3 py-2 text-xs text-white">
                    <p>
                      Add join dates to list: <span className="font-semibold">{missingDates.map((m) => m.name).join(", ")}</span>.
                    </p>
                    <p className="text-bt-muted">
                      Open the member editor, fill in the Join Date column, save, then check again. They are only needed to list on LFG.
                    </p>
                    <JoinDateGuide />
                    <button type="button" className={btn} disabled={loading} onClick={() => void load()}>
                      Check again
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="font-condensed text-xs font-bold uppercase tracking-[0.18em] text-white">Store country</div>
                  <CountryPicker value={country} onChange={setCountry} />
                </div>

                {isFull ? (
                  <div className="space-y-2">
                    <div className="font-condensed text-xs font-bold uppercase tracking-[0.18em] text-white">Members to replace</div>
                    <p className="text-xs text-bt-dim">
                      Pick one or more. Only you can see who. Each vacated seat unlocks one year after that member joined.
                    </p>
                    <ul className="space-y-1.5 text-xs text-bt-muted">
                      {state.members.map((m) => (
                        <li key={`${m.steamId64}-${m.name}-pick`}>
                          <label className="flex flex-wrap items-center gap-2">
                            <input
                              type="checkbox"
                              checked={m.steamId64 !== null && picked.includes(m.steamId64)}
                              disabled={
                                m.steamId64 === null ||
                                (!picked.includes(m.steamId64) && picked.length >= MAX_REPLACEMENTS)
                              }
                              onChange={() => m.steamId64 && togglePick(m.steamId64)}
                            />
                            <span className="text-white">{m.name}</span>
                            <span>{m.joinDate ? `joined ${m.joinDate}` : "no join date"}</span>
                            {m.steamId64 !== null && m.steamId64 === state.suggestedReplaceSteamId64 && (
                              <span className="border border-bt-border px-1.5 py-0.5 font-condensed text-[10px] font-bold uppercase tracking-wider text-bt-muted">
                                Lowest contribution
                              </span>
                            )}
                          </label>
                        </li>
                      ))}
                    </ul>
                    {replacePreview.length === 0 ? (
                      <p className="text-xs text-white">Pick the members you want to replace.</p>
                    ) : (
                      <ul className="space-y-0.5 text-xs text-white">
                        {replacePreview.map((p) => (
                          <li key={p.name}>
                            {replacePreview.length > 1 && <span className="text-bt-muted">{p.name}: </span>}
                            {p.seat
                              ? p.seat.unlocksOn
                                ? `Seat opens on ${p.seat.unlocksOn}`
                                : "Seat is free now"
                              : "Add their join date to see when the seat opens"}
                          </li>
                        ))}
                      </ul>
                    )}
                    <label className="flex items-start gap-2 text-xs text-bt-muted">
                      <input type="checkbox" className="mt-0.5" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
                      <span>
                        <span className="text-white">Tell them.</span> They will see a notice in their SteamFT inbox. Off by default.
                      </span>
                    </label>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="font-condensed text-xs font-bold uppercase tracking-[0.18em] text-white">Open seats</div>
                    <p className="text-xs text-bt-dim">Copy the dates from Steam&apos;s family management page.</p>
                    <JoinDateGuide />
                    {seats.map((seat, i) => (
                      <div key={i} className="flex flex-wrap items-center gap-2 text-xs text-bt-muted">
                        <span className="w-14 text-white">Seat {i + 1}</span>
                        <label className="flex items-center gap-1">
                          <input
                            type="checkbox"
                            checked={seat.unlocksOn === null}
                            onChange={(e) =>
                              setSeats((prev) => prev.map((s, j) => (j === i ? { unlocksOn: e.target.checked ? null : "" } : s)))
                            }
                          />
                          Free now
                        </label>
                        {seat.unlocksOn !== null && (
                          <input
                            type="date"
                            value={seat.unlocksOn}
                            onChange={(e) => setSeats((prev) => prev.map((s, j) => (j === i ? { unlocksOn: e.target.value } : s)))}
                            className="border border-bt-border bg-bt-elevated px-2 py-1 text-white"
                            aria-label={`Seat ${i + 1} unlock date`}
                          />
                        )}
                        {seats.length > 1 && (
                          <button type="button" className="cursor-pointer max-lg:min-h-11 text-bt-dim hover:text-white" aria-label={`Remove seat ${i + 1}`} onClick={() => setSeats((prev) => prev.filter((_, j) => j !== i))}>
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                    {seats.length < maxSeats && (
                      <button type="button" className={btn} onClick={() => setSeats((prev) => [...prev, { unlocksOn: null }])}>
                        <Plus className="h-3.5 w-3.5" /> Add seat
                      </button>
                    )}
                  </div>
                )}

                <div className="space-y-2 text-xs text-bt-muted">
                  {!state.discord.linked ? (
                    <a href={discordHref} className={btn}>Link Discord</a>
                  ) : state.discord.belteezMember !== true ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span>Join the BelTeez Studio server so the bot can DM you matches.</span>
                      <a href={DISCORD_SERVER_URL} target="_blank" rel="noopener noreferrer" className={btn}>Join server</a>
                      <a href={discordHref} className={btn}>Re-check</a>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-emerald-400" /> Discord ready{state.discord.username ? ` (@${state.discord.username})` : ""}
                    </div>
                  )}
                </div>

                <button type="button" className={primary} disabled={!ready || saving} onClick={() => void save()}>
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  {state.listing
                    ? "Save listing"
                    : isFull
                      ? picked.length > 1
                        ? `List to replace ${picked.length} members`
                        : "List to replace a member"
                      : "List my open seats"}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
