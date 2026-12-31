import type { CSSProperties } from "react";

/**
 * The wait before a family is on screen: its name, with red running through it. The name comes
 * from the head script (see lib/start-screen) until the page itself knows it.
 */
export function LoadingScreen({ name, note }: { name?: string; note?: string }) {
  return (
    <div
      role="status"
      className="sft-loading w-full py-16 max-lg:py-10"
      style={name ? ({ "--sft-family": JSON.stringify(name) } as CSSProperties) : undefined}
    >
      <span className="sr-only">Loading</span>
      <div
        aria-hidden="true"
        className="sft-loading-name relative origin-left -rotate-2 break-words font-display text-[clamp(3.5rem,11vw,13rem)] leading-[0.88] text-white"
      />
      {note && <p className="mt-8 font-sans text-lg text-bt-muted">{note}</p>}
    </div>
  );
}
