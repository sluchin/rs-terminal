import { useEffect, useRef, type ReactElement, type RefObject } from "react";

/** メニューの 1 項目. */
export interface ContextMenuItem {
  /** 表示する文字列. */
  label: string;
  /** 右に出すキー. */
  shortcut?: string;
  /** true なら選べない. */
  disabled?: boolean;
  /** 選んだときの処理. */
  onSelect: () => void;
}

interface ContextMenuProps {
  /** 表示する位置 (画面の左端からの距離, ピクセル). `align` が `right` なら, メニューの右端の位置. */
  x: number;
  /** 表示する位置 (画面の上端からの距離, ピクセル). */
  y: number;
  items: ContextMenuItem[];
  /** `right` なら, `x` をメニューの右端にそろえる (画面の右端のボタンから開くとき, はみ出さないようにする). 既定は `left`. */
  align?: "left" | "right";
  /** この要素の中を押したときは, 外を押したことにしない (メニューを開いたボタン自身が, 開閉を切り替えるため). */
  ignoreRef?: RefObject<HTMLElement | null>;
  /** メニューを閉じる. 項目を選んだあとにも呼ぶ. */
  onClose: () => void;
}

/**
 * 右クリックで開くメニュー.
 *
 * 項目を選ぶ, メニューの外を押す, Esc を押す, ウィンドウがフォーカスを失うと, 閉じる.
 */
export default function ContextMenu({
  x,
  y,
  items,
  align = "left",
  ignoreRef,
  onClose,
}: ContextMenuProps): ReactElement {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (ignoreRef?.current?.contains(target)) return;
      onClose();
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
  }, [onClose, ignoreRef]);

  return (
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      style={
        align === "right"
          ? { right: window.innerWidth - x, top: y }
          : { left: x, top: y }
      }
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
          {item.shortcut && (
            <span className="context-menu-shortcut" aria-hidden="true">
              {item.shortcut}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
