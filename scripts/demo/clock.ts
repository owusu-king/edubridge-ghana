/**
 * The demo builder's own clock. A demo school is built in minutes but must read as months of school life: a receipt
 * recorded the afternoon it was paid, a register taken that morning. The times come from `new Date()` in the services
 * and from now() in the database, so while this clock runs both give the moment the builder has reached. Records are
 * created with the right time; nothing is changed afterwards, so the rules that keep the ledger, receipts and audit
 * log unchangeable stay on. For scripts that build demo schools only.
 */
import type { Pool, PoolClient } from "pg";
import type { Database } from "../../src/server/db/client";

export interface DemoClock {
  /** Moves to a time on a day (Ghana keeps UTC). Never later than the real time. */
  at(date: string, time: string): void;
}

/** For adding to a demo school without a clock: everything is recorded now. */
export const REAL_TIME: DemoClock = { at: () => {} };

const RealDate = Date;

/** Columns whose default is the time of insertion, by table. */
type TimeColumns = Map<string, Set<string>>;

/** Splits "a, f(b, c), d" at its own commas. */
function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") depth--;
    else if (text[i] === "," && depth === 0) {
      parts.push(text.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(text.slice(from));
  return parts;
}

/** The index of the bracket that closes the one at `open`. */
function closing(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && --depth === 0) return i;
  }
  return -1;
}

const NOW = "\u0001";

/** The statement with its times of insertion, now() and current_date marked, ready for the clock's time. */
export function markTimes(text: string, columns: TimeColumns): string {
  let out = text;
  const insert = /^insert into "(\w+)" \(([^)]*)\) values /.exec(text);
  const timed = insert && columns.get(insert[1]!);
  if (insert && timed) {
    const isTimed = splitTopLevel(insert[2]!).map((c) => timed.has(c.trim().replaceAll('"', "")));
    let done = insert[0];
    let i = done.length;
    while (text[i] === "(") {
      const end = closing(text, i);
      const values = splitTopLevel(text.slice(i + 1, end)).map((v, k) =>
        isTimed[k] && v.trim() === "default" ? ` ${NOW}` : v,
      );
      done += `(${values.join(",")})`;
      i = end + 1;
      const next = /^,\s*/.exec(text.slice(i, i + 4));
      if (!next || text[i + next[0].length] !== "(") break;
      done += next[0];
      i += next[0].length;
    }
    out = done + text.slice(i);
  }
  return out.replace(/\bnow\(\)/gi, NOW).replace(/\bcurrent_date\b/gi, `(${NOW})::date`);
}

/** Runs `work` with the clock in charge of these databases' connections, then puts everything back. */
export async function withDemoClock<T>(
  databases: Database[],
  work: (clock: DemoClock) => Promise<T>,
): Promise<T> {
  const pools = [...new Set(databases.map((d) => (d as unknown as { $client: Pool }).$client))];
  const columns: TimeColumns = new Map();
  const { rows } = await pools[0]!.query<{ t: string; c: string }>(
    `select c.relname as t, a.attname as c
     from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
       join pg_class c on c.oid = d.adrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and pg_get_expr(d.adbin, d.adrelid) = 'now()'`,
  );
  for (const { t, c } of rows) columns.set(t, (columns.get(t) ?? new Set()).add(c));

  let current = RealDate.now();
  // Each transaction is a few seconds after the last, so records made together keep their order.
  const tick = () => (current = Math.min(current + 7_000, RealDate.now()));

  const marked = new Map<string, string>();
  const rewrite = (query: unknown): unknown => {
    const text = typeof query === "string" ? query : (query as { text?: unknown } | null)?.text;
    if (typeof text !== "string") return query;
    if (/^begin/i.test(text)) tick();
    let template = marked.get(text);
    if (template === undefined) marked.set(text, (template = markTimes(text, columns)));
    if (!template.includes(NOW)) return query;
    const timed = template.replaceAll(NOW, `'${new RealDate(current).toISOString()}'::timestamptz`);
    return typeof query === "string" ? timed : { ...(query as object), text: timed };
  };

  class DemoDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(current);
      else super(...(args as [number]));
    }
    static override now() {
      return current;
    }
  }

  const restore: (() => void)[] = [];
  const wrapped = new WeakSet<object>();
  let running = true;
  const wrapClient = <C extends PoolClient>(client: C): C => {
    if (wrapped.has(client)) return client;
    wrapped.add(client);
    const query = client.query.bind(client) as (...args: unknown[]) => unknown;
    client.query = ((first: unknown, ...rest: unknown[]) =>
      query(running ? rewrite(first) : first, ...rest)) as typeof client.query;
    return client;
  };
  // Drizzle's transactions take a client from the pool; single statements go through the pool, which takes one with a
  // callback.
  for (const pool of pools) {
    const connect = pool.connect.bind(pool);
    pool.connect = ((callback?: (error: unknown, client?: PoolClient, done?: unknown) => void) =>
      callback
        ? connect((error, client, done) => callback(error, client && wrapClient(client), done))
        : connect().then(wrapClient)) as typeof pool.connect;
    restore.push(() => {
      pool.connect = connect;
    });
  }
  globalThis.Date = DemoDate as DateConstructor;
  try {
    return await work({
      at(date, time) {
        const moment = RealDate.parse(`${date}T${time.padStart(5, "0")}:00Z`);
        if (Number.isNaN(moment)) throw new Error(`The demo clock cannot be set to ${date} ${time}.`);
        current = Math.min(moment, RealDate.now());
      },
    });
  } finally {
    running = false;
    globalThis.Date = RealDate;
    for (const undo of restore) undo();
  }
}
