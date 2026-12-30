import { ChevronDown } from "lucide-react";
import { STEAM_FAMILY_FAQ } from "@/lib/seo-faq";

export function SteamFamilyFaq() {
  return (
    <div className="mt-12 border-t border-bt-border/80 pt-8">
      <h2 className="mb-6 font-display text-4xl leading-none text-white sm:text-5xl">
        How Steam family tracking works
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {STEAM_FAMILY_FAQ.map((item) => (
          <details
            key={item.question}
            className="group border border-bt-border bg-bt-surface/85 px-4 py-3 open:border-bt-red/60 transition-colors"
          >
            <summary className="cursor-pointer max-lg:min-h-11 list-none flex items-center justify-between gap-3 font-sans text-base font-semibold text-white">
              <span>{item.question}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-bt-red transition-transform group-open:rotate-180" />
            </summary>
            <p className="mt-2.5 border-t border-bt-border/60 pt-2.5 text-base leading-relaxed text-bt-muted">
              {item.answer}
            </p>
          </details>
        ))}
      </div>
    </div>
  );
}
