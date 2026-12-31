/** A tick for someone who has signed in with Steam themselves. */
export function SignedInMark({ onRed, className }: { onRed?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 26 22" role="img" aria-label="Signed in with Steam" className={`shrink-0 ${className ?? ""}`}>
      <title>Signed in with Steam</title>
      <path d="M5 0h21l-5 22H0z" className={onRed ? "fill-[#fff]" : "fill-[var(--bt-red)]"} />
      <path
        d="M7.5 11.5l4 4 7-9"
        fill="none"
        strokeWidth="3.2"
        className={onRed ? "stroke-[var(--bt-red)]" : "stroke-bt-on-accent"}
      />
    </svg>
  );
}
