import { describe, it, expect } from "vitest";
import { todayIn, secondsOfDayIn, addDays, plannedSecondsForEntry, isValidTz, timeToSeconds } from "../../src/lib/tz.js";

describe("timezone helpers", () => {
  it("computes the student's local day, not the server's (IST is UTC+5:30)", () => {
    expect(todayIn("Asia/Kolkata", new Date("2026-12-14T19:00:00Z"))).toBe("2026-12-15"); // already tomorrow in IST
    expect(todayIn("UTC", new Date("2026-12-14T19:00:00Z"))).toBe("2026-12-14");
    expect(secondsOfDayIn("Asia/Kolkata", new Date("2026-12-14T01:00:00Z"))).toBe(6 * 3600 + 30 * 60);
  });
  it("adds days across month and year boundaries", () => { expect(addDays("2026-12-31", 1)).toBe("2027-01-01"); expect(addDays("2027-03-01", -1)).toBe("2027-02-28"); });
  it("validates timezones", () => { expect(isValidTz("Asia/Kolkata")).toBe(true); expect(isValidTz("Mars/Olympus")).toBe(false); });
  it("parses times", () => { expect(timeToSeconds("06:30:00")).toBe(23400); expect(timeToSeconds("10:00")).toBe(36000); });
});
describe("late-start planning", () => {
  const e = { entry_date: "2026-12-14", start_time: "06:30:00", end_time: "09:00:00" };
  it("full duration when starting on time or on another day", () => {
    expect(plannedSecondsForEntry(e, "2026-12-14", timeToSeconds("06:00"))).toBe(9000);
    expect(plannedSecondsForEntry(e, "2026-12-13", timeToSeconds("07:00"))).toBe(9000);
    expect(plannedSecondsForEntry(e, "2026-12-15", timeToSeconds("07:00"))).toBe(9000);
  });
  it("only the remaining time when starting late inside the window", () => {
    expect(plannedSecondsForEntry(e, "2026-12-14", timeToSeconds("07:30"))).toBe(5400);
    expect(plannedSecondsForEntry(e, "2026-12-14", timeToSeconds("08:59:30"))).toBe(60); // never below one minute
  });
  it("full duration after the window, null without times", () => {
    expect(plannedSecondsForEntry(e, "2026-12-14", timeToSeconds("09:30"))).toBe(9000);
    expect(plannedSecondsForEntry({ ...e, end_time: null }, "2026-12-14", 0)).toBeNull();
    expect(plannedSecondsForEntry({ ...e, end_time: "06:00:00" }, "2026-12-14", 0)).toBeNull();
  });
});
