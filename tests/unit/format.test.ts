import { describe, expect, it } from "vitest";
import { formatCalendarDate, formatDate, greeting, initials, safeRedirectPath } from "@/lib/format";

describe("formatting", () => {
  it("greets by the school's own time of day", () => {
    const at = (time: string) => new Date(`2026-12-28T${time}:00Z`);
    expect(greeting("Africa/Accra", at("00:05"))).toBe("Good morning");
    expect(greeting("Africa/Accra", at("11:59"))).toBe("Good morning");
    expect(greeting("Africa/Accra", at("12:00"))).toBe("Good afternoon");
    expect(greeting("Africa/Accra", at("17:00"))).toBe("Good evening");
    // Nairobi is three hours ahead of Accra.
    expect(greeting("Africa/Nairobi", at("09:30"))).toBe("Good afternoon");
  });

  it("formats dates in the school's time zone", () => {
    const lateEvening = new Date("2026-03-01T23:30:00Z");
    expect(formatDate(lateEvening, "Africa/Accra")).toBe("1 Mar 2026");
    expect(formatDate(lateEvening, "Africa/Nairobi")).toBe("2 Mar 2026");
  });

  it("formats calendar dates as people read them", () => {
    expect(formatCalendarDate("2026-09-30")).toBe("30 Sept 2026");
    expect(formatCalendarDate("2026-10-02")).toBe("2 Oct 2026");
  });

  it("derives initials from names", () => {
    expect(initials("Ama Serwaa Mensah")).toBe("AM");
    expect(initials("Kofi")).toBe("K");
    expect(initials("  ")).toBe("?");
    // Only words starting with a letter count.
    expect(initials("Asante Hills Academy (Demo)")).toBe("AA");
  });

  it("only allows relative redirect targets", () => {
    expect(safeRedirectPath("/asante/members")).toBe("/asante/members");
    expect(safeRedirectPath("//evil.example")).toBe("/");
    expect(safeRedirectPath("https://evil.example")).toBe("/");
    expect(safeRedirectPath("/\\evil.example")).toBe("/");
    expect(safeRedirectPath(undefined, "/schools")).toBe("/schools");
  });
});
