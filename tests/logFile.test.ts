import { describe, expect, it } from "vitest";
import { defaultLogName } from "@/logFile";

describe("defaultLogName", () => {
  it("時刻から、rsterminal-日付-時刻.log の名前を作る (1 桁は 0 で埋める)", () => {
    expect(defaultLogName(new Date(2026, 0, 5, 3, 4, 9))).toBe(
      "rsterminal-20260105-030409.log",
    );
    expect(defaultLogName(new Date(2026, 11, 14, 23, 59, 58))).toBe(
      "rsterminal-20261214-235958.log",
    );
  });
});
