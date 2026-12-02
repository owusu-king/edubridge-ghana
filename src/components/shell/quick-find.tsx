"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { GraduationCap, Receipt, Search } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { quickFindAction, type QuickRecord } from "@/app/actions/quick-find";
import { cn } from "@/lib/cn";
import { quickFindPages, type QuickPage, type ShellArea } from "./navigation";

/**
 * Quick find (2026-12-01): Ctrl+K (⌘K on a Mac), or the search button in the sidebar or the top bar, opens one box
 * that finds any page the person may open and, in a school, students (name, admission number, a guardian's phone)
 * and receipts (by number). Pages come from the same rules as the sidebar; records from the server, through the
 * Students and Payments services and their permission checks.
 */
const QuickFindContext = createContext<() => void>(() => {});

export function QuickFindProvider({ area, children }: { area: ShellArea; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const show = useCallback(() => setOpen(true), []);
  return (
    <QuickFindContext.Provider value={show}>
      {children}
      <Dialog.Root open={open} onOpenChange={setOpen}>
        {open && <QuickFindPanel area={area} onClose={() => setOpen(false)} />}
      </Dialog.Root>
    </QuickFindContext.Provider>
  );
}

const subscribe = () => () => {};
/** "⌘K" on Apple devices, "Ctrl K" elsewhere (and while the server renders). */
function useShortcutLabel(): string {
  return useSyncExternalStore(
    subscribe,
    () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"),
    () => "Ctrl K",
  );
}

/** Opens quick find: a full-width box in the sidebar, or an icon (the narrowed sidebar, the phone top bar). */
export function QuickFindButton({ compact = false, records }: { compact?: boolean; records: boolean }) {
  const show = useContext(QuickFindContext);
  const shortcut = useShortcutLabel();
  const what = records ? "Find a page, student or receipt" : "Find a page";
  if (compact)
    return (
      <button
        type="button"
        onClick={show}
        aria-label={`${what} (${shortcut})`}
        title={`${what} (${shortcut})`}
        className="mx-auto inline-flex size-9 items-center justify-center rounded-md text-ink-2 transition-colors hover:bg-subtle hover:text-ink"
      >
        <Search aria-hidden="true" className="size-4" strokeWidth={1.75} />
      </button>
    );
  return (
    <button
      type="button"
      onClick={show}
      aria-label={`${what} (${shortcut})`}
      className="flex h-9 w-full items-center gap-2 rounded-md border border-line bg-surface px-2.5 text-sm text-ink-3 transition-colors hover:border-line-strong hover:text-ink-2"
    >
      <Search aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
      <span className="min-w-0 flex-1 truncate text-left">Find…</span>
      <kbd className="rounded border border-line px-1 font-sans text-xs text-ink-3">{shortcut}</kbd>
    </button>
  );
}

interface Option {
  key: string;
  label: string;
  detail?: string;
  href: Route;
  kind: "page" | QuickRecord["kind"];
}

/** Pages matching every word typed, best first: names that start with it, then words in names, then the rest. */
function matchPages(pages: QuickPage[], query: string): QuickPage[] {
  const q = query.trim().toLowerCase();
  if (!q) return pages;
  const words = q.split(/\s+/);
  return pages
    .map((page) => {
      const label = page.label.toLowerCase();
      const hay = `${label} ${page.context ?? ""} ${page.keywords ?? ""}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return null;
      const score = label.startsWith(q) ? 3 : label.split(/\s+/).some((w) => w.startsWith(words[0]!)) ? 2 : 1;
      return { page, score };
    })
    .filter((m): m is { page: QuickPage; score: number } => m !== null)
    .sort((a, b) => b.score - a.score)
    .map((m) => m.page);
}

const MAX_PAGES = 8;

function QuickFindPanel({ area, onClose }: { area: ShellArea; onClose: () => void }) {
  const router = useRouter();
  const listId = useId();
  const pages = useMemo(() => quickFindPages(area), [area]);
  const slug = area.kind === "school" ? area.school.slug : null;
  const [query, setQuery] = useState("");
  const [records, setRecords] = useState<{ q: string; items: QuickRecord[] } | null>(null);
  const [active, setActive] = useState(0);
  const q = query.trim();
  const searching = Boolean(slug) && q.length >= 2 && records?.q !== q;

  // Students and receipts, a moment after typing stops; an older answer never replaces a newer one.
  useEffect(() => {
    if (!slug || q.length < 2) return;
    let current = true;
    const timer = setTimeout(() => {
      quickFindAction(slug, q)
        .then((items) => current && setRecords({ q, items }))
        .catch(() => current && setRecords({ q, items: [] }));
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [slug, q]);

  const sections: { title: string; options: Option[] }[] = [];
  const found = matchPages(pages, q);
  if (found.length)
    sections.push({
      title: "Pages",
      options: (q ? found.slice(0, MAX_PAGES) : found).map((p) => ({
        key: `page:${p.href}`,
        label: p.label,
        detail: p.context,
        href: p.href,
        kind: "page" as const,
      })),
    });
  const fresh = records?.q === q && q.length >= 2 ? records.items : [];
  for (const [kind, title] of [
    ["student", "Students"],
    ["receipt", "Receipts"],
  ] as const) {
    const options = fresh
      .filter((r) => r.kind === kind)
      .map((r) => ({ key: `${kind}:${r.href}`, label: r.label, detail: r.detail, href: r.href, kind }));
    if (options.length) sections.push({ title, options });
  }
  const options = sections.flatMap((s) => s.options);
  const current = Math.min(active, Math.max(options.length - 1, 0));

  const go = (option: Option | undefined) => {
    if (!option) return;
    onClose();
    router.push(option.href);
  };

  useEffect(() => {
    document.getElementById(`${listId}-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [listId, current]);

  let index = -1;
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/30 data-[state=open]:animate-fade-in dark:bg-canvas/70" />
      <Dialog.Content
        aria-describedby={undefined}
        className="fixed top-[10vh] left-1/2 z-50 flex max-h-[80vh] w-[min(38rem,calc(100vw-2rem))] -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-overlay focus:outline-none"
      >
        <Dialog.Title className="sr-only">Quick find</Dialog.Title>
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search aria-hidden="true" className="size-4 shrink-0 text-ink-3" strokeWidth={1.75} />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={options.length ? `${listId}-${current}` : undefined}
            aria-label={slug ? "Find a page, student or receipt" : "Find a page"}
            placeholder={slug ? "Find a page, student or receipt" : "Find a page"}
            value={query}
            maxLength={60}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const step = e.key === "ArrowDown" ? 1 : -1;
                setActive((current + step + options.length) % Math.max(options.length, 1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(options[current]);
              }
            }}
            className="h-12 min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-ink-3 focus:outline-none"
          />
        </div>
        <ul id={listId} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {sections.map((section) => (
            <li key={section.title} role="presentation">
              <p className="px-2.5 pt-2 pb-1 text-xs font-medium text-ink-3">{section.title}</p>
              <ul role="presentation">
                {section.options.map((option) => {
                  index += 1;
                  const i = index;
                  const Icon =
                    option.kind === "student" ? GraduationCap : option.kind === "receipt" ? Receipt : null;
                  return (
                    <li
                      key={option.key}
                      id={`${listId}-${i}`}
                      role="option"
                      aria-selected={i === current}
                      onMouseMove={() => i !== current && setActive(i)}
                      onClick={() => go(option)}
                      className={cn(
                        "flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-base",
                        i === current ? "bg-subtle text-ink" : "text-ink-2",
                      )}
                    >
                      {Icon && (
                        <Icon aria-hidden="true" className="size-4 shrink-0 text-ink-3" strokeWidth={1.75} />
                      )}
                      <span className="min-w-0 flex-1 truncate">{option.label}</span>
                      {option.detail && (
                        <span className="max-w-[55%] shrink-0 truncate text-sm text-ink-3">
                          {option.detail}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
        {(searching || (!options.length && q)) && (
          <p role="status" className="border-t border-line px-4 py-2.5 text-sm text-ink-3">
            {searching ? "Searching students and receipts…" : `Nothing matches “${q}”.`}
          </p>
        )}
        <p className="hidden border-t border-line px-4 py-2 text-xs text-ink-3 sm:block">
          ↑ ↓ to move · Enter to open · Esc to close
        </p>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
