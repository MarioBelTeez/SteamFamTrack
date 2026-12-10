"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronUp, Loader2, Plus, Trash2, UserPlus, X } from "lucide-react";
import { CountryPicker } from "@/components/lfg/CountryPicker";
import { JoinDateGuide } from "@/components/JoinDateGuide";
import { InviteLinkControls } from "@/components/lfg/InviteLinkControls";
import { PrivacyGuide } from "@/components/lfg/PrivacyGuide";
import { DISCORD_SERVER_URL } from "@/lib/community-links";
import { countryName, MAX_FAMILY_MEMBERS, seatsComplete, type LfgVisibility, type OpenSeat } from "@/lib/lfg";
import type { LfgProfileRow } from "@/lib/lfg-store";

interface ListingState {
  family: { id: string; name: string; activeMembers: number };
  members: Array<{ steamId64: string | null; name: string; visibility: LfgVisibility; confirmed: boolean }>;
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

export function SeatListingCard({ familyId, slug }: { familyId: string; slug: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<ListingState | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  const [seats, setSeats] = useState<OpenSeat[]>([{ unlocksOn: null }]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/lfg/family-listing", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Couldn't load your listing.");
      const next = data as ListingState;
      setState(next);
      if (next.listing) {
        setCountry(next.listing.country);
        setSeats(next.listing.openSeats ?? [{ unlocksOn: null }]);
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

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/lfg/family-listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country, openSeats: seats }),
      });
      const data = await res.json();
      if (!res.ok) {
        const names = Array.isArray(data?.privateMembers)
          ? ` Not public: ${data.privateMembers.join(", ")}.`
          : Array.isArray(data?.pendingMembers)
            ? ` Waiting for: ${data.pendingMembers.join(", ")}.`
            : "";
        setError(`${data?.error ?? "Couldn't save your listing."}${names}`);
        return;
      }
      setState((prev) => (prev ? { ...prev, listing: data.listing as LfgProfileRow } : prev));
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!window.confirm("Remove your family's open-seat listing?")) return;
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
  const privateMembers = state?.members.filter((m) => !m.visibility.allPublic) ?? [];
  const firstPrivate = privateMembers[0];
  const pendingMembers = state?.members.filter((m) => !m.confirmed) ?? [];
  const discordHref = `/api/auth/discord?returnTo=${encodeURIComponent(RETURN_TO)}`;
  const ready =
    Boolean(country) &&
    seatsComplete(seats) &&
    privateMembers.length === 0 &&
    pendingMembers.length === 0 &&
    state?.discord.linked === true &&
    state.discord.belteezMember === true;

  return (
    <div className="p5-frame bg-bt-border" data-family-id={familyId}>
      <div className="bg-bt-surface p-4 space-y-3">
        <button type="button" onClick={toggle} className="cursor-pointer flex w-full items-center justify-between gap-2 text-left">
          <span className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-bt-red" />
            <span className="font-condensed text-sm font-bold uppercase tracking-[0.18em] text-white">
              {state?.listing ? "Your open seats are listed" : "List your open seats"}
            </span>
          </span>
          {open ? <ChevronUp className="h-4 w-4 text-bt-muted" /> : <ChevronDown className="h-4 w-4 text-bt-muted" />}
        </button>

        {!open && !state?.listing && (
          <p className="text-xs text-bt-muted">Let players in your country who want your games find your family.</p>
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
                <ul className="space-y-1">
                  {(state.listing.openSeats ?? []).map((seat, i) => (
                    <li key={i}>Seat {i + 1}: {formatSeat(seat)}</li>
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
                  <div className="font-condensed text-xs font-bold uppercase tracking-[0.18em] text-white">Every member must be fully public and confirmed</div>
                  <ul className="space-y-1 text-xs">
                    {state.members.map((m) => (
                      <li key={`${m.steamId64}-${m.name}`} className="flex items-center gap-2 text-bt-muted">
                        {m.visibility.allPublic ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <X className="h-3.5 w-3.5 text-bt-red" />}
                        <span className={m.visibility.allPublic ? "" : "text-white"}>{m.name}</span>
                        {!m.confirmed && (
                          <span className="border border-amber-400/50 px-1.5 py-0.5 font-condensed text-[10px] font-bold uppercase tracking-wider text-amber-300">
                            Waiting for confirmation
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                  {firstPrivate && (
                    <PrivacyGuide visibility={firstPrivate.visibility} checking={loading} onRecheck={() => void load()} />
                  )}
                  {pendingMembers.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="text-xs text-bt-muted">
                        Send the invite link to each pending member. They sign in with Steam and confirm.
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

                <div className="space-y-2">
                  <div className="font-condensed text-xs font-bold uppercase tracking-[0.18em] text-white">Store country</div>
                  <CountryPicker value={country} onChange={setCountry} />
                </div>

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
                        <button type="button" className="cursor-pointer text-bt-dim hover:text-white" aria-label={`Remove seat ${i + 1}`} onClick={() => setSeats((prev) => prev.filter((_, j) => j !== i))}>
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
                  {state.listing ? "Save listing" : "List my open seats"}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
