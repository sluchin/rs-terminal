import type { ReactElement } from "react";
import type { PaneNode } from "@/layout";
import TerminalView from "@/components/TerminalView";

/** {@link PaneTree} の引数. */
export interface PaneTreeProps {
  /** 表示する木. */
  node: PaneNode;
  /** キー入力を受ける画面の ID. このタブが見えていないときは `null`. */
  activePane: number | null;
  /** 画面をクリックしたときに呼ぶ. */
  onFocus: (id: number) => void;
  /** 画面の疑似端末が終了したときに呼ぶ. */
  onExit: (id: number) => void;
}

/**
 * 分割した画面の木を, 入れ子の要素として表示する.
 *
 * 葉には端末を 1 つ置き, 枝は 2 つの子を, 左右か上下に並べる.
 *
 * @param props - {@link PaneTreeProps}.
 * @returns 木を表す要素.
 */
export default function PaneTree({
  node,
  activePane,
  onFocus,
  onExit,
}: PaneTreeProps): ReactElement {
  if (node.kind === "leaf") {
    const active = node.id === activePane;
    return (
      <div
        className={active ? "pane pane-active" : "pane"}
        onMouseDown={() => onFocus(node.id)}
      >
        <TerminalView
          id={node.id}
          active={active}
          onExit={() => onExit(node.id)}
        />
      </div>
    );
  }
  return (
    <div className={`split split-${node.direction}`}>
      <PaneTree
        node={node.first}
        activePane={activePane}
        onFocus={onFocus}
        onExit={onExit}
      />
      <PaneTree
        node={node.second}
        activePane={activePane}
        onFocus={onFocus}
        onExit={onExit}
      />
    </div>
  );
}
