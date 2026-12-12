import { useEffect, useRef, type ReactElement } from "react";

/** メニューの 1 項目. */
export interface ContextMenuItem {
  /** 表示する文字列. */
  label: string;
  /** true なら選べない. */
  disabled?: boolean;
  /** 選んだときの処理. */
  onSelect: () => void;
}

interface ContextMenuProps {
  /** 表示する位置 (画面の左端からの距離, ピクセル). */
  x: number;
  /** 表示する位置 (画面の上端からの距離, ピクセル). */
  y: number;
  items: ContextMenuItem[];
  /** メニューを閉じる. 項目を選んだあとにも呼ぶ. */
  onClose: () => void;
}

/**
 * 右クリックで開くメニュー.
 *
 * 項目を選ぶ、メニューの外を押す、Esc を押す、ウィンドウがフォーカスを失うと、閉じる.
 */
export default function ContextMenu({
  x,
  y,
  items,
  onClose,
}: ContextMenuProps): ReactElement {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      style={{ left: x, top: y }}
    >
      {items.map((item) => (
        <button
          key={item.label}
          role="menuitem"
          disabled={item.disabled}
          onClick={() => {
            onClose();
            item.onSelect();
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
