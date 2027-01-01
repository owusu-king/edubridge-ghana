import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/attendance";
import { markTimes } from "../../scripts/demo/clock";
import { demoCalendar } from "../../scripts/demo/generate";

const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

describe("the demo school's calendar", () => {
  it("has a term well under way on every day of two years, with months still to run", () => {
    for (let today = "2026-09-01"; today <= "2028-08-31"; today = addDays(today, 1)) {
      const { terms, current, before } = demoCalendar(today);
      const term = terms[current]!;
      expect(term.startsOn <= addDays(today, -42), today).toBe(true);
      expect(term.startsOn >= addDays(today, -91), today).toBe(true);
      expect(term.endsOn >= addDays(today, 84), today).toBe(true);
      const all = [...before.terms, ...terms];
      expect(all.map((t) => t.name)).toEqual(["Term 1", "Term 2", "Term 3", "Term 1", "Term 2", "Term 3"]);
      for (const [i, t] of all.entries()) {
        expect(t.startsOn < t.endsOn, today).toBe(true);
        if (i > 0) expect(t.startsOn >= addDays(all[i - 1]!.endsOn, 7), today).toBe(true);
      }
      // Last term lasted longer than this one has so far: the fee forecast has weeks left to go by.
      const last = all[current + 2]!;
      expect(addDays(last.startsOn, 105) <= last.endsOn, today).toBe(true);
      expect([weekday(term.startsOn), weekday(term.endsOn)], today).toEqual([1, 5]);
    }
  });
});

describe("the demo builder's clock", () => {
  const columns = new Map([["payments", new Set(["recorded_at"])]]);

  it("marks the insertion times and nothing else", () => {
    expect(
      markTimes(
        'insert into "payments" ("id", "amount", "recorded_at") values (default, $1, default), (default, abs($2, 1), default) returning "id"',
        columns,
      ),
    ).toBe(
      'insert into "payments" ("id", "amount", "recorded_at") values (default, $1, \u0001), (default, abs($2, 1), \u0001) returning "id"',
    );
  });

  it("leaves a time the service gives, and other tables, alone", () => {
    const given = 'insert into "payments" ("id", "recorded_at") values (default, $1)';
    expect(markTimes(given, columns)).toBe(given);
    const other = 'insert into "levels" ("id", "created_at") values (default, default)';
    expect(markTimes(other, columns)).toBe(other);
  });

  it("marks now() and today's date in any statement", () => {
    expect(markTimes("select now(), current_date - 1", columns)).toBe("select \u0001, (\u0001)::date - 1");
  });
});
