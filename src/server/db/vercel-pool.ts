import type { Pool } from "pg";

/**
 * Connections on Vercel (the free demo only). It runs many copies of the app and pauses them between requests with
 * their connections still open, so at 10 each they use up a small database's limit and pages start to fail. There,
 * each copy has fewer connections (a page that needs more waits its turn) and stays awake just long enough to close
 * the idle ones.
 */
export const VERCEL_POOL = { max: 4, idleTimeoutMillis: 2_000 } as const;

type WaitUntil = (work: Promise<unknown>) => void;

/** How the host is asked to stay awake, as Next.js itself does for `after` (Next docs, "after"). */
function hostWaitUntil(): WaitUntil | undefined {
  const host = (globalThis as Record<symbol, unknown>)[Symbol.for("@next/request-context")] as
    { get(): { waitUntil?: WaitUntil } | undefined } | undefined;
  return host?.get()?.waitUntil;
}

/** Keeps this copy awake until the pool has closed the connections it no longer needs. */
export function closeIdleBeforePause(pool: Pick<Pool, "on">, idleMs = VERCEL_POOL.idleTimeoutMillis): void {
  let awakeUntil = 0;
  let waiting = false;
  pool.on("release", () => {
    awakeUntil = Date.now() + idleMs + 100;
    if (waiting) return;
    const waitUntil = hostWaitUntil();
    if (!waitUntil) return;
    waiting = true;
    waitUntil(
      new Promise<void>((resolve) => {
        const check = () => {
          const left = awakeUntil - Date.now();
          if (left > 0) return void setTimeout(check, left);
          waiting = false;
          resolve();
        };
        check();
      }),
    );
  });
}
