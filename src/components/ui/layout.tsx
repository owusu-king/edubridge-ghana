import { ArrowLeft } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Hint } from "./hint";

/**
 * A page's title and its actions, on one line. `description` is for facts about what is shown (a count, dates, a
 * status), not for explaining the page: that goes in `help`, behind a "?".
 */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  help,
  media,
  back,
  status,
  level = 1,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: string;
  help?: ReactNode;
  /** A photo or initials beside the title, on a person's page. */
  media?: ReactNode;
  /** The list this record is from. */
  back?: BackTo;
  /** Beside the title: Published, Draft. */
  status?: ReactNode;
  /** 2 for a record under a section's own title and tabs. */
  level?: 1 | 2;
}) {
  const Heading = level === 2 ? "h2" : "h1";
  const header = (
    <header className="page-header flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-center gap-4">
        {media}
        <div className="min-w-0">
          {eyebrow && <p className="mb-1 text-sm text-ink-3">{eyebrow}</p>}
          <div className="relative flex flex-wrap items-center gap-1.5">
            <Heading className="min-w-0 font-display text-xl font-medium tracking-tight text-ink">
              {title}
            </Heading>
            {help && <Hint about={title}>{help}</Hint>}
            {status && <span className="ml-1.5">{status}</span>}
          </div>
          {description && <div className="mt-0.5 max-w-2xl text-sm text-ink-3">{description}</div>}
        </div>
      </div>
      {actions && <div className="action-group flex flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>}
    </header>
  );
  if (!back) return header;
  return (
    <div className="space-y-1">
      <BackLink {...back} />
      {header}
    </div>
  );
}

export interface BackTo {
  href: string;
  label: string;
  /** Loads the page afresh, so a copy saved on the device can answer without a connection (registers). */
  reload?: boolean;
}

/** The way back to the list a record is from, above its title. */
export function BackLink({ href, label, reload = false }: BackTo) {
  const className =
    "-ml-2 inline-flex h-control items-center gap-1.5 rounded-md px-2 text-sm text-ink-2 transition-colors hover:bg-subtle hover:text-ink";
  const content = (
    <>
      <ArrowLeft aria-hidden="true" className="size-4" />
      {label}
    </>
  );
  return reload ? (
    <a href={href} className={className}>
      {content}
    </a>
  ) : (
    <Link href={href as Route} className={className}>
      {content}
    </Link>
  );
}

/**
 * The line above a page's content, under its tabs: what is shown on the left (its views, the term, the campus), what can
 * be done on the right. A list's own search and filters stay in its `ListCard`.
 */
export function PageBar({ children, actions }: { children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 flex-wrap items-center gap-3 max-sm:w-full max-sm:[&>form]:grow">
        {children}
      </div>
      {actions && <div className="action-group flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/**
 * A part of a page, outlined so the page reads as separate pieces (2026-12-28, the founder's rule after
 * makolaRev), and lifted off it in light. Tables, lists and figure rows directly inside it run edge to edge under the title,
 * so there is never a box in a box (`.section-body` in globals.css). `plain` leaves the outline off, for a title over
 * several outlined pieces.
 */
export function Section({
  title,
  description,
  children,
  className,
  aside,
  help,
  plain = false,
  level = 2,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
  aside?: ReactNode;
  /** What the figures mean, behind a "?" beside the title. */
  help?: ReactNode;
  plain?: boolean;
  /** 3 for a section inside a `plain` one. */
  level?: 2 | 3;
}) {
  const Heading = level === 3 ? "h3" : "h2";
  return (
    <section
      className={cn(
        plain ? "space-y-4" : "min-w-0 rounded-lg border border-line bg-surface shadow-card",
        className,
      )}
    >
      {/* The section's buttons keep their width and the description wraps beside them (2026-12-01: a long
          description squeezed them onto two lines); on a phone they go under it when they do not fit; a link or an
          icon button stays beside the title. */}
      <div
        className={cn(
          "flex flex-wrap items-start justify-between gap-x-6 gap-y-3 sm:flex-nowrap",
          !plain && "px-5 py-4",
        )}
      >
        <div className="min-w-0 flex-1 basis-36">
          <div className="relative flex items-center gap-1">
            <Heading className="text-md font-semibold text-ink">{title}</Heading>
            {help && <Hint about={title}>{help}</Hint>}
          </div>
          {description && <p className="mt-0.5 text-sm text-ink-3">{description}</p>}
        </div>
        {aside && <div className="action-group max-w-full shrink-0">{aside}</div>}
      </div>
      {plain ? children : <div className="section-body space-y-4 px-5 pb-5 empty:hidden">{children}</div>}
    </section>
  );
}

/**
 * One setting in a settings page: its title and a line of explanation on the left, the control on the right
 * (stacked on narrow screens). Rows sit in a `SettingRows`.
 */
export function SettingRow({
  title,
  description,
  help,
  aside,
  wide = false,
  children,
}: {
  title: string;
  description?: ReactNode;
  /** What the setting does, behind a "?" beside the title. */
  help?: ReactNode;
  /** Beside the title, e.g. a status. */
  aside?: ReactNode;
  /** Let the control use the full width (tables), instead of a comfortable form width. */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-4 p-5 sm:p-6 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] md:gap-12">
      <div>
        <div className="relative flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex items-center gap-1">
            <h2 className="text-md font-semibold text-ink">{title}</h2>
            {help && <Hint about={title}>{help}</Hint>}
          </span>
          {aside}
        </div>
        {description && <p className="mt-1 text-sm text-ink-3">{description}</p>}
      </div>
      <div className={cn("min-w-0 space-y-4", !wide && "max-w-xl")}>{children}</div>
    </section>
  );
}

/** The outline around a page's setting rows, with a hairline between them. */
export function SettingRows({ children }: { children: ReactNode }) {
  return (
    <div className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
      {children}
    </div>
  );
}

/** Key–value pairs, e.g. a record's attributes. Stacks on mobile. */
export function DescriptionList({
  items,
  stacked = false,
}: {
  items: { term: string; detail: ReactNode }[];
  /** Always stack term above detail, for narrow columns. */
  stacked?: boolean;
}) {
  return (
    <dl className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
      {items.map((item) => (
        <div
          key={item.term}
          className={cn("grid gap-1 px-5 py-3.5", !stacked && "sm:grid-cols-[12rem_1fr] sm:gap-6")}
        >
          <dt className="text-sm text-ink-3">{item.term}</dt>
          <dd className="text-base text-ink">{item.detail}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Short facts beside a record (sex, date of birth): the term on the left, its value on the right, no box. */
export function Facts({ items }: { items: { term: string; detail: ReactNode }[] }) {
  return (
    <dl className="divide-y divide-line">
      {items.map((item) => (
        <div key={item.term} className="flex justify-between gap-4 py-2 first:pt-0 last:pb-0">
          <dt className="text-sm text-ink-3">{item.term}</dt>
          <dd className="text-right text-sm text-ink">{item.detail}</dd>
        </div>
      ))}
    </dl>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
  plain = false,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: ReactNode;
  /** Without its own border, inside a card. */
  plain?: boolean;
}) {
  return (
    <div
      className={cn(
        "empty-state flex flex-col items-center px-6 py-14 text-center",
        !plain && "rounded-lg border border-dashed border-line-strong",
      )}
    >
      {icon && <div className="mb-3 text-ink-3 [&_svg]:size-6">{icon}</div>}
      <p className="text-md font-medium text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-base text-ink-2">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-md bg-subtle", className)} />;
}

export function Avatar({
  label,
  initials,
  size = "md",
  photo,
}: {
  /** The person's name; leave out where the name is written beside it. */
  label?: string;
  initials: string;
  size?: "sm" | "md" | "lg";
  /** Their photo, shown instead of the initials. */
  photo?: string;
}) {
  if (photo)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- private, access-checked route
      <img
        src={photo}
        alt={label ?? ""}
        loading="lazy"
        className={cn(
          "shrink-0 rounded-full bg-subtle object-cover ring-1 ring-line",
          size === "sm" ? "size-7" : size === "md" ? "size-8" : "size-14",
        )}
      />
    );
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full bg-subtle font-medium text-ink-2 ring-1 ring-line",
        size === "sm" ? "size-7 text-xs" : size === "md" ? "size-8 text-sm" : "size-14 text-lg",
      )}
    >
      {initials}
    </span>
  );
}
