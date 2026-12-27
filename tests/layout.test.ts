import { describe, expect, it } from "vitest";
import {
  createLayoutState,
  idBaseFor,
  WINDOW_ID_SPAN,
  layoutReducer,
  leaves,
  removeLeaf,
  setRatioAt,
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
      ratio: 0.5,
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

describe("setRatioAt", () => {
  const tree = splitLeaf(splitLeaf(leaf(2), 2, "row", 3), 3, "column", 4);

  it("道筋が空なら、根の枝の割合を変える", () => {
    expect(setRatioAt(tree, [], 0.3)).toMatchObject({ ratio: 0.3 });
  });

  it("道筋をたどって、入れ子の枝の割合を変える", () => {
    const result = setRatioAt(tree, [1], 0.7) as Extract<
      PaneNode,
      { kind: "split" }
    >;
    expect(result.ratio).toBe(0.5);
    expect(result.second).toMatchObject({ ratio: 0.7 });
    const first = setRatioAt(tree, [0], 0.2) as Extract<
      PaneNode,
      { kind: "split" }
    >;
    expect(first.first).toEqual(leaf(2));
  });

  it("葉に着く道筋なら、変えない", () => {
    expect(setRatioAt(leaf(2), [], 0.3)).toEqual(leaf(2));
    expect(setRatioAt(tree, [0, 0], 0.3)).toEqual(tree);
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

  it("newTab にシェルを渡すと、そのタブの画面が、そのシェルを持つ", () => {
    const state = layoutReducer(initial, { type: "newTab", shell: "git-bash" });
    expect(state.tabs[1].root).toEqual({
      kind: "leaf",
      id: state.tabs[1].id + 1,
      shell: "git-bash",
    });
    expect(initial.tabs[0].root).not.toHaveProperty("shell");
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

  it("moveTab は、タブを別の位置へ動かす", () => {
    let state = layoutReducer(initial, { type: "newTab" });
    state = layoutReducer(state, { type: "newTab" });
    const [a, b, c] = state.tabs.map((t) => t.id);
    state = layoutReducer(state, { type: "moveTab", tabId: c, toIndex: 0 });
    expect(state.tabs.map((t) => t.id)).toEqual([c, a, b]);
    state = layoutReducer(state, { type: "moveTab", tabId: c, toIndex: 99 });
    expect(state.tabs.map((t) => t.id)).toEqual([a, b, c]);
  });

  it("moveTab は、位置が変わらないか、無いタブなら、変えない", () => {
    const state = layoutReducer(initial, { type: "newTab" });
    const [a] = state.tabs.map((t) => t.id);
    expect(
      layoutReducer(state, { type: "moveTab", tabId: a, toIndex: 0 }),
    ).toBe(state);
    expect(
      layoutReducer(state, { type: "moveTab", tabId: 999, toIndex: 0 }),
    ).toBe(state);
  });

  it("moveActiveTab は、選んでいるタブを隣へ動かす。端では、変えない", () => {
    let state = layoutReducer(initial, { type: "newTab" });
    const [a, b] = state.tabs.map((t) => t.id);
    expect(state.activeTabId).toBe(b);
    expect(layoutReducer(state, { type: "moveActiveTab", delta: 1 })).toBe(
      state,
    );
    state = layoutReducer(state, { type: "moveActiveTab", delta: -1 });
    expect(state.tabs.map((t) => t.id)).toEqual([b, a]);
    expect(state.activeTabId).toBe(b);
    expect(layoutReducer(state, { type: "moveActiveTab", delta: -1 })).toBe(
      state,
    );
  });

  it("resize は、枝の割合を変える。範囲に収める", () => {
    const split = layoutReducer(initial, { type: "split", direction: "row" });
    const tabId = split.tabs[0].id;
    const ratioOf = (s: LayoutState) =>
      (s.tabs[0].root as Extract<PaneNode, { kind: "split" }>).ratio;
    let state = layoutReducer(split, {
      type: "resize",
      tabId,
      path: [],
      ratio: 0.3,
    });
    expect(ratioOf(state)).toBe(0.3);
    state = layoutReducer(state, {
      type: "resize",
      tabId,
      path: [],
      ratio: -5,
    });
    expect(ratioOf(state)).toBe(0.1);
    state = layoutReducer(state, { type: "resize", tabId, path: [], ratio: 5 });
    expect(ratioOf(state)).toBe(0.9);
  });

  it("resize は、数でない割合なら、変えない。別のタブは変えない", () => {
    let state = layoutReducer(initial, { type: "split", direction: "row" });
    const tabId = state.tabs[0].id;
    expect(
      layoutReducer(state, { type: "resize", tabId, path: [], ratio: NaN }),
    ).toBe(state);
    state = layoutReducer(state, { type: "newTab" });
    const after = layoutReducer(state, {
      type: "resize",
      tabId: state.tabs[1].id,
      path: [],
      ratio: 0.2,
    });
    expect(after.tabs[0]).toBe(state.tabs[0]);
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

  it("createLayoutState は、基準より大きい番号から、ID を振る", () => {
    const state = createLayoutState(5_000_000);
    expect(state.tabs[0].id).toBe(5_000_001);
    expect(state.activeTabId).toBe(5_000_001);
    expect(state.tabs[0].activePane).toBe(5_000_002);
    expect(state.nextId).toBe(5_000_003);
    const next = layoutReducer(state, { type: "newTab" });
    expect(next.tabs[1].id).toBe(5_000_003);
  });

  it("idBaseFor は、最初のウィンドウでは 0、新しいウィンドウでは、番号ごとに範囲を分ける", () => {
    expect(idBaseFor("main")).toBe(0);
    expect(idBaseFor("w2")).toBe(WINDOW_ID_SPAN);
    expect(idBaseFor("w3")).toBe(2 * WINDOW_ID_SPAN);
    // 名前が違えば, 基準は 0 (想定していない名前でも, 動く)
    expect(idBaseFor("other")).toBe(0);
    expect(idBaseFor("w")).toBe(0);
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

  describe("タブの名前を変える", () => {
    it("renameTab は、名前 (前後の空白を除く) をタブに付ける", () => {
      const state = layoutReducer(initial, {
        type: "renameTab",
        tabId: initial.tabs[0].id,
        name: "  作業  ",
      });
      expect(state.tabs[0].name).toBe("作業");
    });

    it("空にすると、名前を外す", () => {
      let state = layoutReducer(initial, {
        type: "renameTab",
        tabId: initial.tabs[0].id,
        name: "作業",
      });
      state = layoutReducer(state, {
        type: "renameTab",
        tabId: initial.tabs[0].id,
        name: "   ",
      });
      expect(state.tabs[0]).not.toHaveProperty("name");
    });

    it("同じ名前か、無いタブなら、変えない", () => {
      const named = layoutReducer(initial, {
        type: "renameTab",
        tabId: initial.tabs[0].id,
        name: "作業",
      });
      expect(
        layoutReducer(named, {
          type: "renameTab",
          tabId: initial.tabs[0].id,
          name: "作業",
        }),
      ).toBe(named);
      expect(
        layoutReducer(initial, { type: "renameTab", tabId: 999, name: "x" }),
      ).toBe(initial);
      expect(
        layoutReducer(initial, {
          type: "renameTab",
          tabId: initial.tabs[0].id,
          name: "",
        }),
      ).toBe(initial);
    });
  });

  describe("右のタブと他のタブを閉じる", () => {
    const four = () => {
      let state = initial;
      for (let i = 0; i < 3; i++)
        state = layoutReducer(state, { type: "newTab" });
      return state;
    };

    it("closeRightTabs は、基準のタブより右を全て閉じる", () => {
      const state = four();
      const ids = state.tabs.map((t) => t.id);
      const next = layoutReducer(state, {
        type: "closeRightTabs",
        tabId: ids[1],
      });
      expect(next.tabs.map((t) => t.id)).toEqual([ids[0], ids[1]]);
    });

    it("選んでいるタブを閉じたら、基準のタブを選ぶ", () => {
      const state = four();
      const ids = state.tabs.map((t) => t.id);
      expect(state.activeTabId).toBe(ids[3]);
      const next = layoutReducer(state, {
        type: "closeRightTabs",
        tabId: ids[1],
      });
      expect(next.activeTabId).toBe(ids[1]);
    });

    it("選んでいるタブが残るときは、選択を変えない", () => {
      const state = layoutReducer(four(), {
        type: "selectTab",
        tabId: four().tabs[0].id,
      });
      const ids = state.tabs.map((t) => t.id);
      const next = layoutReducer(state, {
        type: "closeRightTabs",
        tabId: ids[1],
      });
      expect(next.activeTabId).toBe(ids[0]);
    });

    it("closeRightTabs は、いちばん右のタブか、無いタブなら、変えない", () => {
      const state = four();
      const last = state.tabs[3].id;
      expect(
        layoutReducer(state, { type: "closeRightTabs", tabId: last }),
      ).toBe(state);
      expect(layoutReducer(state, { type: "closeRightTabs", tabId: 999 })).toBe(
        state,
      );
    });

    it("closeOtherTabs は、基準のタブだけを残して、選ぶ", () => {
      const state = four();
      const ids = state.tabs.map((t) => t.id);
      const next = layoutReducer(state, {
        type: "closeOtherTabs",
        tabId: ids[1],
      });
      expect(next.tabs.map((t) => t.id)).toEqual([ids[1]]);
      expect(next.activeTabId).toBe(ids[1]);
    });

    it("closeOtherTabs は、タブが 1 つか、無いタブなら、変えない", () => {
      const state = four();
      expect(layoutReducer(state, { type: "closeOtherTabs", tabId: 999 })).toBe(
        state,
      );
      expect(
        layoutReducer(initial, {
          type: "closeOtherTabs",
          tabId: initial.tabs[0].id,
        }),
      ).toBe(initial);
    });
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

describe("ピン留め", () => {
  const three = () => {
    let state = createLayoutState();
    state = layoutReducer(state, { type: "newTab" });
    return layoutReducer(state, { type: "newTab" });
  };
  const ids = (state: LayoutState) => state.tabs.map((tab) => tab.id);

  it("留めたタブは左端に並び、ほかのタブと混ざらず、他を閉じても残る", () => {
    let state = three();
    const [a, b, c] = ids(state);
    state = layoutReducer(state, { type: "togglePin", tabId: c });
    state = layoutReducer(state, { type: "togglePin", tabId: b });
    expect(ids(state)).toEqual([c, b, a]);
    state = layoutReducer(state, { type: "moveTab", tabId: c, toIndex: 2 });
    expect(ids(state)).toEqual([b, c, a]);
    state = layoutReducer(state, { type: "moveTab", tabId: a, toIndex: 0 });
    expect(ids(state)).toEqual([b, c, a]);
    state = layoutReducer(state, { type: "closeOtherTabs", tabId: b });
    expect(ids(state)).toEqual([b, c]);
    state = layoutReducer(state, { type: "togglePin", tabId: b });
    expect(ids(state)).toEqual([c, b]);
    expect(layoutReducer(state, { type: "togglePin", tabId: 999 })).toBe(state);
  });
});
