import { describe, expect, it } from "vitest";
import { monthGrid, parseMonth } from "@/lib/events";

describe("month calendar", () => {
  it("lays a month out in whole Monday-first weeks", () => {
    const dec = monthGrid("2026-12");
    expect(dec.label).toBe("December 2026");
    // 1 December 2026 is a Tuesday: the grid starts on Monday 30 November and ends on Sunday 3 January.
    expect(dec.from).toBe("2026-11-30");
    expect(dec.to).toBe("2027-01-03");
    expect(dec.weeks).toHaveLength(5);
    expect(dec.weeks.every((w) => w.length === 7)).toBe(true);
    expect(dec.weeks[0]![1]).toBe("2026-12-01");
    expect([dec.previous, dec.next]).toEqual(["2026-11", "2027-01"]);
  });

  it("handles a month starting on Monday and the turn of the year", () => {
    const feb = monthGrid("2027-02");
    expect(feb.from).toBe("2027-02-01");
    expect(feb.to).toBe("2027-02-28");
    expect(feb.weeks).toHaveLength(4);
    expect(monthGrid("2027-01").previous).toBe("2026-12");
  });

  it("reads the month from the address, or falls back to this month", () => {
    expect(parseMonth("2027-03", "2026-12-02")).toBe("2027-03");
    expect(parseMonth("2027-13", "2026-12-02")).toBe("2026-12");
    expect(parseMonth("drop table", "2026-12-02")).toBe("2026-12");
    expect(parseMonth(undefined, "2026-12-02")).toBe("2026-12");
  });
});
