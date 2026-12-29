"use client";

export type BuyStep = "cart" | "budgets" | "spin" | "receipt";

const STEPS: { id: BuyStep; label: string }[] = [
  { id: "cart", label: "Cart" },
  { id: "budgets", label: "Budgets" },
  { id: "spin", label: "Spin" },
  { id: "receipt", label: "Receipt" },
];

/** The four steps of buying together. People can go back to any step they can use. */
export function BuySteps({
  step,
  blocked,
  onStep,
  className = "",
}: {
  step: BuyStep;
  /** Steps that can't be opened yet, with the reason shown on hover. */
  blocked?: Partial<Record<BuyStep, string>>;
  onStep: (step: BuyStep) => void;
  className?: string;
}) {
  return (
    <nav aria-label="Buying steps" className={`buy-steps ${className}`}>
      <ol>
        {STEPS.map(({ id, label }) => (
          <li key={id}>
            <button
              type="button"
              aria-current={id === step ? "step" : undefined}
              disabled={id !== step && Boolean(blocked?.[id])}
              title={id === step ? undefined : blocked?.[id]}
              onClick={() => {
                if (id !== step) onStep(id);
              }}
            >
              {label}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
