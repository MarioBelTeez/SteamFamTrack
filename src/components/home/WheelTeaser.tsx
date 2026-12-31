"use client";

import { useEffect, useState } from "react";
import "@/components/spin/spin.css";
import { SAMPLE_FAMILY } from "@/lib/sample-family";
import { SPIN_EASING, landingRotation, polar, slicePath, wheelSlices } from "@/lib/wheel";

const ART = "https://shared.fastly.steamstatic.com/store_item_assets/steam/apps";
/** Games nobody in the example family owns yet. */
const GAMES = [
  { appid: 1174180, name: "Red Dead Redemption 2" },
  { appid: 1086940, name: "Baldur's Gate 3" },
  { appid: 1593500, name: "God of War" },
];

/** The fewer games someone added, the bigger their slice. */
const SLICES = wheelSlices(
  Object.fromEntries(SAMPLE_FAMILY.map(({ name, games }) => [name, 1 / games])),
  SAMPLE_FAMILY.map(({ name }) => name)
);
const LAST = SLICES[SLICES.length - 1].memberId;

const PAINT = [
  { fill: "#f6f2f3", ink: "#08060a" },
  { fill: "#08060a", ink: "#f6f2f3" },
  { fill: "var(--bt-red)", ink: "var(--bt-on-accent)" },
];

const shortName = (name: string) => name.replace(/_.*/, "");

/** Whose slice a number from 0 to 1 falls in, so bigger slices win more often. */
function pickName(roll: number): string {
  let left = roll;
  for (const s of SLICES) {
    left -= s.odds;
    if (left < 0) return s.memberId;
  }
  return LAST;
}

/** A wheel anyone can spin before they have a family here. */
export function WheelTeaser() {
  const [turn, setTurn] = useState(() => landingRotation(SLICES, LAST, { turns: 0, fraction: 0.5 }));
  const [game, setGame] = useState(0);
  const [spinning, setSpinning] = useState(false);
  /** Who the wheel stops on. Only shown once it has stopped. */
  const [buyer, setBuyer] = useState<string | null>(null);

  // Three big pictures far down the page: they wait until the page itself works.
  const [pictures, setPictures] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setPictures(true), 0);
    return () => window.clearTimeout(id);
  }, []);

  const spin = () => {
    if (spinning) return;
    const winner = pickName(Math.random());
    if (buyer) setGame((game + 1) % GAMES.length);
    setBuyer(winner);
    setSpinning(true);
    setTurn(
      landingRotation(SLICES, winner, { turns: 4, fraction: 0.15 + Math.random() * 0.7, from: turn })
    );
  };
  const paid = !spinning && buyer;
  const winner = SAMPLE_FAMILY.find((m) => m.name === paid);

  return (
    <section
      aria-labelledby="wheel-title"
      className="relative isolate h-[min(56rem,92svh)] min-h-[42rem] overflow-hidden bg-[#08060a] text-[#f6f2f3]"
    >
      {pictures && GAMES.map(({ appid }, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={appid}
          src={`${ART}/${appid}/library_hero.jpg`}
          alt=""
          loading="lazy"
          decoding="async"
          className={`absolute inset-0 -z-20 h-full w-full object-cover object-[50%_30%] transition-opacity duration-200 ${
            i === game ? "opacity-100" : "opacity-0"
          }`}
        />
      ))}
      <span className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,#08060a_36%,#08060a4d_80%)] md:bg-[linear-gradient(90deg,#08060af0,#08060ab3_38%,#08060a1a_70%)]" />

      <svg
        viewBox="-500 -500 1000 1000"
        aria-hidden="true"
        className="absolute left-[8vw] top-0 aspect-square w-[150vw] -translate-y-[40%] overflow-visible md:left-[max(48%,calc(100%-60rem))] md:top-1/2 md:w-[min(66rem,78vw)] md:-translate-y-1/2"
      >
        {/* Turned a quarter, so the pointer sits on the left and names read straight there. */}
        <g transform="rotate(-90)">
          <circle r="498" fill="#08060a" />
          <circle r="486" fill="#f6f2f3" />
          <g
            style={{
              transform: `rotate(${turn}deg)`,
              transition: spinning ? `transform 4200ms ${SPIN_EASING}` : "none",
            }}
            onTransitionEnd={(e) => e.target === e.currentTarget && setSpinning(false)}
          >
            {SLICES.map((s, i) => {
              const { fill, ink } = PAINT[i % PAINT.length];
              const middle = (s.startDeg + s.endDeg) / 2;
              const at = polar(middle, 396);
              return (
                <g
                  key={s.memberId}
                  className={`transition-opacity duration-200 ${paid && paid !== s.memberId ? "opacity-35" : ""}`}
                >
                  <path d={slicePath(s.startDeg, s.endDeg, 468)} fill={fill} stroke="#08060a" strokeWidth="6" />
                  <g
                    transform={`translate(${at.x.toFixed(2)} ${at.y.toFixed(2)}) rotate(${(middle + 90).toFixed(2)})`}
                  >
                    <image href={SAMPLE_FAMILY[i].avatar} x="-46" y="-46" width="92" height="92" />
                    <rect x="-46" y="-46" width="92" height="92" fill="none" stroke={ink} strokeWidth="5" />
                    <text x="64" y="19" fill={ink} fontSize={i === 0 ? 46 : 56} className="font-display">
                      {shortName(s.memberId)}
                    </text>
                  </g>
                </g>
              );
            })}
            <circle r="62" fill="#08060a" stroke="#f6f2f3" strokeWidth="8" />
          </g>
        </g>
        <path d="M-534 -48L-422 0L-534 48L-508 0Z" fill="var(--bt-red)" stroke="#f6f2f3" strokeWidth="8" />
      </svg>

      {/* The same slash that names the buyer on the real spin screen. */}
      <div className="spin-won sft-home-won" role="status">
        {winner && (
          <div key={turn}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={winner.avatar} alt="" />
            <span className="spin-won-name">{shortName(winner.name)}</span> <em>buys it</em>
          </div>
        )}
      </div>

      <div className="absolute inset-x-4 bottom-8 sm:inset-x-6 md:bottom-[9%] md:right-auto md:w-[44%] lg:left-8">
        <h2
          id="wheel-title"
          className={`origin-bottom-left -rotate-3 font-display text-[clamp(4.5rem,min(10vw,22svh),13rem)] leading-[0.86] [text-shadow:5px_5px_0_#08060a] ${paid ? "opacity-0" : ""}`}
        >
          Who&apos;s buying?
        </h2>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={GAMES[game].appid}
          src={`${ART}/${GAMES[game].appid}/logo.png`}
          alt={GAMES[game].name}
          loading="lazy"
          className="mt-5 h-[clamp(4.5rem,13svh,8rem)] max-w-[80%] -rotate-3 object-contain object-left md:max-w-[min(85%,34rem)]"
        />
        <p className="mt-5 max-w-[38ch] text-lg leading-snug">
          Put games in a cart and spin for who pays. In fair mode, whoever added the least gets the
          biggest slice.
        </p>
        <button
          type="button"
          onClick={spin}
          aria-disabled={spinning}
          className="mt-6 min-h-16 cursor-pointer bg-[var(--bt-red)] px-12 pt-1 font-display text-5xl leading-none text-[var(--bt-on-accent)] transition-colors [clip-path:polygon(16px_0,100%_0,calc(100%_-_16px)_100%,0_100%)] hover:bg-[var(--bt-red-hover)] focus-visible:outline-4 focus-visible:-outline-offset-8 focus-visible:outline-[var(--bt-on-accent)] aria-disabled:cursor-default aria-disabled:opacity-60"
        >
          {paid ? "Spin again" : "Spin it"}
        </button>
      </div>
    </section>
  );
}
