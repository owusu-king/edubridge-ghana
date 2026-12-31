"use client";

import {
  EyeOff,
  FolderOpen,
  MessageSquareText,
  MousePointerClick,
  Navigation,
  Receipt,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { quickFindAction, type QuickRecord } from "@/app/actions/quick-find";
import { initials } from "@/lib/format";
import type { StudentTab } from "@/lib/student-tabs";
import { allowed } from "@/server/authz/permissions";
import { quickFindPages, type ShellArea } from "./navigation";
import { pointedMatches, readPointed, type Pointed } from "./pointed";
import { rankMatches } from "./search-match";

/** Typing "fees" lists the pages that fit best, not the whole menu; more words narrow it. */
const MOST_PAGES = 6;
/** How long typing may rest before the school's records are asked for. */
const TYPING_MS = 200;

interface Match {
  key: string;
  name: string;
  detail?: string;
  /** At the right end: a class, an amount. */
  end?: string;
  href: Route;
  photo?: string;
  icon?: LucideIcon;
}

/** A quiet icon button in the bar. */
const tool =
  "grid size-7 shrink-0 place-items-center rounded-full pointer-coarse:size-8 text-ink-3 transition-colors hover:bg-subtle hover:text-ink focus-visible:-outline-offset-2";

const TAB_ICONS: Partial<Record<StudentTab, LucideIcon>> = {
  fees: Wallet,
  messages: MessageSquareText,
  records: FolderOpen,
};
const RECORD_ICONS: Partial<Record<QuickRecord["kind"], LucideIcon>> = { receipt: Receipt };

/** What this person can search for, in the order they would look: "Search students, staff, receipts". */
function searchHint(area: ShellArea): string {
  if (area.kind === "platform") return "Search";
  const what = [
    allowed(area, "students.view") && "students",
    allowed(area, "staff.view") && "staff",
    allowed(area, "fees.view") && "receipts",
  ].filter(Boolean);
  return what.length ? `Search ${what.join(", ")}` : "Search";
}

/**
 * The search on every page (2026-12-28), after makolaRev's Ask bar: one soft row at the foot of the window, shown and hidden by
 * the round button at the foot of the sidebar (SearchProvider). In use it dims the page, with matches opening above it
 * as you type. Enter or the arrow keys go to the matches; Escape empties the line, then hides the bar. It finds any page
 * the person may open and, in a school, students, guardians, staff and receipts, each through the same service and
 * permission check as its own page.
 *
 * "Point at something" picks a part of the page instead of typing its name: a student in any list offers that student's
 * page, fees, messages and records; other words are searched for.
 */
export function GlobalSearch({
  area,
  asked,
  onHide,
}: {
  area: ShellArea;
  /** Grows each time the person asks for the bar: the cursor goes to it. */
  asked: number;
  onHide: () => void;
}) {
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<Pointed | null>(null);
  const [pointing, setPointing] = useState(false);
  const [records, setRecords] = useState<{ q: string; items: QuickRecord[] | "failed" } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  /** Enter was pressed before anything was found: go to the first match when it comes. */
  const goWhenFound = useRef(false);
  const pages = useMemo(() => quickFindPages(area), [area]);
  const slug = area.kind === "school" ? area.school.slug : null;
  const typed = term.trim();
  // Something pointed at that leads nowhere by itself is searched for by its words.
  const q = typed || (target && !target.href ? target.name.replace(/…$/, "") : "");

  // The school's records, a moment after typing rests; an older answer never replaces a newer one.
  useEffect(() => {
    if (!slug || q.length < 2) return;
    let current = true;
    const timer = setTimeout(() => {
      quickFindAction(slug, q)
        .then((items) => current && setRecords({ q, items }))
        .catch(() => current && setRecords({ q, items: "failed" }));
    }, TYPING_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [slug, q]);

  // Asked for: the cursor goes to the line.
  useEffect(() => {
    if (asked === 0) return;
    // The bar is fixed on screen: the page behind it stays where it is.
    input.current?.focus({ preventScroll: true });
  }, [asked]);

  // A phone's keyboard covers the foot of the window: while in use, the bar stands on the keyboard.
  useEffect(() => {
    const view = window.visualViewport;
    const bar = form.current;
    if (!open || !view || !bar) return;
    const place = () =>
      bar.style.setProperty(
        "--keyboard",
        `${Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop))}px`,
      );
    place();
    view.addEventListener("resize", place);
    view.addEventListener("scroll", place);
    return () => {
      view.removeEventListener("resize", place);
      view.removeEventListener("scroll", place);
      bar.style.removeProperty("--keyboard");
    };
  }, [open]);

  // A press anywhere else closes it.
  useEffect(() => {
    if (!open) return;
    const onPress = (event: PointerEvent) => {
      if (!form.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPress);
    return () => document.removeEventListener("pointerdown", onPress);
  }, [open]);

  const answered = records?.q === q ? records.items : null;
  const waiting = Boolean(slug) && q.length >= 2 && answered === null;
  const pointed = target ? pointedMatches(target, area) : [];
  const found: Match[] = [
    ...(typed ? rankMatches(pointed, typed) : pointed).map((match) => ({
      key: `pointed:${match.href}`,
      name: match.label,
      detail: match.context,
      href: match.href,
      icon: match.tab && TAB_ICONS[match.tab],
    })),
    ...rankMatches(pages, q)
      .slice(0, MOST_PAGES)
      .map((page) => ({
        key: `page:${page.href}`,
        name: page.label,
        detail: page.context ?? "Page",
        href: page.href,
        icon: page.icon,
      })),
    ...(Array.isArray(answered) ? answered : []).map((record) => ({
      key: `${record.kind}:${record.href}:${record.label}`,
      name: record.label,
      detail: record.detail,
      end: record.end,
      href: record.href,
      photo: record.photo,
      icon: RECORD_ICONS[record.kind],
    })),
  ];

  const count = found.length;
  useEffect(() => {
    if (!goWhenFound.current || count === 0) return;
    goWhenFound.current = false;
    form.current?.querySelector<HTMLAnchorElement>("a")?.focus();
  }, [count]);

  const links = () => [...(form.current?.querySelectorAll<HTMLAnchorElement>("a") ?? [])];
  const finish = () => {
    setOpen(false);
    setTerm("");
    setTarget(null);
  };
  const hide = () => {
    onHide();
    // Back to the button that showed it: the sidebar's, or the top bar's on a phone.
    [...document.querySelectorAll<HTMLElement>("[data-search-button]")]
      .find((button) => button.offsetParent !== null)
      ?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (term || target) {
        finish();
        input.current?.focus();
      } else hide();
    } else if (event.key === "Backspace" && target && term === "" && event.target === input.current) {
      setTarget(null);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const all = links();
      if (all.length === 0) return;
      event.preventDefault();
      // The matches stand above the line: up from it is the nearest one, and down from that is the line again.
      const at = all.indexOf(document.activeElement as HTMLAnchorElement);
      if (event.key === "ArrowUp") (at < 0 ? all.at(-1) : all[Math.max(at - 1, 0)])?.focus();
      else (all[at + 1] ?? input.current)?.focus();
    }
  };

  return (
    <>
      {open && (
        <div aria-hidden="true" className="fixed inset-0 z-30 animate-fade-in bg-overlay print:hidden" />
      )}
      <form
        ref={form}
        role="search"
        aria-label={slug ? "Search the school" : "Search the platform"}
        hidden={pointing}
        onSubmit={(event) => {
          event.preventDefault();
          setOpen(true);
          // To the first match (a phone's keyboard closes and shows them all).
          const first = links()[0];
          (first ?? input.current)?.focus();
          goWhenFound.current = !first && waiting;
        }}
        onBlur={(event) => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}
        onKeyDown={onKeyDown}
        className="search-dock fixed bottom-[calc(var(--keyboard,0px)+var(--dock,0px)+max(0.75rem,env(safe-area-inset-bottom)))] left-1/2 z-30 flex h-10 w-[min(21rem,calc(100vw-1.5rem))] -translate-x-1/2 animate-dock-in items-center gap-0.5 rounded-full border border-line bg-raised pr-1.5 pl-4 shadow-popover transition-colors focus-within:border-line-strong print:hidden"
      >
        {target && (
          <span className="mr-1.5 -ml-2 inline-flex h-6 max-w-32 shrink-0 items-center gap-1 rounded-full bg-subtle pr-1 pl-2 text-xs text-ink">
            <MousePointerClick aria-hidden="true" className="size-3.5 shrink-0" strokeWidth={1.75} />
            <span className="truncate" title={target.name}>
              {target.name}
            </span>
            <button
              type="button"
              aria-label={`Stop pointing at ${target.name}`}
              onClick={() => {
                setTarget(null);
                input.current?.focus();
              }}
              className="grid size-[1.125rem] shrink-0 place-items-center rounded-full text-ink-3 hover:bg-line hover:text-ink"
            >
              <X aria-hidden="true" className="size-3" />
            </button>
          </span>
        )}
        <input
          ref={input}
          type="search"
          placeholder={target ? "What about it?" : searchHint(area)}
          aria-label={searchHint(area)}
          aria-keyshortcuts="Control+K Meta+K"
          autoComplete="off"
          enterKeyHint="search"
          maxLength={60}
          value={term}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setTerm(event.target.value);
            setOpen(true);
            goWhenFound.current = false;
          }}
          // 16px on phones: iPhones zoom the page into anything smaller.
          className="h-full min-w-15 flex-1 bg-transparent pr-1 text-md text-ink outline-none placeholder:text-ink-3 sm:text-sm [&::-webkit-search-cancel-button]:hidden"
        />
        <button
          type="button"
          aria-label="Point at something"
          title="Point at something"
          onClick={() => {
            setOpen(false);
            setPointing(true);
          }}
          className={tool}
        >
          <MousePointerClick aria-hidden="true" className="size-4" strokeWidth={1.75} />
        </button>
        <button type="button" aria-label="Hide" title="Hide" onClick={hide} className={tool}>
          <EyeOff aria-hidden="true" className="size-4" strokeWidth={1.75} />
        </button>
        <button
          type="submit"
          aria-label="Enter"
          title="Enter"
          disabled={!typed && !target}
          className="ml-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-ink text-surface transition-opacity disabled:opacity-40"
        >
          <Navigation aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
        </button>
        <span role="status" className="sr-only">
          {open && found.length > 0 && !waiting ? `${found.length} found` : ""}
        </span>

        {open && (q || found.length > 0) && (
          <div className="absolute inset-x-0 bottom-[calc(100%+0.625rem)] max-h-[min(27.5rem,calc(100dvh-var(--keyboard,0px)-8rem))] origin-bottom animate-search-in overflow-x-hidden overflow-y-auto overscroll-contain rounded-2xl bg-raised p-2 shadow-popover dark:border dark:border-line">
            {found.length > 0 ? (
              <ul aria-label="Search results">
                {found.map((match) => (
                  <li key={match.key}>
                    <Link
                      href={match.href}
                      prefetch={false}
                      onClick={finish}
                      className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 rounded-[0.625rem] p-1.5 pr-3 text-base text-ink outline-none hover:bg-subtle focus-visible:bg-subtle"
                    >
                      <Tile match={match} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{match.name}</span>
                        {match.detail && (
                          <span className="block truncate text-sm text-ink-3">{match.detail}</span>
                        )}
                      </span>
                      {match.end && (
                        <span className="text-sm whitespace-nowrap text-ink-2 tabular-nums">{match.end}</span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status" className="px-3 py-2.5 text-base text-ink-3">
                {waiting
                  ? "Searching…"
                  : answered === "failed"
                    ? "Search is unavailable right now."
                    : "Nothing found."}
              </p>
            )}
            {found.length > 0 && answered === "failed" && (
              <p role="status" className="px-3 py-2.5 text-sm text-ink-3">
                Showing pages only; records are unavailable right now.
              </p>
            )}
          </div>
        )}
      </form>
      {pointing && (
        <Picker
          onDone={(picked) => {
            setPointing(false);
            if (picked) setTarget(picked);
            // Once the bar is back on screen.
            requestAnimationFrame(() => input.current?.focus());
          }}
        />
      )}
    </>
  );
}

/** A person's photo or initials, or what kind of thing it is. */
function Tile({ match }: { match: Match }) {
  const Icon = match.icon;
  return (
    <span
      aria-hidden="true"
      className="grid size-10 place-items-center overflow-hidden rounded-[0.625rem] bg-subtle text-sm font-medium text-ink-3"
    >
      {match.photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- private, access-checked route
        <img
          src={match.photo}
          alt=""
          width={40}
          height={40}
          loading="lazy"
          className="size-full object-cover"
        />
      ) : Icon ? (
        <Icon className="size-[1.125rem]" strokeWidth={1.75} />
      ) : (
        initials(match.name)
      )}
    </span>
  );
}

/**
 * Pointing: an outline follows what is under the pointer until a click picks it. The page's own links and buttons do not
 * act on that click. Escape, or Cancel where there is no keyboard, gives up.
 */
function Picker({ onDone }: { onDone: (picked: Pointed | null) => void }) {
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const hint = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const move = (event: PointerEvent) => {
      const at = document.elementFromPoint(event.clientX, event.clientY);
      if (!at || hint.current?.contains(at)) return setBox(null);
      const r = at.getBoundingClientRect();
      setBox({ left: r.left - 2, top: r.top - 2, width: r.width + 4, height: r.height + 4 });
    };
    // Menus open on the press, before the click.
    const press = (event: Event) => {
      if (!hint.current?.contains(event.target as Node)) event.stopPropagation();
    };
    const pick = (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const at = document.elementFromPoint(event.clientX, event.clientY);
      done.current(!at || hint.current?.contains(at) ? null : readPointed(at));
    };
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      done.current(null);
    };
    document.addEventListener("pointermove", move, true);
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("click", pick, true);
    document.addEventListener("keydown", key, true);
    document.documentElement.style.cursor = "crosshair";
    return () => {
      document.removeEventListener("pointermove", move, true);
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("click", pick, true);
      document.removeEventListener("keydown", key, true);
      document.documentElement.style.cursor = "";
    };
  }, []);
  return createPortal(
    <>
      {box && (
        <div
          aria-hidden="true"
          style={box}
          className="pointer-events-none fixed z-[70] rounded-md border-2 border-accent bg-accent/10 transition-[left,top,width,height] duration-75"
        />
      )}
      <div
        ref={hint}
        role="status"
        className="fixed bottom-6 left-1/2 z-[71] flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 items-center gap-3 rounded-full bg-ink py-1.5 pr-1.5 pl-3.5 text-sm whitespace-nowrap text-surface"
      >
        <span className="pointer-coarse:hidden">Click something on the page</span>
        <span className="hidden pointer-coarse:inline">Tap something on the page</span>
        <button type="button" className="h-7 rounded-full border border-current px-3">
          Cancel
        </button>
      </div>
    </>,
    document.body,
  );
}
