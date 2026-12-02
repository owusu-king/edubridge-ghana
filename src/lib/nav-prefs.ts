/**
 * The person's sidebar choices on this device (2026-12-01): sections they opened or closed themselves, and whether
 * the sidebar is narrowed to icons. Kept in a cookie so the server renders the sidebar as they left it (no jump on
 * load). Sections they never touched follow their role's defaults (`defaultOpenSections`).
 */
export const NAV_COOKIE = "eb_nav";

export interface NavPrefs {
  /** Sections opened by hand. */
  open: string[];
  /** Sections closed by hand. */
  closed: string[];
  /** The sidebar shows icons only. */
  rail: boolean;
}

export const NO_NAV_PREFS: NavPrefs = { open: [], closed: [], rail: false };

const names = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string" && /^[A-Za-z ]{1,30}$/.test(v)).slice(0, 12)
    : [];

/** The cookie's value, or no choices for anything missing or unexpected. */
export function parseNavPrefs(raw: string | undefined | null): NavPrefs {
  if (!raw) return NO_NAV_PREFS;
  try {
    const value = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>;
    return { open: names(value.open), closed: names(value.closed), rail: value.rail === true };
  } catch {
    return NO_NAV_PREFS;
  }
}

/** The choices as stored now (browser only), so the sidebar and the mobile drawer never overwrite each other. */
export function readNavPrefs(): NavPrefs {
  const entry = document.cookie.split("; ").find((c) => c.startsWith(`${NAV_COOKIE}=`));
  return parseNavPrefs(entry?.slice(NAV_COOKIE.length + 1));
}

/** Writes the choices for a year (browser only). */
export function saveNavPrefs(prefs: NavPrefs): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  const value = encodeURIComponent(JSON.stringify(prefs));
  document.cookie = `${NAV_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

/** Whether a section starts open: the person's own choice, else the default. */
export function sectionOpen(prefs: NavPrefs, section: string, byDefault: boolean): boolean {
  if (prefs.open.includes(section)) return true;
  if (prefs.closed.includes(section)) return false;
  return byDefault;
}

/** The choices after opening or closing one section by hand. */
export function withSection(prefs: NavPrefs, section: string, open: boolean): NavPrefs {
  const without = (list: string[]) => list.filter((s) => s !== section);
  return {
    ...prefs,
    open: open ? [...without(prefs.open), section] : without(prefs.open),
    closed: open ? without(prefs.closed) : [...without(prefs.closed), section],
  };
}
