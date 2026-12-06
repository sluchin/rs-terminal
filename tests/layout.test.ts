import { describe, expect, it } from "vitest";
import {
  createLayoutState,
  layoutReducer,
  leaves,
  removeLeaf,
  shortcutAction,
  splitLeaf,
  type LayoutState,
  type PaneNode,
} from "@/layout";

const leaf = (id: number): PaneNode => ({ kind: "leaf", id });

describe("木の操作", () => {
  it("splitLeaf は葉を 2 つに分ける", () => {
    expect(splitLeaf(leaf(2), 2, "row", 9)).toEqual({
      kind: "split",
      direction: "row",
      first: leaf(2),
      second: leaf(9),
    });
  });

  it("splitLeaf は、別の葉ならそのまま返す", () => {
    expect(splitLeaf(leaf(2), 5, "row", 9)).toEqual(leaf(2));
  });

  it("splitLeaf は、枝の中の葉も分ける", () => {
    const tree = splitLeaf(leaf(2), 2, "row", 3);
    const result = splitLeaf(tree, 3, "column", 4);
    expect(leaves(result)).toEqual([2, 3, 4]);
  });

  it("removeLeaf は葉を取り除き、残った方を枝の代わりにする", () => {
    const tree = splitLeaf(leaf(2), 2, "row", 3);
    expect(removeLeaf(tree, 2)).toEqual(leaf(3));
    expect(removeLeaf(tree, 3)).toEqual(leaf(2));
  });

  it("removeLeaf は、最後の葉なら null、無い葉なら同じ木を返す", () => {
    expect(removeLeaf(leaf(2), 2)).toBeNull();
    expect(removeLeaf(leaf(2), 7)).toEqual(leaf(2));
  });

  it("removeLeaf は、残る枝の形を保つ", () => {
    const tree = splitLeaf(splitLeaf(leaf(2), 2, "row", 3), 3, "column", 4);
    expect(leaves(removeLeaf(tree, 2) as PaneNode)).toEqual([3, 4]);
  });
});

describe("layoutReducer", () => {
  const initial = createLayoutState();

  it("最初は、タブが 1 つで、画面が 1 つ", () => {
    expect(initial.tabs).toHaveLength(1);
    expect(leaves(initial.tabs[0].root)).toEqual([initial.tabs[0].activePane]);
    expect(initial.activeTabId).toBe(initial.tabs[0].id);
  });

  it("newTab はタブを足して、選ぶ", () => {
    const state = layoutReducer(initial, { type: "newTab" });
    expect(state.tabs).toHaveLength(2);
    expect(state.activeTabId).toBe(state.tabs[1].id);
    expect(state.nextId).toBe(initial.nextId + 2);
  });

  it("selectTab はタブを選ぶ。無いタブなら、変えない", () => {
    const two = layoutReducer(initial, { type: "newTab" });
    const first = layoutReducer(two, {
      type: "selectTab",
      tabId: two.tabs[0].id,
    });
    expect(first.activeTabId).toBe(two.tabs[0].id);
    expect(layoutReducer(two, { type: "selectTab", tabId: 999 })).toBe(two);
  });

  it("cycleTab は、端で回り込む", () => {
    let state = layoutReducer(initial, { type: "newTab" });
    state = layoutReducer(state, { type: "newTab" });
    const ids = state.tabs.map((t) => t.id);
    expect(state.activeTabId).toBe(ids[2]);
    state = layoutReducer(state, { type: "cycleTab", delta: 1 });
    expect(state.activeTabId).toBe(ids[0]);
    state = layoutReducer(state, { type: "cycleTab", delta: -1 });
    expect(state.activeTabId).toBe(ids[2]);
  });

  it("split は、選んでいる画面を分けて、新しい画面を選ぶ", () => {
    const state = layoutReducer(initial, { type: "split", direction: "row" });
    const tab = state.tabs[0];
    expect(leaves(tab.root)).toHaveLength(2);
    expect(tab.activePane).toBe(initial.nextId);
    expect(state.nextId).toBe(initial.nextId + 1);
  });

  it("split は、ほかのタブを変えない", () => {
    let state = layoutReducer(initial, { type: "newTab" });
    state = layoutReducer(state, { type: "split", direction: "column" });
    expect(leaves(state.tabs[0].root)).toHaveLength(1);
    expect(leaves(state.tabs[1].root)).toHaveLength(2);
  });

  it("closePane は、画面を取り除く。選んでいた画面なら、残った先頭を選ぶ", () => {
    let state = layoutReducer(initial, { type: "split", direction: "row" });
    const [a, b] = leaves(state.tabs[0].root);
    expect(state.tabs[0].activePane).toBe(b);
    state = layoutReducer(state, { type: "closePane", paneId: b });
    expect(leaves(state.tabs[0].root)).toEqual([a]);
    expect(state.tabs[0].activePane).toBe(a);
  });

  it("closePane は、選んでいない画面なら、選択を変えない", () => {
    let state = layoutReducer(initial, { type: "split", direction: "row" });
    const [a, b] = leaves(state.tabs[0].root);
    state = layoutReducer(state, { type: "closePane", paneId: a });
    expect(state.tabs[0].activePane).toBe(b);
  });

  it("closePane は、無い画面なら、変えない", () => {
    expect(layoutReducer(initial, { type: "closePane", paneId: 999 })).toBe(
      initial,
    );
  });

  it("タブの最後の画面を閉じると、タブも閉じる。選んでいたタブなら、隣を選ぶ", () => {
    let state = layoutReducer(initial, { type: "newTab" });
    const [first, second] = state.tabs;
    state = layoutReducer(state, {
      type: "closePane",
      paneId: second.activePane,
    });
    expect(state.tabs.map((t) => t.id)).toEqual([first.id]);
    expect(state.activeTabId).toBe(first.id);
  });

  it("選んでいないタブを閉じても、選択は変わらない", () => {
    let state = layoutReducer(initial, { type: "newTab" });
    const [first, second] = state.tabs;
    state = layoutReducer(state, { type: "closeTab", tabId: first.id });
    expect(state.tabs.map((t) => t.id)).toEqual([second.id]);
    expect(state.activeTabId).toBe(second.id);
  });

  it("closeTab は、無いタブなら、変えない", () => {
    expect(layoutReducer(initial, { type: "closeTab", tabId: 999 })).toBe(
      initial,
    );
  });

  it("最後のタブを閉じると、新しいタブを作る", () => {
    const state = layoutReducer(initial, {
      type: "closeTab",
      tabId: initial.tabs[0].id,
    });
    expect(state.tabs).toHaveLength(1);
    expect(state.tabs[0].id).toBe(initial.nextId);
    expect(state.activeTabId).toBe(initial.nextId);
    expect(state.nextId).toBe(initial.nextId + 2);
  });

  it("closeActivePane は、選んでいる画面を閉じる", () => {
    let state = layoutReducer(initial, { type: "split", direction: "row" });
    const [a] = leaves(state.tabs[0].root);
    state = layoutReducer(state, { type: "closeActivePane" });
    expect(leaves(state.tabs[0].root)).toEqual([a]);
  });

  it("selectPane は、画面を持つタブも選ぶ。無い画面なら、変えない", () => {
    let state: LayoutState = layoutReducer(initial, {
      type: "split",
      direction: "row",
    });
    const [a] = leaves(state.tabs[0].root);
    state = layoutReducer(state, { type: "newTab" });
    state = layoutReducer(state, { type: "selectPane", paneId: a });
    expect(state.activeTabId).toBe(state.tabs[0].id);
    expect(state.tabs[0].activePane).toBe(a);
    expect(layoutReducer(state, { type: "selectPane", paneId: 999 })).toBe(
      state,
    );
  });
});

describe("shortcutAction", () => {
  const key = (code: string, mods: Partial<Record<string, boolean>> = {}) =>
    shortcutAction({
      code,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      ...mods,
    });

  it("Ctrl+Shift+T/W/E/O", () => {
    const m = { ctrlKey: true, shiftKey: true };
    expect(key("KeyT", m)).toEqual({ type: "newTab" });
    expect(key("KeyW", m)).toEqual({ type: "closeActivePane" });
    expect(key("KeyE", m)).toEqual({ type: "split", direction: "row" });
    expect(key("KeyO", m)).toEqual({ type: "split", direction: "column" });
  });

  it("Cmd でも同じ", () => {
    expect(key("KeyT", { metaKey: true, shiftKey: true })).toEqual({
      type: "newTab",
    });
  });

  it("Ctrl+PageDown/PageUp", () => {
    expect(key("PageDown", { ctrlKey: true })).toEqual({
      type: "cycleTab",
      delta: 1,
    });
    expect(key("PageUp", { ctrlKey: true })).toEqual({
      type: "cycleTab",
      delta: -1,
    });
  });

  it("割り当てていないキーは null", () => {
    expect(key("KeyT")).toBeNull();
    expect(key("KeyX", { ctrlKey: true, shiftKey: true })).toBeNull();
    expect(key("KeyA", { ctrlKey: true })).toBeNull();
  });
});
