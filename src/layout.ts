/** 画面の分割の向き. `row` は左右に, `column` は上下に並べる. */
export type Direction = "row" | "column";

/** 分割した画面の木の節. 疑似端末を 1 つ表示する葉か, 2 つに分けた枝. */
export type PaneNode =
  | {
      kind: "leaf";
      id: number;
      /** この画面で使うシェル (`list_shells` の値). 無ければ, 設定のシェル. */
      shell?: string;
    }
  | {
      kind: "split";
      direction: Direction;
      /** 先 (左か上) が占める割合 (0 から 1). */
      ratio: number;
      first: PaneNode;
      second: PaneNode;
    };

/** 分割の割合の下限. 小さくしすぎて, 画面が見えなくならないようにする. */
export const MIN_RATIO = 0.1;
/** 分割の割合の既定値. */
export const DEFAULT_RATIO = 0.5;

/** タブ. 分割した画面の木と, キー入力を受ける画面を持つ. */
export interface Tab {
  id: number;
  root: PaneNode;
  /** 手で付けた名前. 無ければ, 端末のタイトル (無ければ「ターミナル」) を出す. */
  name?: string;
  /** ピン留めしたか. ピン留めしたタブは, 左端に並べる. */
  pinned?: boolean;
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
  | { type: "newTab"; shell?: string }
  | { type: "closeTab"; tabId: number }
  | { type: "renameTab"; tabId: number; name: string }
  | { type: "closeRightTabs"; tabId: number }
  | { type: "closeOtherTabs"; tabId: number }
  | { type: "togglePin"; tabId: number }
  | { type: "selectTab"; tabId: number }
  | { type: "cycleTab"; delta: number }
  | { type: "moveTab"; tabId: number; toIndex: number }
  | { type: "moveActiveTab"; delta: number }
  | { type: "resize"; tabId: number; path: number[]; ratio: number }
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
          ratio: DEFAULT_RATIO,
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
 * 枝の割合を変える.
 *
 * @param node - 木.
 * @param path - 根から枝までの道筋. 先 (左か上) の子は 0, 後の子は 1.
 * @param ratio - 新しい割合.
 * @returns 変えたあとの木. 道筋が枝に着かないときは, 同じ木.
 */
export function setRatioAt(
  node: PaneNode,
  path: number[],
  ratio: number,
): PaneNode {
  if (node.kind === "leaf") return node;
  if (path.length === 0) return { ...node, ratio };
  const [head, ...rest] = path;
  return head === 0
    ? { ...node, first: setRatioAt(node.first, rest, ratio) }
    : { ...node, second: setRatioAt(node.second, rest, ratio) };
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
 * @param shell - 画面で使うシェル. 省略したら, 設定のシェル.
 * @returns 新しいタブ.
 */
function createTab(id: number, shell?: string): Tab {
  const leaf: PaneNode = { kind: "leaf", id: id + 1 };
  if (shell !== undefined) leaf.shell = shell;
  return { id, root: leaf, activePane: id + 1 };
}

/** ウィンドウごとの, ID の幅. ウィンドウが違っても, 疑似端末の ID が重ならないようにする. */
export const WINDOW_ID_SPAN = 1_000_000;

/**
 * ウィンドウの名前から, ID の基準を決める.
 *
 * 最初のウィンドウ (`main`) は 0. 新しいウィンドウ (`w2`, `w3`, ...) は, 番号 n に対して `(n - 1) * WINDOW_ID_SPAN`.
 * 疑似端末の ID は, バックエンドが全ウィンドウで共有して使うので, ウィンドウごとに範囲を分ける.
 *
 * @param label - ウィンドウの名前.
 * @returns ID の基準 (この値より大きい番号から振る).
 */
export function idBaseFor(label: string): number {
  const match = /^w(\d+)$/.exec(label);
  return match === null ? 0 : (Number(match[1]) - 1) * WINDOW_ID_SPAN;
}

/**
 * 最初の状態を作る. タブが 1 つ, 画面が 1 つある.
 *
 * @param base - ID の基準 ([`idBaseFor`]). この値より大きい番号から振る.
 * @returns 最初の状態.
 */
export function createLayoutState(base = 0): LayoutState {
  return {
    tabs: [createTab(base + 1)],
    activeTabId: base + 1,
    nextId: base + 3,
  };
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
    return {
      tabs: [fresh],
      activeTabId: fresh.id,
      nextId: state.nextId + 2,
    };
  }
  const activeTabId =
    removed.id === state.activeTabId
      ? tabs[Math.min(index, tabs.length - 1)].id
      : state.activeTabId;
  return { ...state, tabs, activeTabId };
}

/**
 * 基準のタブを残して, ほかのタブを取り除く.
 *
 * 選んでいるタブを取り除いたときは, 基準のタブを選ぶ.
 *
 * @param state - 状態.
 * @param index - 基準のタブの位置.
 * @param keep - 位置が, 残すタブのものなら true を返す関数.
 * @returns 取り除いたあとの状態. 取り除くタブが無いときは, 同じ状態.
 */
function keepTabs(
  state: LayoutState,
  index: number,
  keep: (position: number) => boolean,
): LayoutState {
  const tabs = state.tabs.filter((_, position) => keep(position));
  if (index < 0 || tabs.length === state.tabs.length) return state;
  const activeTabId = tabs.some((tab) => tab.id === state.activeTabId)
    ? state.activeTabId
    : state.tabs[index].id;
  return { ...state, tabs, activeTabId };
}

/**
 * タブを別の位置へ動かす.
 *
 * @param state - 状態.
 * @param from - 動かすタブの位置.
 * @param to - 動かした先の位置. 範囲の外なら, 端に寄せる.
 * @returns 動かしたあとの状態. 位置が変わらないときは, 同じ状態.
 */
function moveTabAt(state: LayoutState, from: number, to: number): LayoutState {
  if (from < 0) return state;
  // ピン留めしたタブと, ほかのタブは, 混ぜない
  const pinned = state.tabs.filter((tab) => tab.pinned).length;
  const [first, last] = state.tabs[from].pinned
    ? [0, pinned - 1]
    : [pinned, state.tabs.length - 1];
  const target = Math.min(Math.max(to, first), last);
  if (from === target) return state;
  const tabs = [...state.tabs];
  const [moved] = tabs.splice(from, 1);
  tabs.splice(target, 0, moved);
  return { ...state, tabs };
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
      const tab = createTab(state.nextId, action.shell);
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
    case "renameTab": {
      const name = action.name.trim();
      const index = state.tabs.findIndex((tab) => tab.id === action.tabId);
      if (index < 0 || (state.tabs[index].name ?? "") === name) return state;
      const renamed: Tab = { ...state.tabs[index], name };
      if (name === "") delete renamed.name;
      const tabs = [...state.tabs];
      tabs[index] = renamed;
      return { ...state, tabs };
    }
    case "closeRightTabs": {
      const index = state.tabs.findIndex((tab) => tab.id === action.tabId);
      return keepTabs(state, index, (position) => position <= index);
    }
    case "closeOtherTabs": {
      const index = state.tabs.findIndex((tab) => tab.id === action.tabId);
      return keepTabs(
        state,
        index,
        (position) => position === index || !!state.tabs[position].pinned,
      );
    }
    case "togglePin": {
      const tab = state.tabs.find((t) => t.id === action.tabId);
      if (tab === undefined) return state;
      // 留めたら留めたタブの末尾へ, 外したら残りのタブの先頭へ移す
      const others = state.tabs.filter((t) => t !== tab);
      const at = others.filter((t) => t.pinned).length;
      others.splice(at, 0, { ...tab, pinned: !tab.pinned });
      return { ...state, tabs: others };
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
    case "moveTab":
      return moveTabAt(
        state,
        state.tabs.findIndex((tab) => tab.id === action.tabId),
        action.toIndex,
      );
    case "moveActiveTab": {
      const index = state.tabs.findIndex((tab) => tab.id === state.activeTabId);
      const target = index + action.delta;
      // 端のタブを, さらに端へ動かす操作は, 何もしない (回り込まない)
      return target < 0 || target >= state.tabs.length
        ? state
        : moveTabAt(state, index, target);
    }
    case "resize": {
      if (!Number.isFinite(action.ratio)) return state;
      const ratio = Math.min(Math.max(action.ratio, MIN_RATIO), 1 - MIN_RATIO);
      return {
        ...state,
        tabs: state.tabs.map((tab) =>
          tab.id === action.tabId
            ? { ...tab, root: setRatioAt(tab.root, action.path, ratio) }
            : tab,
        ),
      };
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
