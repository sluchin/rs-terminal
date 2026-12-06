/** 画面の分割の向き. `row` は左右に, `column` は上下に並べる. */
export type Direction = "row" | "column";

/** 分割した画面の木の節. 疑似端末を 1 つ表示する葉か, 2 つに分けた枝. */
export type PaneNode =
  | { kind: "leaf"; id: number }
  | {
      kind: "split";
      direction: Direction;
      first: PaneNode;
      second: PaneNode;
    };

/** タブ. 分割した画面の木と, キー入力を受ける画面を持つ. */
export interface Tab {
  id: number;
  root: PaneNode;
  /** キー入力を受ける画面 (葉) の ID. */
  activePane: number;
}

/** 画面全体の状態. */
export interface LayoutState {
  tabs: Tab[];
  activeTabId: number;
  /** 次に使う ID. タブと画面 (疑似端末) で, 共通の番号を使う. */
  nextId: number;
}

/** 状態を変える操作. */
export type LayoutAction =
  | { type: "newTab" }
  | { type: "closeTab"; tabId: number }
  | { type: "selectTab"; tabId: number }
  | { type: "cycleTab"; delta: number }
  | { type: "split"; direction: Direction }
  | { type: "closePane"; paneId: number }
  | { type: "closeActivePane" }
  | { type: "selectPane"; paneId: number };

/**
 * 木の葉の ID を, 左 (上) から順に並べる.
 *
 * @param node - 木.
 * @returns 葉の ID の配列.
 */
export function leaves(node: PaneNode): number[] {
  return node.kind === "leaf"
    ? [node.id]
    : [...leaves(node.first), ...leaves(node.second)];
}

/**
 * 葉を 2 つに分ける. 元の葉は先 (左か上) に, 新しい葉は後に置く.
 *
 * @param node - 木.
 * @param id - 分ける葉の ID.
 * @param direction - 分割の向き.
 * @param newId - 新しい葉の ID.
 * @returns 分けたあとの木. `id` の葉が無ければ, 同じ木.
 */
export function splitLeaf(
  node: PaneNode,
  id: number,
  direction: Direction,
  newId: number,
): PaneNode {
  if (node.kind === "leaf") {
    return node.id === id
      ? {
          kind: "split",
          direction,
          first: node,
          second: { kind: "leaf", id: newId },
        }
      : node;
  }
  return {
    ...node,
    first: splitLeaf(node.first, id, direction, newId),
    second: splitLeaf(node.second, id, direction, newId),
  };
}

/**
 * 葉を取り除く. 枝の片方が無くなったら, 残った方を枝の代わりにする.
 *
 * @param node - 木.
 * @param id - 取り除く葉の ID.
 * @returns 取り除いたあとの木. 葉が無くなったら `null`.
 */
export function removeLeaf(node: PaneNode, id: number): PaneNode | null {
  if (node.kind === "leaf") {
    return node.id === id ? null : node;
  }
  const first = removeLeaf(node.first, id);
  const second = removeLeaf(node.second, id);
  if (first === null) return second;
  if (second === null) return first;
  return { ...node, first, second };
}

/**
 * 新しいタブを 1 つ作る. 中には, 画面が 1 つある.
 *
 * @param id - タブの ID. 画面の ID は, `id + 1`.
 * @returns 新しいタブ.
 */
function createTab(id: number): Tab {
  return { id, root: { kind: "leaf", id: id + 1 }, activePane: id + 1 };
}

/**
 * 最初の状態を作る. タブが 1 つ, 画面が 1 つある.
 *
 * @returns 最初の状態.
 */
export function createLayoutState(): LayoutState {
  return { tabs: [createTab(1)], activeTabId: 1, nextId: 3 };
}

/**
 * 画面 (葉) を持つタブの位置を探す.
 *
 * @param state - 状態.
 * @param paneId - 画面の ID.
 * @returns タブの位置. 無ければ -1.
 */
function tabIndexOfPane(state: LayoutState, paneId: number): number {
  return state.tabs.findIndex((tab) => leaves(tab.root).includes(paneId));
}

/**
 * タブを取り除く. 最後のタブを取り除いたら, 新しいタブを 1 つ作る (画面が空にならないように).
 *
 * @param state - 状態.
 * @param index - 取り除くタブの位置.
 * @returns 取り除いたあとの状態.
 */
function removeTabAt(state: LayoutState, index: number): LayoutState {
  const removed = state.tabs[index];
  const tabs = state.tabs.filter((_, i) => i !== index);
  if (tabs.length === 0) {
    const fresh = createTab(state.nextId);
    return { tabs: [fresh], activeTabId: fresh.id, nextId: state.nextId + 2 };
  }
  const activeTabId =
    removed.id === state.activeTabId
      ? tabs[Math.min(index, tabs.length - 1)].id
      : state.activeTabId;
  return { ...state, tabs, activeTabId };
}

/**
 * 状態に, 操作を適用する.
 *
 * @param state - いまの状態.
 * @param action - 操作.
 * @returns 新しい状態. 何も変わらないときは, 同じ状態.
 */
export function layoutReducer(
  state: LayoutState,
  action: LayoutAction,
): LayoutState {
  switch (action.type) {
    case "newTab": {
      const tab = createTab(state.nextId);
      return {
        tabs: [...state.tabs, tab],
        activeTabId: tab.id,
        nextId: state.nextId + 2,
      };
    }
    case "closeTab": {
      const index = state.tabs.findIndex((tab) => tab.id === action.tabId);
      return index < 0 ? state : removeTabAt(state, index);
    }
    case "selectTab":
      return state.tabs.some((tab) => tab.id === action.tabId)
        ? { ...state, activeTabId: action.tabId }
        : state;
    case "cycleTab": {
      const index = state.tabs.findIndex((tab) => tab.id === state.activeTabId);
      const count = state.tabs.length;
      const next = (((index + action.delta) % count) + count) % count;
      return { ...state, activeTabId: state.tabs[next].id };
    }
    case "split": {
      const index = state.tabs.findIndex((tab) => tab.id === state.activeTabId);
      const tab = state.tabs[index];
      const root = splitLeaf(
        tab.root,
        tab.activePane,
        action.direction,
        state.nextId,
      );
      const tabs = state.tabs.map((t, i) =>
        i === index ? { ...tab, root, activePane: state.nextId } : t,
      );
      return { ...state, tabs, nextId: state.nextId + 1 };
    }
    case "closePane": {
      const index = tabIndexOfPane(state, action.paneId);
      if (index < 0) return state;
      const tab = state.tabs[index];
      const root = removeLeaf(tab.root, action.paneId);
      if (root === null) return removeTabAt(state, index);
      const remaining = leaves(root);
      const activePane = remaining.includes(tab.activePane)
        ? tab.activePane
        : remaining[0];
      const tabs = state.tabs.map((t, i) =>
        i === index ? { ...tab, root, activePane } : t,
      );
      return { ...state, tabs };
    }
    case "closeActivePane": {
      const tab = state.tabs.find((t) => t.id === state.activeTabId) as Tab;
      return layoutReducer(state, {
        type: "closePane",
        paneId: tab.activePane,
      });
    }
    case "selectPane": {
      const index = tabIndexOfPane(state, action.paneId);
      if (index < 0) return state;
      const tabs = state.tabs.map((t, i) =>
        i === index ? { ...t, activePane: action.paneId } : t,
      );
      return { ...state, tabs, activeTabId: state.tabs[index].id };
    }
  }
}

/**
 * キー入力を, 操作に直す.
 *
 * | キー | 操作 |
 * | --- | --- |
 * | Ctrl (または Cmd) + Shift + T | 新しいタブ |
 * | Ctrl (または Cmd) + Shift + W | いまの画面を閉じる |
 * | Ctrl (または Cmd) + Shift + E | 左右に分ける |
 * | Ctrl (または Cmd) + Shift + O | 上下に分ける |
 * | Ctrl (または Cmd) + PageDown / PageUp | 次 / 前のタブ |
 *
 * @param event - キー入力 (必要な項目だけ).
 * @returns 操作. 対応するキーでなければ `null`.
 */
export function shortcutAction(event: {
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}): LayoutAction | null {
  if (!event.ctrlKey && !event.metaKey) return null;
  if (event.shiftKey) {
    switch (event.code) {
      case "KeyT":
        return { type: "newTab" };
      case "KeyW":
        return { type: "closeActivePane" };
      case "KeyE":
        return { type: "split", direction: "row" };
      case "KeyO":
        return { type: "split", direction: "column" };
    }
    return null;
  }
  if (event.code === "PageDown") return { type: "cycleTab", delta: 1 };
  if (event.code === "PageUp") return { type: "cycleTab", delta: -1 };
  return null;
}
