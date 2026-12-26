import { useRef, type MouseEvent, type ReactElement } from "react";
import { DEFAULT_RATIO, type PaneNode } from "@/layout";
import TerminalView from "@/components/TerminalView";

/** {@link PaneTree} の引数. */
export interface PaneTreeProps {
  /** 表示する木. */
  node: PaneNode;
  /** `node` の, 根からの道筋. 先 (左か上) の子は 0, 後の子は 1. 根は空. */
  path?: number[];
  /** キー入力を受ける画面の ID. このタブが見えていないときは `null`. */
  activePane: number | null;
  /** 画面をクリックしたときに呼ぶ. */
  onFocus: (id: number) => void;
  /** 画面の疑似端末が終了したときに呼ぶ. */
  onExit: (id: number) => void;
  /** 画面の端末のタイトルが変わったときに, 画面の ID と新しいタイトルで呼ぶ. */
  onTitle: (id: number, title: string) => void;
  /** 境界をドラッグして割合を変えたときに, 枝の道筋と新しい割合で呼ぶ. */
  onResize: (path: number[], ratio: number) => void;
}

/**
 * 分割した画面の木を, 入れ子の要素として表示する.
 *
 * 葉には端末を 1 つ置き, 枝は 2 つの子を, 左右か上下に並べる. 子のあいだの境界をドラッグすると,
 * 割合を変えられる (ダブルクリックで, 半分ずつに戻す).
 *
 * @param props - {@link PaneTreeProps}.
 * @returns 木を表す要素.
 */
export default function PaneTree({
  node,
  path = [],
  activePane,
  onFocus,
  onExit,
  onTitle,
  onResize,
}: PaneTreeProps): ReactElement {
  const container = useRef<HTMLDivElement>(null);

  if (node.kind === "leaf") {
    const active = node.id === activePane;
    return (
      <div
        className={active ? "pane pane-active" : "pane"}
        onMouseDownCapture={() => onFocus(node.id)}
      >
        <TerminalView
          id={node.id}
          shell={node.shell}
          active={active}
          onExit={() => onExit(node.id)}
          onTitle={(title) => onTitle(node.id, title)}
        />
      </div>
    );
  }

  const isRow = node.direction === "row";
  const startDrag = (event: MouseEvent): void => {
    event.preventDefault();
    const onMove = (move: globalThis.MouseEvent): void => {
      // ドラッグの途中で, この枝が消えた (画面が閉じた) ときは, 何もしない
      const rect = container.current?.getBoundingClientRect();
      if (!rect) return;
      onResize(
        path,
        isRow
          ? (move.clientX - rect.left) / rect.width
          : (move.clientY - rect.top) / rect.height,
      );
    };
    const onUp = (): void => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const child = (side: 0 | 1): ReactElement => (
    <div
      className="split-child"
      style={{ flex: `${side === 0 ? node.ratio : 1 - node.ratio} 1 0` }}
    >
      <PaneTree
        node={side === 0 ? node.first : node.second}
        path={[...path, side]}
        activePane={activePane}
        onFocus={onFocus}
        onExit={onExit}
        onTitle={onTitle}
        onResize={onResize}
      />
    </div>
  );

  return (
    <div ref={container} className={`split split-${node.direction}`}>
      {child(0)}
      <div
        role="separator"
        aria-orientation={isRow ? "vertical" : "horizontal"}
        className={`divider divider-${node.direction}`}
        onMouseDown={startDrag}
        onDoubleClick={() => onResize(path, DEFAULT_RATIO)}
      />
      {child(1)}
    </div>
  );
}
