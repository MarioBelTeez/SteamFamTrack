import { SAMPLE_FAMILY } from "@/lib/sample-family";

/** Game cases in public/sample-family/cases.webp, stacked in one picture so the page stays light. */
const CASES = 48;

interface Case {
  art: number;
  shift: number;
  tilt: number;
}

/** A fixed shuffle: the server and the browser must draw the same piles. */
const PILES: Case[][] = (() => {
  let seed = 7;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return SAMPLE_FAMILY.map(({ games }) => {
    let last = -1;
    return Array.from({ length: games }, () => {
      let art = Math.floor(next() * CASES);
      if (art === last) art = (art + 1) % CASES;
      last = art;
      return {
        art,
        shift: Math.round((next() - 0.5) * 70) / 10,
        tilt: Math.round((next() - 0.5) * 7) / 10,
      };
    });
  });
})();

/** Everyone's games as a pile of cases. The tallest pile is the one carrying the family. */
export function GamePiles() {
  return (
    <ol
      aria-label="An example family, by games added"
      className="flex items-end gap-[1.6vw] max-md:gap-1.5"
    >
      {SAMPLE_FAMILY.map(({ name, games, avatar }, i) => (
        <li
          key={name}
          className="sft-pile-up min-w-0 flex-1"
          style={{ animationDelay: `${(SAMPLE_FAMILY.length - 1 - i) * 45}ms` }}
        >
          <div className="mb-1.5 flex items-end gap-2.5 max-md:flex-col max-md:items-start max-md:gap-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={avatar}
              alt=""
              width={48}
              height={48}
              className="h-9 w-9 -rotate-3 border-2 border-[#f6f2f3] object-cover md:h-12 md:w-12"
            />
            <span className="sr-only">{name}</span>
            <span className="font-display text-[clamp(2.1rem,4.4vw,5.5rem)] leading-[0.8] tabular-nums">
              {games}
              <span className="sr-only"> games</span>
            </span>
          </div>
          <div aria-hidden="true">
            {PILES[i].map((c, n) => (
              <span
                key={n}
                className="sft-case"
                style={{
                  backgroundPosition: `0 ${((c.art / (CASES - 1)) * 100).toFixed(3)}%`,
                  transform: `translateX(${c.shift}%) rotate(${c.tilt}deg)`,
                }}
              />
            ))}
          </div>
        </li>
      ))}
    </ol>
  );
}
