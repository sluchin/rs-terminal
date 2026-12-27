import { describe, expect, it, vi } from "vitest";
import {
  buildKeymap,
  isPaneCommand,
  parseChord,
  shortcutAction,
  shortcutLabel,
} from "@/keymap";
import type { Keybindings } from "@/services/tauriApi";

/** 既定の割り当て (バックエンドの `Keybindings::default` と同じ). */
const DEFAULTS: Keybindings = {
  newTab: "Mod+Shift+T",
  closePane: "Mod+Shift+W",
  splitRow: "Mod+Shift+E",
  splitColumn: "Mod+Shift+O",
  nextTab: "Mod+PageDown",
  prevTab: "Mod+PageUp",
  moveTabNext: "Mod+Shift+PageDown",
  moveTabPrev: "Mod+Shift+PageUp",
  find: "Mod+Shift+F",
  copy: "Mod+Shift+C",
  paste: "Mod+Shift+V",
  pasteHistory: "Mod+Shift+H",
  selectAll: "Mod+Shift+A",
};

type Mods = Partial<{
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}>;

const key = (code: string, mods: Mods = {}) => ({
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe("parseChord", () => {
  it("修飾キーとキーを解釈する", () => {
    expect(parseChord("Mod+Shift+T")).toEqual({
      code: "KeyT",
      mod: true,
      ctrl: false,
      meta: false,
      alt: false,
      shift: true,
    });
    expect(parseChord("ctrl+alt+5")).toMatchObject({
      code: "Digit5",
      ctrl: true,
      alt: true,
    });
  });

  it("別名を使える", () => {
    expect(parseChord("Cmd+Left")).toMatchObject({
      code: "ArrowLeft",
      meta: true,
    });
    expect(parseChord("Meta+Up")).toMatchObject({
      code: "ArrowUp",
      meta: true,
    });
    expect(parseChord("Super+Down")).toMatchObject({ meta: true });
    expect(parseChord("Control+Space")).toMatchObject({
      code: "Space",
      ctrl: true,
    });
    expect(parseChord("Option+Right")).toMatchObject({
      code: "ArrowRight",
      alt: true,
    });
  });

  it("ファンクションキーを使える", () => {
    expect(parseChord("Alt+f12")).toMatchObject({ code: "F12" });
    expect(parseChord("Alt+F1")).toMatchObject({ code: "F1" });
  });

  it("知らないキーの名前は、理由を返す", () => {
    expect(parseChord("Mod+Foo")).toBe("キーの名前が分からない: Foo");
    expect(parseChord("Mod+F13")).toBe("キーの名前が分からない: F13");
    expect(parseChord("")).toBe("キーの名前が分からない: ");
  });

  it("知らない修飾キーは、理由を返す", () => {
    expect(parseChord("Hyper+T")).toBe("修飾キーの名前が分からない: Hyper");
  });

  it("Shift だけでは、文字を打つキーを奪うので、受け付けない", () => {
    expect(parseChord("Shift+T")).toBe("Mod、Ctrl、Cmd、Alt のどれかが要る");
    expect(parseChord("T")).toBe("Mod、Ctrl、Cmd、Alt のどれかが要る");
  });
});

describe("buildKeymap", () => {
  it("既定の割り当ては、すべて解釈できる", () => {
    const keymap = buildKeymap(DEFAULTS);
    expect(keymap.errors).toEqual([]);
    expect(keymap.entries).toHaveLength(13);
  });

  it("空の文字列の割り当ては、外す (理由は出さない)", () => {
    const keymap = buildKeymap({ ...DEFAULTS, newTab: "" });
    expect(keymap.errors).toEqual([]);
    expect(keymap.entries).toHaveLength(12);
    expect(
      shortcutAction(key("KeyT", { ctrlKey: true, shiftKey: true }), keymap),
    ).toBeNull();
  });

  it("解釈できない割り当ては、外して、理由を返す", () => {
    const keymap = buildKeymap({ ...DEFAULTS, newTab: "Mod+Foo" });
    expect(keymap.entries).toHaveLength(12);
    expect(keymap.errors).toEqual([
      "キーの割り当て newTab (Mod+Foo): キーの名前が分からない: Foo",
    ]);
  });

  it("同じキーを別の操作に割り当てたら、あとの方を外して、理由を返す", () => {
    const keymap = buildKeymap({ ...DEFAULTS, closePane: "Mod+Shift+T" });
    expect(keymap.entries).toHaveLength(12);
    expect(keymap.errors).toEqual([
      "キーの割り当て closePane (Mod+Shift+T): newTab と同じキー",
    ]);
  });
});

describe("shortcutAction", () => {
  const keymap = buildKeymap(DEFAULTS);
  const m = { ctrlKey: true, shiftKey: true };

  it("Ctrl+Shift+T/W/E/O", () => {
    expect(shortcutAction(key("KeyT", m), keymap)).toEqual({ type: "newTab" });
    expect(shortcutAction(key("KeyW", m), keymap)).toEqual({
      type: "closeActivePane",
    });
    expect(shortcutAction(key("KeyE", m), keymap)).toEqual({
      type: "split",
      direction: "row",
    });
    expect(shortcutAction(key("KeyO", m), keymap)).toEqual({
      type: "split",
      direction: "column",
    });
  });

  it("Mod は、Cmd でも合う", () => {
    expect(
      shortcutAction(key("KeyT", { metaKey: true, shiftKey: true }), keymap),
    ).toEqual({ type: "newTab" });
  });

  it("Ctrl+PageDown/PageUp", () => {
    expect(shortcutAction(key("PageDown", { ctrlKey: true }), keymap)).toEqual({
      type: "cycleTab",
      delta: 1,
    });
    expect(shortcutAction(key("PageUp", { ctrlKey: true }), keymap)).toEqual({
      type: "cycleTab",
      delta: -1,
    });
  });

  it("Ctrl+Shift+PageDown/PageUp", () => {
    expect(shortcutAction(key("PageDown", m), keymap)).toEqual({
      type: "moveActiveTab",
      delta: 1,
    });
    expect(shortcutAction(key("PageUp", m), keymap)).toEqual({
      type: "moveActiveTab",
      delta: -1,
    });
  });

  it("Ctrl+Shift+F/C/V は、画面に届ける操作", () => {
    expect(shortcutAction(key("KeyF", m), keymap)).toEqual({ type: "find" });
    expect(shortcutAction(key("KeyC", m), keymap)).toEqual({ type: "copy" });
    expect(shortcutAction(key("KeyV", m), keymap)).toEqual({ type: "paste" });
  });

  it("割り当てていないキーは null", () => {
    expect(shortcutAction(key("KeyT"), keymap)).toBeNull();
    expect(shortcutAction(key("KeyX", m), keymap)).toBeNull();
    expect(shortcutAction(key("KeyA", { ctrlKey: true }), keymap)).toBeNull();
  });

  it("修飾キーが、割り当てと違えば合わない (Shift と Alt の多い少ない)", () => {
    expect(shortcutAction(key("KeyT", { ctrlKey: true }), keymap)).toBeNull();
    expect(
      shortcutAction(key("KeyT", { ...m, altKey: true }), keymap),
    ).toBeNull();
  });

  it("Ctrl と Cmd を決めた割り当ては、その修飾キーだけに合う", () => {
    const custom = buildKeymap({
      ...DEFAULTS,
      newTab: "Ctrl+T",
      closePane: "Cmd+W",
      splitRow: "Alt+E",
    });
    expect(shortcutAction(key("KeyT", { ctrlKey: true }), custom)).toEqual({
      type: "newTab",
    });
    expect(shortcutAction(key("KeyT", { metaKey: true }), custom)).toBeNull();
    expect(
      shortcutAction(key("KeyT", { ctrlKey: true, metaKey: true }), custom),
    ).toBeNull();
    expect(shortcutAction(key("KeyW", { metaKey: true }), custom)).toEqual({
      type: "closeActivePane",
    });
    expect(shortcutAction(key("KeyW", { ctrlKey: true }), custom)).toBeNull();
    expect(shortcutAction(key("KeyE", { altKey: true }), custom)).toEqual({
      type: "split",
      direction: "row",
    });
  });

  it("割り当てを変えたら、古いキーは効かない", () => {
    const custom = buildKeymap({ ...DEFAULTS, newTab: "Ctrl+T" });
    expect(shortcutAction(key("KeyT", m), custom)).toBeNull();
  });
});

describe("isPaneCommand", () => {
  it("画面に届ける操作だけを、true にする", () => {
    expect(isPaneCommand({ type: "find" })).toBe(true);
    expect(isPaneCommand({ type: "copy" })).toBe(true);
    expect(isPaneCommand({ type: "paste" })).toBe(true);
    expect(isPaneCommand({ type: "newTab" })).toBe(false);
    expect(isPaneCommand({ type: "split", direction: "row" })).toBe(false);
  });
});

describe("shortcutLabel", () => {
  it("Mod は、OS の修飾キーの名前にする", () => {
    expect(shortcutLabel("Mod+Shift+C")).toBe("Ctrl+Shift+C");
    const agent = vi
      .spyOn(navigator, "userAgent", "get")
      .mockReturnValue("Macintosh");
    expect(shortcutLabel("Mod+Shift+C")).toBe("Cmd+Shift+C");
    agent.mockRestore();
  });
});
