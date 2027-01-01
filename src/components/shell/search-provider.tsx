"use client";

import { Search } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { readNavPrefs, saveNavPrefs } from "@/lib/nav-prefs";
import { GlobalSearch } from "./global-search";
import type { ShellArea } from "./navigation";

const SearchContext = createContext<{ shown: boolean; toggle: () => void }>({
  shown: false,
  toggle: () => {},
});

/**
 * Holds the search bar for every page of the shell: whether it is on screen, as the person left it on this device, and
 * Ctrl+K (⌘K on a Mac), which brings it from anywhere.
 */
export function SearchProvider({
  area,
  shown: atFirst,
  children,
}: {
  area: ShellArea;
  shown: boolean;
  children: ReactNode;
}) {
  const [shown, setShown] = useState(atFirst);
  /** How many times it was asked for: each time, the cursor goes to it. */
  const [asked, setAsked] = useState(0);
  const choose = useCallback((next: boolean) => {
    setShown(next);
    if (next) setAsked((n) => n + 1);
    saveNavPrefs({ ...readNavPrefs(), search: next });
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        choose(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choose]);

  const value = useMemo(() => ({ shown, toggle: () => choose(!shown) }), [shown, choose]);
  return (
    <SearchContext value={value}>
      {children}
      {shown && <GlobalSearch area={area} asked={asked} onHide={() => choose(false)} />}
    </SearchContext>
  );
}

/** The round button that shows and hides the search bar: at the foot of the sidebar, in the top bar on a phone. */
export function SearchButton({ className }: { className?: string }) {
  const { shown, toggle } = useContext(SearchContext);
  return (
    <button
      type="button"
      data-search-button
      aria-label="Quick find"
      aria-expanded={shown}
      title="Quick find (Ctrl+K)"
      onClick={toggle}
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-frame-hover hover:text-ink aria-expanded:bg-frame-hover aria-expanded:text-ink",
        className,
      )}
    >
      <Search aria-hidden="true" className="size-[1.125rem]" strokeWidth={1.75} />
    </button>
  );
}
