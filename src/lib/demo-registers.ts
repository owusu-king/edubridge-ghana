import { ATTENDANCE_STATUSES, type AttendanceStatus } from "./attendance";

/**
 * Registers a demo visitor saves (founder decision, 2026-12-31). Visitors share one view-only account, so what they
 * save stays in their own browser: it never reaches the server or another visitor, and is forgotten after a day.
 */

export interface DemoMark {
  status: AttendanceStatus;
  reason: string | null;
}
export interface DemoRegister {
  savedAt: string;
  marks: Record<string, DemoMark>;
}

const STORAGE_KEY = "edubridge.demo-registers";
const CHANGED = "edubridge:demo-registers";
const KEEP_MS = 24 * 60 * 60 * 1000;

const keyOf = (classId: string, date: string) => `${classId}:${date}`;

/** The stored text, for `useSyncExternalStore`; null when there is none or the browser blocks storage. */
export function demoRegistersText(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Tells `listener` when a register is saved, in this tab or another. */
export function onDemoRegisters(listener: () => void): () => void {
  window.addEventListener("storage", listener);
  window.addEventListener(CHANGED, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(CHANGED, listener);
  };
}

/** The registers in the stored text that are less than a day old. Anything unreadable counts as none. */
export function parseDemoRegisters(text: string | null, now = Date.now()): Record<string, DemoRegister> {
  if (!text) return {};
  try {
    const all = JSON.parse(text) as Record<string, DemoRegister>;
    return Object.fromEntries(
      Object.entries(all).filter(
        ([, r]) =>
          now - Date.parse(r.savedAt) < KEEP_MS &&
          Object.values(r.marks).every((m) => ATTENDANCE_STATUSES.includes(m.status)),
      ),
    );
  } catch {
    return {};
  }
}

export function findDemoRegister(text: string | null, classId: string, date: string): DemoRegister | null {
  return parseDemoRegisters(text)[keyOf(classId, date)] ?? null;
}

/** Keeps a whole register in this browser. False when the browser will not store it. */
export function saveDemoRegister(classId: string, date: string, marks: Record<string, DemoMark>): boolean {
  try {
    const all = parseDemoRegisters(demoRegistersText());
    all[keyOf(classId, date)] = { savedAt: new Date().toISOString(), marks };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(CHANGED));
  return true;
}
