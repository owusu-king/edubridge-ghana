import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  demoRegistersText,
  findDemoRegister,
  onDemoRegisters,
  parseDemoRegisters,
  saveDemoRegister,
} from "@/lib/demo-registers";

describe("registers saved in a demo visit", () => {
  let stored: Map<string, string>;
  beforeEach(() => {
    stored = new Map();
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => void stored.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("stay in the browser, one for each class and day", () => {
    const heard = vi.fn();
    const stop = onDemoRegisters(heard);
    expect(saveDemoRegister("kg1", "2027-01-04", { ama: { status: "absent", reason: "Sick" } })).toBe(true);
    expect(saveDemoRegister("kg2", "2027-01-04", { kofi: { status: "present", reason: null } })).toBe(true);
    stop();
    expect(heard).toHaveBeenCalledTimes(2);
    const text = demoRegistersText();
    expect(findDemoRegister(text, "kg1", "2027-01-04")?.marks).toEqual({
      ama: { status: "absent", reason: "Sick" },
    });
    expect(findDemoRegister(text, "kg2", "2027-01-04")).not.toBeNull();
    expect(findDemoRegister(text, "kg1", "2027-01-05")).toBeNull();
  });

  it("are forgotten after a day, and unreadable text counts as none", () => {
    saveDemoRegister("kg1", "2027-01-04", { ama: { status: "late", reason: null } });
    const text = demoRegistersText();
    expect(Object.keys(parseDemoRegisters(text))).toHaveLength(1);
    expect(parseDemoRegisters(text, Date.now() + 25 * 60 * 60 * 1000)).toEqual({});
    expect(parseDemoRegisters("not json")).toEqual({});
    expect(parseDemoRegisters('{"x":{"savedAt":"2999-01-01","marks":{"a":{"status":"<b>"}}}}')).toEqual({});
    expect(parseDemoRegisters('{"x":null}')).toEqual({});
  });

  it("says so when the browser will not keep them", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new Error("blocked");
      },
    });
    expect(saveDemoRegister("kg1", "2027-01-04", {})).toBe(false);
  });
});
