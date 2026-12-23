// 対応 (src/imeWorkaround.ts) が, まだ必要かを, ライブラリの更新のたびに確かめるための試験.
// 不具合は WebKitGTK と実際の IME の組み合わせで起き, jsdom では再現できないので, 版を比べる.
// 版が変わったら, `npm run test:ime` (tests/ime/check_ime.py) で, 本物のアプリを動かして確かめる.
import { describe, expect, it } from "vitest";
import xterm from "../node_modules/@xterm/xterm/package.json";

/** 対応が要ることを, 実機で確かめた xterm.js の版. */
const CHECKED_VERSION = "6.0.0";

describe("IME の対応", () => {
  it("xterm.js の版が変わったら, 対応を外せるか, 実機で確かめる", () => {
    expect(
      xterm.version,
      "npm run test:ime で確かめて, CHECKED_VERSION を直す (docs/setup.md)",
    ).toBe(CHECKED_VERSION);
  });
});
