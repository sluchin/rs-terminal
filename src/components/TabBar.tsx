import { useRef, type ReactElement } from "react";

/** {@link TabBar} の引数. */
export interface TabBarProps {
  /** タブの ID を, 並べた順に. */
  tabIds: number[];
  /** 選んでいるタブの ID. */
  activeId: number;
  /** タブを選んだときに呼ぶ. */
  onSelect: (id: number) => void;
  /** タブを閉じるときに呼ぶ. */
  onClose: (id: number) => void;
  /** 新しいタブを作るときに呼ぶ. */
  onNew: () => void;
  /** タブをドラッグして, 別のタブの位置へ落としたときに, 動かすタブの ID と動かした先の位置で呼ぶ. */
  onMove: (id: number, toIndex: number) => void;
}

/**
 * タブの一覧と, 新しいタブを作るボタンを表示する.
 *
 * タブは, ドラッグして並べ替えられる.
 *
 * @param props - {@link TabBarProps}.
 * @returns タブの列を表す要素.
 */
export default function TabBar({
  tabIds,
  activeId,
  onSelect,
  onClose,
  onNew,
  onMove,
}: TabBarProps): ReactElement {
  // ドラッグ中のタブ. dataTransfer は, 環境によって読めないので使わない.
  const dragging = useRef<number | null>(null);

  return (
    <div className="tab-bar" role="tablist">
      {tabIds.map((id, index) => (
        <div
          key={id}
          className={id === activeId ? "tab tab-active" : "tab"}
          draggable
          onDragStart={() => {
            dragging.current = id;
          }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            if (dragging.current !== null) onMove(dragging.current, index);
            dragging.current = null;
          }}
        >
          <button
            role="tab"
            aria-selected={id === activeId}
            className="tab-title"
            onClick={() => onSelect(id)}
          >
            {`端末 ${index + 1}`}
          </button>
          <button
            aria-label={`端末 ${index + 1} を閉じる`}
            className="tab-close"
            onClick={() => onClose(id)}
          >
            ×
          </button>
        </div>
      ))}
      <button aria-label="新しいタブ" className="tab-new" onClick={onNew}>
        +
      </button>
    </div>
  );
}
