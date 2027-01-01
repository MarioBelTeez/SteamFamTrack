import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Bell, Database, KeyRound, ShieldCheck, Trash2, Users } from "lucide-react";
import { FAMILIES_OPEN_DAY } from "@/lib/family-page";

export const metadata: Metadata = {
  title: "Privacy & Steam API Data Policy",
  description:
    "How SteamFT uses the Steam Web API, what account data is stored, and how you can delete your saved Steam Family at any time.",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen flex flex-col bg-bt-bg text-bt-ink relative overflow-x-clip">
      <div
        aria-hidden="true"
        className="dot-grid pointer-events-none fixed inset-0 z-0 opacity-75"
      />

      <header className="sticky top-0 z-30 bg-bt-bg/95 backdrop-blur-md border-b border-bt-border">
        <div className="h-[2px] w-full bg-bt-red" />
        <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-condensed text-sm font-bold uppercase tracking-wider text-bt-muted hover:text-bt-red transition-colors"
          >
            <ArrowLeft className="h-4 w-4 text-bt-red" />
            <span>Back to SteamFT</span>
          </Link>
          <span className="font-sans text-[11px] text-bt-dim font-medium">
            Privacy &amp; API compliance
          </span>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-4xl flex-1 px-4 sm:px-6 py-10 space-y-6">
        <div className="space-y-2 border-b border-bt-border pb-6">
          <div className="font-sans text-[11px] text-bt-red font-medium">
            Transparency · Steam Web API
          </div>
          <h1 className="font-display text-4xl sm:text-5xl tracking-wider uppercase text-white leading-none">
            Privacy &amp; Data Policy
          </h1>
          <p className="text-sm text-bt-muted max-w-2xl leading-relaxed">
            SteamFT is an open-source (AGPL-3.0) community utility built by
            BelTeez Studio. We only request and store the minimum public Steam
            identifiers needed to analyze your Steam Family.
          </p>
        </div>

        <section className="sft-panel bg-bt-border">
          <div className="bg-bt-surface p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <KeyRound className="h-4 w-4 text-bt-red shrink-0" />
              <h2 className="font-condensed text-lg font-bold uppercase tracking-wider text-white">
                1. Steam OpenID 2.0 Sign-In (No Passwords Ever)
              </h2>
            </div>
            <p className="text-sm text-bt-muted leading-relaxed">
              Signing in redirects you to Valve&apos;s official{" "}
              <span className="font-mono text-white">steamcommunity.com</span>{" "}
              OpenID login page. SteamFT never sees or receives your Steam
              username, password, email address, Steam Guard codes, or payment
              details — only your public 17-digit{" "}
              <span className="font-mono text-white">SteamID64</span>. Your
              browser stores a signed,{" "}
              <span className="font-mono text-white">httpOnly</span> session
              cookie so you stay signed in across visits.
            </p>
          </div>
        </section>

        <section className="sft-panel bg-bt-border">
          <div className="bg-bt-surface p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <Database className="h-4 w-4 text-bt-red shrink-0" />
              <h2 className="font-condensed text-lg font-bold uppercase tracking-wider text-white">
                2. What Data Is Accessed &amp; Stored
              </h2>
            </div>
            <ul className="space-y-2 text-sm text-bt-muted list-disc pl-5 leading-relaxed">
              <li>
                <span className="font-semibold text-white">
                  Preview Sandbox (no sign-in):
                </span>{" "}
                Stateless. Public Steam profile summaries, owned games, and
                public wishlists are fetched on demand from the Steam Web API
                and are not saved to our database.
              </li>
              <li>
                <span className="font-semibold text-white">
                  Saved Steam Families:
                </span>{" "}
                When you explicitly save a family while signed in, we store the
                family name, chosen pricing region, owner SteamID64, member
                SteamID64s/display names/join dates, and recorded weekly/monthly
                contribution snapshots. A family&apos;s dashboard, cart, waitlist
                and history are private to the owner and listed family/waitlist
                members.
              </li>
              <li>
                <span className="font-semibold text-white">
                  Public leaderboards:
                </span>{" "}
                Once a week we count the players and families saved on SteamFT.
                Anyone can see the results on{" "}
                <a href="/leaderboards" className="text-bt-red hover:underline">
                  steamft.com/leaderboards
                </a>
                : for a player, their Steam name, picture, a link to their Steam
                profile, number of games, library value, hours played and most
                played game; for a family, its name, totals and most played
                game. We can only count libraries that are public on Steam. You
                can hide yourself, and an owner can hide their family, on that
                page at any time. Counts are deleted after 90 days.
              </li>
              <li>
                <span className="font-semibold text-white">
                  Public family pages:
                </span>{" "}
                From {FAMILIES_OPEN_DAY} 2027 anyone can open a saved family from
                the leaderboards, or earlier if its owner opens it. The page
                shows the family&apos;s name, the Steam names, pictures and
                profile links of its members, what each member&apos;s games are
                worth, and the games they share. It doesn&apos;t show the
                waitlist, cart, purchases, history or names typed in by the
                owner, and search engines are asked not to list it. The owner
                can keep it private at any time in Manage family. If you hide
                yourself from the leaderboards you are left out of your
                family&apos;s page too. A family without an owner stays private.
              </li>
              <li>
                <span className="font-semibold text-white">
                  Discord Bot &amp; Activity Linking:
                </span>{" "}
                If you link Discord via <span className="font-mono text-white">/link</span>{" "}
                or the Discord Activity, we store a mapping between your Discord
                user ID and your verified SteamID64 so slash commands can load
                your private family.
              </li>
              <li>
                <span className="font-semibold text-white">
                  Store Price Cache &amp; Browser Preferences:
                </span>{" "}
                Non-personal Steam Store game prices and Family Sharing flags
                (Category 62) are cached for up to 7 days to respect Steam API
                rate limits. Your selected color theme, starred games, and local
                claim notes are saved only in your browser&apos;s{" "}
                <span className="font-mono text-white">localStorage</span>. So is a family you put together but haven&apos;t saved, for two weeks at most.
              </li>
            </ul>
          </div>
        </section>

        <section className="sft-panel bg-bt-border">
          <div className="bg-bt-surface p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <Users className="h-4 w-4 text-bt-red shrink-0" />
              <h2 className="font-condensed text-lg font-bold uppercase tracking-wider text-white">
                3. LFG Matching (Looking for a Family)
              </h2>
            </div>
            <p className="text-sm text-bt-muted leading-relaxed">
              LFG is optional. If you join the pool, we store the country you
              confirm for your Steam store, your Discord user ID and username,
              whether you are in the BelTeez Studio Discord server, the app IDs
              of the games you own and the games on your wishlist, and, for
              families, the open seats and unlock dates the owner enters. Match
              history (who was suggested to whom, and each side&apos;s answer)
              is kept as IDs and timestamps; open matches expire after 7 days.
              For a family listing we read the games of the owner and of the
              members who confirmed through the family&apos;s invite link only;
              we never read the library of a member who has not confirmed.
            </p>
            <p className="text-sm text-bt-muted leading-relaxed">
              We use this only to suggest matches with people in the same
              country. Match cards are anonymous: nobody sees your Discord
              username or Steam profile until both sides accept. Solo players
              and family owners must keep their Steam profile, game details
              and wishlist public; a confirmed member who is private is simply
              left out of the family&apos;s games.
            </p>
            <p className="text-sm text-bt-muted leading-relaxed">
              You can pause or leave the pool at any time on{" "}
              <a href="/lfg" className="text-bt-red hover:underline">
                steamft.com/lfg
              </a>
              . Leaving deletes your LFG profile and any open matches.
            </p>
            <p className="text-sm text-bt-muted leading-relaxed">
              A full family can list to replace one member. Which member is
              visible only to the family owner and, if the owner chooses to
              tell them, to that member through a notice in their inbox. It
              never appears on a match card. Join dates are optional when you
              save a family; they are needed only to list on LFG, where they
              are used to work out when a seat unlocks.
            </p>
          </div>
        </section>

        <section className="sft-panel bg-bt-border">
          <div className="bg-bt-surface p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 text-bt-red shrink-0" />
              <h2 className="font-condensed text-lg font-bold uppercase tracking-wider text-white">
                4. Inbox &amp; Notifications
              </h2>
            </div>
            <p className="text-sm text-bt-muted leading-relaxed">
              When something on SteamFT needs your answer, for example a family
              owner adding you to their waitlist, it shows up under the bell in
              the page header. For each item we store your Steam ID, the type of
              item, the family it refers to, when it was created, seen and
              finished, and whether a Discord message about it was sent. An
              inbox item holds no game library data.
            </p>
            <p className="text-sm text-bt-muted leading-relaxed">
              If you linked Discord and joined the BelTeez Studio server, the
              SteamFT bot sends you one short direct message saying there is a
              new item. It never names the family or the owner. Removing
              yourself from a waitlist closes the item. Closed items stay as a
              record without any game data, and you can ask for yours to be
              removed on GitHub.
            </p>
          </div>
        </section>

        <section className="sft-panel bg-bt-border">
          <div className="bg-bt-surface p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <Trash2 className="h-4 w-4 text-bt-red shrink-0" />
              <h2 className="font-condensed text-lg font-bold uppercase tracking-wider text-white">
                5. Data Deletion &amp; Control
              </h2>
            </div>
            <p className="text-sm text-bt-muted leading-relaxed">
              Family owners can permanently delete their saved family group and
              all associated snapshots at any time using the{" "}
              <span className="font-semibold text-white">Delete Family</span>{" "}
              button in the dashboard sidebar. You can sign out at any time to
              clear your session cookie, or open an issue on{" "}
              <a
                href="https://github.com/MarioBelTeez/SteamFamTrack/issues"
                target="_blank"
                rel="noopener noreferrer"
                className="text-bt-red hover:underline"
              >
                GitHub
              </a>{" "}
              if you need a Discord link record removed.
            </p>
          </div>
        </section>

        <section className="sft-panel bg-bt-border">
          <div className="bg-bt-surface p-6 space-y-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-bt-red shrink-0" />
              <h2 className="font-condensed text-lg font-bold uppercase tracking-wider text-white">
                6. Valve Trademark &amp; Non-Affiliation Disclaimer
              </h2>
            </div>
            <p className="text-sm text-bt-muted leading-relaxed">
              SteamFT is{" "}
              <span className="font-semibold text-white">
                not affiliated with, endorsed by, sponsored by, or officially
                connected to Valve Corporation
              </span>
              . Steam and the Steam logo are trademarks and/or registered
              trademarks of Valve Corporation in the U.S. and/or other
              countries. All game titles, cover art, pricing, and metadata are
              the property of their respective publishers and are provided on an
              &ldquo;as-is&rdquo; basis via the Steam Web API.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
