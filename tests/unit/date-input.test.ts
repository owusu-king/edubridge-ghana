import { describe, expect, it } from "vitest";
import {
  dateText,
  fullDateText,
  monthCells,
  monthText,
  parseDate,
  parseMonth,
  parseTime,
  shiftDay,
  shiftDayByMonths,
  shiftMonth,
  timeText,
} from "@/lib/date-input";
import { formatCalendarDate } from "@/lib/format";

const TODAY = "2026-12-29";

describe("typed dates (2026-12-29)", () => {
  it("reads the day first, as in Ghana", () => {
    for (const text of [
      "5/1/2026",
      "05-01-2026",
      "5.1.26",
      "5 Jan 2026",
      "5 january 26",
      "Jan 5, 2026",
      "2026-01-05",
    ])
      expect(parseDate(text, TODAY), text).toBe("2026-01-05");
    expect(parseDate("8 Sept 2026", TODAY)).toBe("2026-09-08");
    expect(parseDate("5 Jan", TODAY)).toBe("2026-01-05");
  });

  it("puts a short year at most ten years ahead", () => {
    expect(parseDate("1/2/36", TODAY)).toBe("2036-02-01");
    expect(parseDate("1/2/90", TODAY)).toBe("1990-02-01");
  });

  it("refuses what is not a real day, instead of guessing another", () => {
    for (const text of [
      "30/2/2026",
      "1/13/2026",
      "29 Feb 2027",
      "0/1/2026",
      "5 Foo 2026",
      "5 ma 2026",
      "tomorrow",
      "1/1/0026",
    ])
      expect(parseDate(text, TODAY), text).toBeNull();
    expect(parseDate("29 Feb 2028", TODAY)).toBe("2028-02-29");
  });

  it("reads back everything it shows", () => {
    for (let day = "2026-01-01"; day <= "2026-12-31"; day = shiftDay(day, 1)) {
      expect(parseDate(dateText(day), "2020-01-01")).toBe(day);
      expect(dateText(day)).toBe(formatCalendarDate(day));
      expect(parseMonth(monthText(day.slice(0, 7)))).toBe(day.slice(0, 7));
    }
  });

  it("shows a mistake as it was typed, so it can be corrected", () => {
    expect(dateText("30/2/2026")).toBe("30/2/2026");
    expect(monthText("soon")).toBe("soon");
    expect(timeText("25")).toBe("25");
    expect(dateText("")).toBe("");
  });

  it("reads months", () => {
    for (const text of ["1/2026", "Jan 2026", "January 26", "2026-01", "january"])
      expect(parseMonth(text, TODAY), text).toBe("2026-01");
    expect(parseMonth("13/2026", TODAY)).toBeNull();
  });

  it("reads and shows times", () => {
    expect(["9", "9pm", "9:30 pm", "930pm", "21:05", "12 am", "12pm", "06:40:00"].map(parseTime)).toEqual([
      "09:00",
      "21:00",
      "21:30",
      "21:30",
      "21:05",
      "00:00",
      "12:00",
      "06:40",
    ]);
    expect(["25", "9:75", "13pm", "soon"].map(parseTime)).toEqual([null, null, null, null]);
    expect(["00:00", "06:40", "12:00", "21:05"].map(timeText)).toEqual([
      "12:00 am",
      "6:40 am",
      "12:00 pm",
      "9:05 pm",
    ]);
  });
});

describe("the calendar", () => {
  it("starts weeks on Monday and always has six", () => {
    // 1 December 2026 is a Tuesday.
    const cells = monthCells("2026-12");
    expect(cells).toHaveLength(42);
    expect(cells.slice(0, 3)).toEqual([null, "2026-12-01", "2026-12-02"]);
    expect(cells.filter(Boolean)).toHaveLength(31);
    expect(fullDateText("2026-12-01")).toBe("Tuesday, 1 December 2026");
    // A month that starts on a Sunday, and February in a leap year.
    expect(monthCells("2026-11")[6]).toBe("2026-11-01");
    expect(monthCells("2028-02").filter(Boolean)).toHaveLength(29);
  });

  it("moves by days and months", () => {
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftDayByMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(shiftDayByMonths("2026-03-15", -1)).toBe("2026-02-15");
  });
});
