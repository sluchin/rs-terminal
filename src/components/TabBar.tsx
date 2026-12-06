import type { ReactElement } from "react";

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
}

/**
 * タブの一覧と, 新しいタブを作るボタンを表示する.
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
}: TabBarProps): ReactElement {
  return (
    <div className="tab-bar" role="tablist">
      {tabIds.map((id, index) => (
        <div key={id} className={id === activeId ? "tab tab-active" : "tab"}>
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
