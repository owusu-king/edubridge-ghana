"use client";

import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { cn } from "@/lib/cn";
import {
  DAY_TIMES,
  dateText,
  deviceToday,
  fullDateText,
  MONTH_NAMES,
  monthCells,
  monthText,
  parseDate,
  parseMonth,
  parseTime,
  shiftDay,
  shiftDayByMonths,
  shiftMonth,
  timeText,
  WEEKDAYS,
} from "@/lib/date-input";
import { Input } from "./field";

/*
 * Date, month and time fields in place of the browser's own (founder, 2026-12-29, after makolaRev): the look of every
 * other field, with a small calendar or a list of times under it. Each can be typed in too ("5/1/2026", the day first).
 * They send what the browser's fields send ("2026-01-05", "2026-01", "21:00"), so forms and the server do not change.
 */

interface CommonProps {
  id?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  name?: string;
  /** Held by the caller, with `onValue`; otherwise the field holds its own, from `defaultValue`. */
  value?: string;
  defaultValue?: string;
  /** Each new choice, "" when emptied. `ok` is false for what is not a date, or is outside `min` and `max`. */
  onValue?: (value: string, ok: boolean) => void;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}

interface Kind {
  show: (value: string) => string;
  read: (text: string) => string | null;
  /** Text that is a whole value, taken while still typing; anything else is read when the person leaves the field. */
  whole: RegExp;
  /** Said when what was typed cannot be read. */
  unread: string;
}

const DATE: Kind = {
  show: dateText,
  read: parseDate,
  whole: /(^|\D)\d{4}$|^\d{4}-\d{2}-\d{2}$/,
  unread: "Type a date like 5/1/2026, or choose one.",
};
const MONTH: Kind = {
  show: monthText,
  read: parseMonth,
  whole: /(^|\D)\d{4}$|^\d{4}-\d{2}$/,
  unread: "Type a month like 1/2026, or choose one.",
};
const TIME: Kind = {
  show: timeText,
  read: parseTime,
  whole: /^\d{1,2}:\d{2}(\s*[ap]\.?m\.?)?$|^\d{1,2}\s*[ap]\.?m\.?$/i,
  unread: "Type a time like 7:30 am, or choose one.",
};

/**
 * The value of a field, and the text in it. What cannot be read is kept, shown and sent as it was typed, so the form
 * says what is wrong; it is never dropped or put back without a word.
 */
function useFieldValue(props: CommonProps, kind: Kind, input: RefObject<HTMLInputElement | null>) {
  const { defaultValue = "", min, max, onValue } = props;
  const [own, setOwn] = useState(defaultValue);
  const [draft, setDraft] = useState<string | null>(null);
  // A new default (what the server sent back, a filter cleared elsewhere) replaces what was here, as in `Select`.
  const [last, setLast] = useState(defaultValue);
  if (defaultValue !== last) {
    setLast(defaultValue);
    setOwn(defaultValue);
    setDraft(null);
  }
  const value = props.value ?? own;

  const problem = useCallback(
    (v: string): string => {
      if (!v) return "";
      if (kind.read(v) !== v) return kind.unread;
      if (min && v < min) return `Choose ${kind.show(min)} or later.`;
      if (max && v > max) return `Choose ${kind.show(max)} or earlier.`;
      return "";
    },
    [kind, min, max],
  );
  const wrong = problem(value);
  useEffect(() => input.current?.setCustomValidity(wrong), [wrong, input]);

  // A form that is reset (React does so after each submission) goes back to the default here too.
  const initial = useRef(defaultValue);
  useEffect(() => {
    initial.current = defaultValue;
  });
  useEffect(() => {
    const form = input.current?.form;
    const reset = () => {
      setOwn(initial.current);
      setDraft(null);
    };
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [input]);

  const commit = (next: string) => {
    if (next === value) return;
    setOwn(next);
    onValue?.(next, problem(next) === "");
  };
  return {
    value,
    wrong,
    text: draft ?? kind.show(value),
    type: (text: string) => {
      setDraft(text);
      if (text.trim() === "") commit("");
      else if (kind.whole.test(text.trim())) {
        const read = kind.read(text);
        if (read) commit(read);
      }
    },
    /** Reads what was typed, when the person leaves the field or presses Enter. */
    settle: () => {
      if (draft === null) return;
      const text = draft.trim();
      commit(text === "" ? "" : (kind.read(text) ?? text));
      setDraft(null);
    },
    pick: (next: string) => {
      setDraft(null);
      commit(next);
    },
  };
}

/** How long the box takes to fade (`--animate-fade-out`). */
const LEAVE_MS = 160;

/**
 * The box under a field: in the browser's top layer, so no dialog or card cuts it off, and above the field where there is
 * more room. A press outside closes it, and Escape closes it without closing the dialog the field is in.
 */
function useBox<Box extends HTMLElement>(refocus: RefObject<HTMLInputElement | null>) {
  const [phase, setPhase] = useState<"closed" | "open" | "leaving">("closed");
  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<Box>(null);
  const open = phase === "open";
  const close = useCallback(() => setPhase((p) => (p === "open" ? "leaving" : p)), []);

  useEffect(() => {
    if (phase !== "leaving") return;
    const timer = setTimeout(() => setPhase("closed"), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  useLayoutEffect(() => {
    const pop = box.current;
    const field = wrap.current;
    if (!open || !pop || !field) return;
    if (!pop.matches(":popover-open")) pop.showPopover();
    const place = () => {
      const at = field.getBoundingClientRect();
      const { offsetHeight: height, offsetWidth: width } = pop;
      let top = at.bottom + 6;
      if (top + height > window.innerHeight - 8)
        top = at.top - 6 - height >= 8 ? at.top - 6 - height : Math.max(8, window.innerHeight - height - 8);
      pop.style.top = `${top}px`;
      pop.style.left = `${Math.max(8, Math.min(at.left, document.documentElement.clientWidth - width - 8))}px`;
    };
    place();
    const moved = (event: Event) => {
      if (!pop.contains(event.target as Node)) place();
    };
    const away = (event: PointerEvent) => {
      if (!field.contains(event.target as Node)) close();
    };
    // Before anything else hears it: a dialog listens for Escape on the document.
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close();
      refocus.current?.focus();
    };
    window.addEventListener("resize", place);
    window.addEventListener("keydown", escape, true);
    document.addEventListener("scroll", moved, true);
    document.addEventListener("pointerdown", away, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("keydown", escape, true);
      document.removeEventListener("scroll", moved, true);
      document.removeEventListener("pointerdown", away, true);
    };
  }, [open, close, refocus]);

  return {
    wrap,
    box,
    open,
    shown: phase !== "closed",
    show: () => setPhase("open"),
    close,
    motion: phase === "leaving" ? "animate-fade-out" : "animate-menu-in",
  };
}

const boxStyle =
  "fixed inset-auto m-0 origin-top rounded-lg border border-line bg-raised text-ink shadow-popover focus:outline-none";
const ring =
  "outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-raised";
const roundButton = cn(
  "grid size-8 shrink-0 place-items-center rounded-md text-ink-2 transition-colors hover:bg-subtle hover:text-ink",
  "disabled:pointer-events-none disabled:text-line-strong [@media(pointer:coarse)]:size-10",
  ring,
);
const cell = (chosen: boolean, now: boolean) =>
  cn(
    "rounded-md text-base tabular-nums transition-colors disabled:pointer-events-none disabled:text-ink-3/50",
    ring,
    chosen
      ? "bg-action font-medium text-on-action"
      : cn(
          "text-ink hover:bg-subtle",
          now && "font-semibold text-accent shadow-[inset_0_0_0_1px_var(--color-line-strong)]",
        ),
  );

type FieldValue = ReturnType<typeof useFieldValue>;

/** The field itself: a text box that opens the box, its icon or the button that empties it, and the value it sends. */
function Box({
  input,
  props,
  field,
  open,
  controls,
  popup,
  active,
  placeholder,
  icon,
  onOpen,
  onLeave,
  onKeyDown,
}: {
  input: RefObject<HTMLInputElement | null>;
  props: CommonProps;
  field: FieldValue;
  open: boolean;
  controls: string | undefined;
  popup: "dialog" | "listbox";
  active?: string;
  placeholder: string;
  icon: ReactNode;
  onOpen: () => void;
  onLeave?: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <>
      <Input
        ref={input}
        id={props.id}
        aria-label={props["aria-label"]}
        aria-describedby={props["aria-describedby"]}
        aria-invalid={props["aria-invalid"] ?? (field.wrong ? true : undefined)}
        title={field.wrong || undefined}
        role="combobox"
        aria-haspopup={popup}
        aria-expanded={open}
        aria-controls={controls}
        aria-activedescendant={active}
        autoComplete="off"
        // A touch opens the calendar, not the phone's keyboard.
        inputMode="none"
        placeholder={placeholder}
        value={field.text}
        required={props.required}
        disabled={props.disabled}
        className="pr-9 text-ellipsis"
        onClick={() => {
          if (!open) onOpen();
        }}
        onChange={(event) => field.type(event.target.value)}
        onBlur={() => {
          field.settle();
          onLeave?.();
        }}
        onKeyDown={onKeyDown}
      />
      {field.value && !props.required && !props.disabled ? (
        <button
          type="button"
          aria-label="Clear"
          onClick={() => {
            field.pick("");
            input.current?.focus();
          }}
          className={cn(
            "absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded-full text-ink-3 transition-colors hover:bg-subtle hover:text-ink",
            ring,
          )}
        >
          <X aria-hidden="true" className="size-4" strokeWidth={1.75} />
        </button>
      ) : (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-ink-3 [&>svg]:size-4"
        >
          {icon}
        </span>
      )}
      {props.name && <input type="hidden" name={props.name} value={field.value} disabled={props.disabled} />}
    </>
  );
}

/** Closes a calendar when the keyboard moves on to something outside the field. */
const leaveTo = (close: () => void) => (event: React.FocusEvent<HTMLDivElement>) => {
  if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
};

/** Down opens the calendar and goes into it; Enter takes what was typed. */
const boxKeys =
  (field: FieldValue, open: boolean, enter: () => void, close: () => void) =>
  (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      enter();
    } else if (event.key === "Enter") {
      field.settle();
      if (!open) return;
      event.preventDefault();
      close();
    }
  };

export function DateInput({
  birthday = false,
  ...props
}: CommonProps & {
  /** The month and the year are chosen from lists, for dates years ago. */
  birthday?: boolean;
}) {
  const { min, max } = props;
  const input = useRef<HTMLInputElement>(null);
  const field = useFieldValue(props, DATE, input);
  const { wrap, box, open, shown, show, close, motion } = useBox<HTMLDivElement>(input);
  const [today, setToday] = useState("");
  const [month, setMonth] = useState("2026-01");
  /** The day the arrow keys are on; the focus follows it once its month is drawn. */
  const [cursor, setCursor] = useState<string | null>(null);
  const titleId = useId();
  const calendarId = useId();
  const allowed = (iso: string) => (!min || iso >= min) && (!max || iso <= max);
  const chosen = field.wrong ? "" : field.value;

  useEffect(() => {
    if (open && cursor) box.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`)?.focus();
  }, [open, cursor, month, box]);

  const openAt = (enter: boolean) => {
    if (props.disabled) return;
    const now = deviceToday();
    const start = chosen || (min && now < min ? min : max && now > max ? max : now);
    setToday(now);
    setMonth(start.slice(0, 7));
    setCursor(enter ? start : null);
    show();
  };
  const pick = (iso: string) => {
    field.pick(iso);
    close();
    input.current?.focus();
  };
  const walk = (event: KeyboardEvent) => {
    const from = (event.target as HTMLElement).dataset.day;
    if (!from) return;
    const days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    const months = { PageUp: -1, PageDown: 1 }[event.key];
    if (!days && !months) return;
    event.preventDefault();
    const to = days ? shiftDay(from, days) : shiftDayByMonths(from, months!);
    if (!allowed(to)) return;
    setMonth(to.slice(0, 7));
    setCursor(to);
  };

  const turn = (by: number) => {
    setCursor(null);
    setMonth(shiftMonth(month, by));
  };

  const cells = shown ? monthCells(month) : [];
  // One day at a time is in the Tab order; the arrow keys reach the rest.
  const inMonth = (iso: string | null) => (iso && iso.startsWith(month) && allowed(iso) ? iso : null);
  const tabDay =
    inMonth(cursor) ??
    inMonth(chosen) ??
    inMonth(today) ??
    cells.find((c) => c !== null && allowed(c)) ??
    null;
  const thisYear = Number((today || "2026").slice(0, 4));
  const shownYear = Number(month.slice(0, 4));
  const newest = Math.max(Number(max?.slice(0, 4) ?? thisYear), shownYear);
  const oldest = Math.min(Number(min?.slice(0, 4) ?? thisYear - 90), shownYear);
  const list = cn(
    "h-8 cursor-pointer appearance-none rounded-md bg-subtle pr-6 pl-2 text-base font-medium text-ink [@media(pointer:coarse)]:h-10",
    ring,
  );

  return (
    <div ref={wrap} className={cn("relative", props.className)} onBlur={leaveTo(close)}>
      <Box
        input={input}
        props={props}
        field={field}
        open={open}
        controls={shown ? calendarId : undefined}
        popup="dialog"
        placeholder="Choose a date"
        icon={<CalendarDays strokeWidth={1.75} />}
        onOpen={() => openAt(false)}
        onKeyDown={boxKeys(field, open, () => openAt(true), close)}
      />
      {shown && (
        <div
          ref={box}
          id={calendarId}
          popover="manual"
          role="dialog"
          aria-labelledby={titleId}
          className={cn(boxStyle, motion, "w-71 p-3 [@media(pointer:coarse)]:w-80")}
        >
          <div className="mb-1.5 flex items-center gap-1">
            {birthday ? (
              <span id={titleId} className="flex flex-1 gap-1">
                <span className="relative">
                  <select
                    aria-label="Month"
                    value={month.slice(5)}
                    onChange={(event) => setMonth(`${month.slice(0, 4)}-${event.target.value}`)}
                    className={list}
                  >
                    {MONTH_NAMES.map((name, i) => (
                      <option key={name} value={String(i + 1).padStart(2, "0")}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 right-1.5 size-3.5 -translate-y-1/2 text-ink-3"
                  />
                </span>
                <span className="relative">
                  <select
                    aria-label="Year"
                    value={month.slice(0, 4)}
                    onChange={(event) => setMonth(`${event.target.value}-${month.slice(5)}`)}
                    className={list}
                  >
                    {Array.from({ length: newest - oldest + 1 }, (_, i) => newest - i).map((y) => (
                      <option key={y}>{y}</option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 right-1.5 size-3.5 -translate-y-1/2 text-ink-3"
                  />
                </span>
              </span>
            ) : (
              <span id={titleId} aria-live="polite" className="flex-1 pl-1.5 text-base font-semibold">
                {monthText(month)}
              </span>
            )}
            <button
              type="button"
              aria-label="Previous month"
              disabled={Boolean(min && month <= min.slice(0, 7))}
              onClick={() => turn(-1)}
              className={roundButton}
            >
              <ChevronLeft aria-hidden="true" className="size-4.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              aria-label="Next month"
              disabled={Boolean(max && month >= max.slice(0, 7))}
              onClick={() => turn(1)}
              className={roundButton}
            >
              <ChevronRight aria-hidden="true" className="size-4.5" strokeWidth={1.75} />
            </button>
          </div>
          <div role="group" aria-label="Day" onKeyDown={walk} className="grid grid-cols-7 gap-0.5">
            {WEEKDAYS.map((name) => (
              <span key={name} aria-hidden="true" className="pt-1 pb-1.5 text-center text-xs text-ink-3">
                {name}
              </span>
            ))}
            {cells.map((iso, i) =>
              iso ? (
                <button
                  key={iso}
                  type="button"
                  data-day={iso}
                  aria-label={fullDateText(iso)}
                  aria-pressed={iso === chosen}
                  aria-current={iso === today ? "date" : undefined}
                  tabIndex={iso === tabDay ? 0 : -1}
                  disabled={!allowed(iso)}
                  onClick={() => pick(iso)}
                  className={cn("h-8.5 [@media(pointer:coarse)]:h-10", cell(iso === chosen, iso === today))}
                >
                  {Number(iso.slice(8))}
                </button>
              ) : (
                <span key={`blank-${i}`} aria-hidden="true" className="h-8.5 [@media(pointer:coarse)]:h-10" />
              ),
            )}
          </div>
          {!birthday && allowed(today) && (
            <div className="mt-2 border-t border-line pt-2">
              <button
                type="button"
                onClick={() => pick(today)}
                className={cn(
                  "h-8 w-full rounded-md text-sm font-medium text-accent transition-colors hover:bg-subtle [@media(pointer:coarse)]:h-10",
                  ring,
                )}
              >
                Today
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function MonthInput(props: CommonProps) {
  const { min, max } = props;
  const input = useRef<HTMLInputElement>(null);
  const field = useFieldValue(props, MONTH, input);
  const { wrap, box, open, shown, show, close, motion } = useBox<HTMLDivElement>(input);
  const [now, setNow] = useState("");
  const [year, setYear] = useState(2026);
  const [cursor, setCursor] = useState<string | null>(null);
  const titleId = useId();
  const boxId = useId();
  const allowed = (month: string) => (!min || month >= min) && (!max || month <= max);
  const chosen = field.wrong ? "" : field.value;

  useEffect(() => {
    if (open && cursor) box.current?.querySelector<HTMLElement>(`[data-month="${cursor}"]`)?.focus();
  }, [open, cursor, year, box]);

  const openAt = (enter: boolean) => {
    if (props.disabled) return;
    const current = deviceToday().slice(0, 7);
    const start = chosen || (min && current < min ? min : max && current > max ? max : current);
    setNow(current);
    setYear(Number(start.slice(0, 4)));
    setCursor(enter ? start : null);
    show();
  };
  const pick = (month: string) => {
    field.pick(month);
    close();
    input.current?.focus();
  };
  const walk = (event: KeyboardEvent) => {
    const from = (event.target as HTMLElement).dataset.month;
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3, PageUp: -12, PageDown: 12 }[
      event.key
    ];
    if (!from || !by) return;
    event.preventDefault();
    const to = shiftMonth(from, by);
    if (!allowed(to)) return;
    setYear(Number(to.slice(0, 4)));
    setCursor(to);
  };
  const turn = (by: number) => {
    setCursor(null);
    setYear(year + by);
  };
  const months = MONTH_NAMES.map((name, i) => ({ name, key: `${year}-${String(i + 1).padStart(2, "0")}` }));
  const inYear = (key: string | null) => (key && key.startsWith(`${year}-`) && allowed(key) ? key : null);
  const tabMonth = inYear(cursor) ?? inYear(chosen) ?? inYear(now) ?? months.find((m) => allowed(m.key))?.key;

  return (
    <div ref={wrap} className={cn("relative", props.className)} onBlur={leaveTo(close)}>
      <Box
        input={input}
        props={props}
        field={field}
        open={open}
        controls={shown ? boxId : undefined}
        popup="dialog"
        placeholder="Choose a month"
        icon={<CalendarDays strokeWidth={1.75} />}
        onOpen={() => openAt(false)}
        onKeyDown={boxKeys(field, open, () => openAt(true), close)}
      />
      {shown && (
        <div
          ref={box}
          id={boxId}
          popover="manual"
          role="dialog"
          aria-labelledby={titleId}
          className={cn(boxStyle, motion, "w-64 p-3 [@media(pointer:coarse)]:w-72")}
        >
          <div className="mb-1.5 flex items-center gap-1">
            <span
              id={titleId}
              aria-live="polite"
              className="flex-1 pl-1.5 text-base font-semibold tabular-nums"
            >
              {year}
            </span>
            <button
              type="button"
              aria-label="Previous year"
              disabled={Boolean(min && year <= Number(min.slice(0, 4)))}
              onClick={() => turn(-1)}
              className={roundButton}
            >
              <ChevronLeft aria-hidden="true" className="size-4.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              aria-label="Next year"
              disabled={Boolean(max && year >= Number(max.slice(0, 4)))}
              onClick={() => turn(1)}
              className={roundButton}
            >
              <ChevronRight aria-hidden="true" className="size-4.5" strokeWidth={1.75} />
            </button>
          </div>
          <div role="group" aria-label="Month" onKeyDown={walk} className="grid grid-cols-3 gap-1">
            {months.map(({ name, key }) => (
              <button
                key={key}
                type="button"
                data-month={key}
                aria-label={monthText(key)}
                aria-pressed={key === chosen}
                aria-current={key === now ? "date" : undefined}
                tabIndex={key === tabMonth ? 0 : -1}
                disabled={!allowed(key)}
                onClick={() => pick(key)}
                className={cn("h-9 [@media(pointer:coarse)]:h-11", cell(key === chosen, key === now))}
              >
                {name.slice(0, 3)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function TimeInput(props: CommonProps) {
  const input = useRef<HTMLInputElement>(null);
  const field = useFieldValue(props, TIME, input);
  const { wrap, box, open, shown, show, close, motion } = useBox<HTMLUListElement>(input);
  const [active, setActive] = useState(0);
  const listId = useId();

  useLayoutEffect(() => {
    if (open) box.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active, box]);

  const openList = () => {
    if (props.disabled) return;
    // The quarter at or before the time set; seven in the morning for none.
    const from = field.value && !field.wrong ? field.value : "07:00";
    setActive(Math.max(0, DAY_TIMES.filter((t) => t <= from).length - 1));
    show();
  };
  const pick = (time: string) => {
    field.pick(time);
    close();
  };
  return (
    <div ref={wrap} className={cn("relative", props.className)}>
      <Box
        input={input}
        props={props}
        field={{
          ...field,
          type: (text) => {
            field.type(text);
            close();
          },
        }}
        open={open}
        controls={shown ? listId : undefined}
        popup="listbox"
        active={open ? `${listId}-${active}` : undefined}
        placeholder="Choose a time"
        icon={<Clock strokeWidth={1.75} />}
        onOpen={openList}
        onLeave={close}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) openList();
            else
              setActive((i) =>
                Math.min(DAY_TIMES.length - 1, Math.max(0, i + (event.key === "ArrowDown" ? 1 : -1))),
              );
          } else if (event.key === "Enter") {
            if (open) {
              event.preventDefault();
              pick(DAY_TIMES[active]!);
            } else field.settle();
          }
        }}
      />
      {shown && (
        <ul
          ref={box}
          id={listId}
          popover="manual"
          role="listbox"
          aria-label="Times"
          className={cn(boxStyle, motion, "max-h-60 w-34 [scrollbar-width:thin] overflow-y-auto p-1")}
        >
          {DAY_TIMES.map((time, i) => (
            <li
              key={time}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={time === field.value}
              // The field keeps the focus.
              onPointerDown={(event) => event.preventDefault()}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(time)}
              className={cn(
                "flex h-8.5 cursor-default items-center rounded-md px-2.5 text-base tabular-nums [@media(pointer:coarse)]:h-10",
                time === field.value
                  ? "bg-action font-medium text-on-action"
                  : cn("text-ink-2 hover:bg-subtle hover:text-ink", i === active && "bg-subtle text-ink"),
              )}
            >
              {timeText(time)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A date and a time, sent as one value ("2026-01-05T09:30"). */
export function DateTimeInput({ name, defaultValue = "", ...props }: Omit<CommonProps, "value" | "onValue">) {
  const [date = "", time = ""] = defaultValue.split("T");
  const [parts, setParts] = useState({ date, time });
  const [last, setLast] = useState(defaultValue);
  if (defaultValue !== last) {
    setLast(defaultValue);
    setParts({ date, time });
  }
  const { date: d, time: t } = parts;
  return (
    <div className={cn("grid grid-cols-[1fr_9rem] gap-2", props.className)}>
      <DateInput
        {...props}
        className={undefined}
        value={d}
        onValue={(v) => setParts((p) => ({ ...p, date: v }))}
      />
      <TimeInput
        aria-label="Time"
        aria-invalid={props["aria-invalid"]}
        required={props.required}
        disabled={props.disabled}
        value={t}
        onValue={(v) => setParts((p) => ({ ...p, time: v }))}
      />
      {/* Half of it alone is sent as it is, so the form asks for the rest. */}
      <input type="hidden" name={name} value={d || t ? `${d}T${t}` : ""} disabled={props.disabled} />
    </div>
  );
}
