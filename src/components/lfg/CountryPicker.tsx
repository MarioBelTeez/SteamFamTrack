"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { COUNTRY_CODES, countryName } from "@/lib/lfg";

function flag(code: string): string {
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

export function CountryPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (code: string) => void;
}) {
  const [query, setQuery] = useState("");
  const countries = useMemo(
    () =>
      COUNTRY_CODES.map((code) => ({ code, name: countryName(code) })).sort((a, b) =>
        a.name.localeCompare(b.name)
      ),
    []
  );
  const q = query.trim().toLowerCase();
  const filtered = q
    ? countries.filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q)
    : countries;

  return (
    <div className="space-y-2">
      {value && (
        <div className="flex items-center gap-2 border border-bt-red bg-bt-red/10 px-3 py-2 text-sm text-white">
          <span className="text-lg leading-none">{flag(value)}</span>
          <span className="font-semibold">{countryName(value)}</span>
        </div>
      )}
      <label className="flex items-center gap-2 border border-bt-border bg-bt-elevated px-3 py-2 focus-within:border-bt-red">
        <Search className="h-4 w-4 text-bt-muted" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search countries"
          aria-label="Search countries"
          className="w-full bg-transparent text-sm text-white placeholder:text-bt-dim outline-none"
        />
      </label>
      <ul className="max-h-56 overflow-y-auto border border-bt-border bg-bt-surface" role="listbox">
        {filtered.map((c) => (
          <li key={c.code}>
            <button
              type="button"
              role="option"
              aria-selected={c.code === value}
              onClick={() => onChange(c.code)}
              className={`cursor-pointer max-lg:min-h-11 flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors ${
                c.code === value ? "bg-bt-red/15 text-white" : "text-bt-muted hover:bg-bt-elevated hover:text-white"
              }`}
            >
              <span className="text-base leading-none">{flag(c.code)}</span>
              <span>{c.name}</span>
            </button>
          </li>
        ))}
        {filtered.length === 0 && (
          <li className="px-3 py-2 text-sm text-bt-dim">No country matches that.</li>
        )}
      </ul>
    </div>
  );
}
