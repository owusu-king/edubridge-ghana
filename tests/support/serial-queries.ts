import pg from "pg";
import { afterEach } from "vitest";

/**
 * Integration tests fail when a query starts on a connection that is still running another (2026-12-02). A
 * transaction is one connection: `Promise.all` over one `tx` makes pg 8 queue the queries with a deprecation
 * warning, and pg 9 refuses them. Run a transaction's queries one after another; separate `withTenant` calls on
 * the pool may still run side by side.
 */
type Client = {
  query: (...args: unknown[]) => unknown;
  activeQuery?: unknown;
  _queryQueue: unknown[];
};

const overlapping: string[] = [];
const proto = pg.Client.prototype as unknown as Client;
const query = proto.query;
const sqlOf = (q: unknown) =>
  String(typeof q === "string" ? q : ((q as { text?: string } | undefined)?.text ?? ""))
    .replace(/\s+/g, " ")
    .slice(0, 200);

proto.query = function (this: Client, ...args: unknown[]) {
  if (this.activeQuery || this._queryQueue.length > 0) overlapping.push(sqlOf(args[0]));
  return query.apply(this, args);
};

afterEach(() => {
  if (overlapping.length === 0) return;
  const found = overlapping.splice(0);
  throw new Error(
    `${found.length} quer${found.length === 1 ? "y" : "ies"} started while the same connection was busy ` +
      `(Promise.all over one transaction?). First: ${found[0]}`,
  );
});
