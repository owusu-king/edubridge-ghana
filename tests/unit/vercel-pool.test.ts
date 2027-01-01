import { EventEmitter } from "node:events";
import type { Pool } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeIdleBeforePause } from "@/server/db/vercel-pool";

const HOST = Symbol.for("@next/request-context");
const host = globalThis as Record<symbol, unknown>;

describe("connections on Vercel", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    delete host[HOST];
  });

  it("keeps the copy awake until idle connections are closed, counting from the last one used", async () => {
    const pool = new EventEmitter();
    const kept: Promise<unknown>[] = [];
    host[HOST] = { get: () => ({ waitUntil: (p: Promise<unknown>) => kept.push(p) }) };
    closeIdleBeforePause(pool as unknown as Pool, 2000);
    const done = vi.fn();
    pool.emit("release");
    pool.emit("release");
    expect(kept).toHaveLength(1);
    void kept[0]!.then(done);
    await vi.advanceTimersByTimeAsync(1500);
    pool.emit("release");
    await vi.advanceTimersByTimeAsync(1500);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(700);
    expect(done).toHaveBeenCalled();
    // The next request starts again.
    pool.emit("release");
    expect(kept).toHaveLength(2);
  });

  it("does nothing on a host that never pauses", () => {
    const pool = new EventEmitter();
    closeIdleBeforePause(pool as unknown as Pool);
    expect(() => pool.emit("release")).not.toThrow();
  });
});
