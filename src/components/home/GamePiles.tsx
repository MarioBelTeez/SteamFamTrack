import { SAMPLE_FAMILY } from "@/lib/sample-family";

/** How many cases are in public/sample-family/cases.webp, one under the other. */
const CASES = 28;
/** A case stands for about this many games, so the piles keep their real proportions. */
const GAMES_PER_CASE = 9.2;

/** Every case is a game that person really owns. The picture holds them in the family's order. */
const PILES = (() => {
  let art = 0;
  return SAMPLE_FAMILY.map(({ games }) =>
    Array.from({ length: Math.round(games / GAMES_PER_CASE) }, () => art++)
  );
})();

/** How crooked a case lies: percent sideways, degrees. */
const LIE = [
  [2, -0.7],
  [-2.5, 0.5],
  [1, 0.9],
  [-1.5, -0.4],
  [3, 0.3],
  [-0.5, -1],
  [1.5, 0.6],
];

/** Everyone's games as a pile of cases. The tallest pile is the one carrying the family. */
export function GamePiles() {
  return (
    <ol
      aria-label="Our own family, by games they can share"
      className="flex items-end gap-[1.6vw] max-md:gap-3"
    >
      {SAMPLE_FAMILY.map(({ name, games, avatar }, i) => (
        <li
          key={name}
          // A phone has room for three: the one who carries, the runner-up and the slacker.
          className={`min-w-0 flex-1 ${i > 1 && i < SAMPLE_FAMILY.length - 1 ? "max-md:hidden" : ""}`}
        >
          <div className="mb-2.5 flex items-end gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={avatar}
              alt=""
              width={56}
              height={56}
              className="h-11 w-11 shrink-0 -rotate-3 border-2 border-[#f6f2f3] object-cover md:h-14 md:w-14 max-lg:hidden"
            />
            <span className="min-w-0">
              <span className="block whitespace-nowrap font-condensed text-lg font-bold leading-tight xl:text-xl">
                {name}
              </span>
              <span className="block font-display text-[clamp(2.6rem,3.8vw,5rem)] leading-[0.8] tabular-nums">
                {games}
                <span className="sr-only"> games</span>
              </span>
            </span>
          </div>
          <div aria-hidden="true">
            {PILES[i].map((art, n) => {
              const [shift, tilt] = LIE[art % LIE.length];
              return (
                <span
                  key={art}
                  className="sft-case"
                  style={{
                    backgroundPosition: `0 ${((art / (CASES - 1)) * 100).toFixed(3)}%`,
                    transform: `translateX(${shift}%) rotate(${tilt}deg)`,
                    animationDelay: `${(PILES[i].length - 1 - n) * 40 + i * 25}ms`,
                  }}
                />
              );
            })}
          </div>
        </li>
      ))}
    </ol>
  );
}
