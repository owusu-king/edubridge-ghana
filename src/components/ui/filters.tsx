"use client";

import { Search } from "lucide-react";
import type { Route } from "next";
import Form from "next/form";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { cn } from "@/lib/cn";
import { DateInput, MonthInput } from "./date-field";
import { Input, Select } from "./field";

/*
 * Filters above a list (2026-12-28). They apply as soon as they are chosen, so there is no "Search" or "Show" button
 * to press: the choices are the page's address (?class=…), and only the list changes, not the whole page. Before
 * scripts load it is an ordinary form with an Apply button.
 */

/** How long typing may rest before a search runs. */
const TYPING_MS = 350;

export function FilterForm({
  action,
  label,
  className,
  children,
}: {
  /** The page's own address, without filters. */
  action: Route;
  /** The form's name for assistive technology, e.g. "Find students". */
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Form
      action={action}
      // Trying filters is not a journey: Back leaves the list rather than undoing each choice.
      replace
      scroll={false}
      role="search"
      aria-label={label}
      className={cn("flex flex-wrap items-center gap-2", className)}
      onChange={(event) => {
        const chosen: unknown = event.target;
        if (
          chosen instanceof HTMLSelectElement ||
          (chosen instanceof HTMLInputElement && chosen.type === "checkbox")
        )
          event.currentTarget.requestSubmit();
      }}
    >
      {children}
      <noscript>
        <button type="submit">Apply</button>
      </noscript>
    </Form>
  );
}

/** A choice in a filter form. It keeps the keyboard focus while the list behind it changes. */
export function FilterSelect({
  label,
  value: initial,
  className,
  children,
  ...props
}: Omit<SelectHTMLAttributes<HTMLSelectElement>, "defaultValue" | "onChange" | "value"> & {
  name: string;
  /** For assistive technology: the choice itself says what it filters. */
  label: string;
  value: string;
}) {
  const [value, setValue] = useState(initial);
  // Follows the address when it changes from elsewhere (the Clear link).
  const [last, setLast] = useState(initial);
  if (initial !== last) {
    setLast(initial);
    setValue(initial);
  }
  return (
    <Select
      {...props}
      aria-label={label}
      value={value}
      onChange={(event) => setValue(event.target.value)}
      className={cn("max-sm:min-w-0 max-sm:flex-[1_1_8rem] sm:w-auto sm:min-w-36", className)}
    >
      {children}
    </Select>
  );
}

/** A yes-or-no filter ("Owing only"). */
export function FilterCheck({
  name,
  label,
  checked: initial,
}: {
  name: string;
  label: string;
  checked: boolean;
}) {
  const [checked, setChecked] = useState(initial);
  const [last, setLast] = useState(initial);
  if (initial !== last) {
    setLast(initial);
    setChecked(initial);
  }
  return (
    <label className="flex h-control cursor-pointer items-center gap-2 px-1 text-base text-ink">
      <input
        type="checkbox"
        name={name}
        value="1"
        checked={checked}
        onChange={(event) => setChecked(event.target.checked)}
        className="size-4 accent-accent dark:accent-ink"
      />
      {label}
    </label>
  );
}

/**
 * A box that is typed in: the list follows once typing rests, or at once on Enter. It takes the address's value when
 * that changes from elsewhere (the Clear link), but never while someone is typing.
 */
function useTyped(value: string, rest: number) {
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    // Someone who follows a link before the search has run wants that page: a search starting afterwards would take
    // them back to the list while the page is still on its way. (A link opened in a new tab leaves the search alone.)
    const leaving = (event: MouseEvent) => {
      const newTab = event.ctrlKey || event.metaKey || event.shiftKey;
      if (!newTab && event.target instanceof Element && event.target.closest("a[href]"))
        clearTimeout(timer.current);
    };
    document.addEventListener("click", leaving, true);
    return () => {
      document.removeEventListener("click", leaving, true);
      clearTimeout(timer.current);
    };
  }, []);
  useEffect(() => {
    const box = input.current;
    if (box && document.activeElement !== box) box.value = value;
  }, [value]);
  return {
    ref: input,
    defaultValue: value,
    onChange: () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        // A date half typed, or later than today, waits for the rest of it.
        if (input.current?.checkValidity()) input.current.form?.requestSubmit();
      }, rest);
    },
    // Without a submit button, Enter does nothing by itself in a form with several boxes.
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      clearTimeout(timer.current);
      event.currentTarget.form?.requestSubmit();
    },
  };
}

/** A day, or a whole month, in a filter form. `showLabel` puts its name beside it, when there are two ("From", "To"). */
export function FilterDate({
  name,
  label,
  value,
  max,
  month = false,
  showLabel = false,
}: {
  name: string;
  label: string;
  value: string;
  max?: string;
  month?: boolean;
  showLabel?: boolean;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const Picker = month ? MonthInput : DateInput;
  return (
    // On a phone the name stands above the box, so two dates fit side by side.
    <div
      ref={box}
      className="flex gap-1 text-sm text-ink-3 max-sm:min-w-0 max-sm:flex-[1_1_8rem] max-sm:flex-col sm:items-center sm:gap-2"
    >
      <label htmlFor={id} className={showLabel ? undefined : "sr-only"}>
        {label}
      </label>
      <Picker
        id={id}
        name={name}
        defaultValue={value}
        required
        // Nothing here is older; it also keeps a mistyped year (0002, 0020) from being asked for.
        min={month ? "2000-01" : "2000-01-01"}
        max={max}
        onValue={(_, ok) => {
          // Once the form holds the new date.
          if (ok) setTimeout(() => box.current?.closest("form")?.requestSubmit());
        }}
        className={month ? "min-w-0 sm:w-46" : "min-w-0 sm:w-38"}
      />
    </div>
  );
}

/** An amount in a filter form ("Owing at least"). */
export function FilterAmount({
  name,
  label,
  placeholder,
  value,
}: {
  name: string;
  /** With the currency, for assistive technology. */
  label: string;
  placeholder: string;
  value: string;
}) {
  const typed = useTyped(value, TYPING_MS);
  return (
    <Input
      {...typed}
      name={name}
      inputMode="decimal"
      aria-label={label}
      placeholder={placeholder}
      maxLength={20}
      className="tabular-nums max-sm:min-w-0 max-sm:flex-[1_1_8rem] sm:w-48"
    />
  );
}

/** The search box of a filter form: runs when typing rests, or on Enter. */
export function FilterSearch({
  name = "q",
  label,
  placeholder,
  value,
}: {
  name?: string;
  label: string;
  placeholder: string;
  value?: string;
}) {
  const typed = useTyped(value ?? "", TYPING_MS);
  return (
    <div className="relative w-full sm:w-72">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-3"
        strokeWidth={1.75}
      />
      <Input
        {...typed}
        type="search"
        name={name}
        aria-label={label}
        placeholder={placeholder}
        maxLength={60}
        className="pl-8.5"
      />
    </div>
  );
}
