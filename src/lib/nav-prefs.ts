/**
 * The person's sidebar choices on this device (2026-12-01): whether the sidebar is narrowed to icons, and whether the
 * search bar is shown. Kept in a cookie so the server renders the sidebar as they left it (no jump on load).
 */
export const NAV_COOKIE = "eb_nav";

export interface NavPrefs {
  /** The sidebar shows icons only. */
  rail: boolean;
  /** The search bar stands at the foot of the page. */
  search: boolean;
}

export const NO_NAV_PREFS: NavPrefs = { rail: false, search: false };

/** The cookie's value, or no choices for anything missing or unexpected. */
export function parseNavPrefs(raw: string | undefined | null): NavPrefs {
  if (!raw) return NO_NAV_PREFS;
  try {
    const value = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>;
    return {
      rail: value.rail === true,
      search: value.search === true,
    };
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
