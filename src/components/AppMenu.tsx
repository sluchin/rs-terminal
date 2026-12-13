import { useRef, useState, type ReactElement } from "react";
import { APP_NAME } from "@/components/AboutDialog";
import ContextMenu from "@/components/ContextMenu";

/** {@link AppMenu} の引数. */
export interface AppMenuProps {
  /** 「新しいタブ」を選んだときに呼ぶ. */
  onNewTab: () => void;
  /** 「新しいウィンドウ」を選んだときに呼ぶ. */
  onNewWindow: () => void;
  /** 「〜について」を選んだときに呼ぶ. */
  onAbout: () => void;
}

/**
 * タブ列の右端に置く, 「≡」のボタンと、アプリのメニュー.
 *
 * メニューには、新しいタブ、新しいウィンドウ、「〜について」を出す.
 * ボタンの下に、右端をそろえて開く. 項目を選ぶ、外を押す、Esc を押すと、閉じる.
 *
 * @param props - {@link AppMenuProps}.
 * @returns ボタンと, 開いているメニューを表す要素.
 */
export default function AppMenu({
  onNewTab,
  onNewWindow,
  onAbout,
}: AppMenuProps): ReactElement {
  const buttonRef = useRef<HTMLButtonElement>(null);
  // メニューを開いている位置 (ボタンの右下). null なら閉じている.
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);

  const toggle = (): void => {
    if (anchor !== null) {
      setAnchor(null);
      return;
    }
    const rect = (
      buttonRef.current as HTMLButtonElement
    ).getBoundingClientRect();
    setAnchor({ x: rect.right, y: rect.bottom });
  };

  return (
    <>
      <button
        ref={buttonRef}
        aria-label="メニュー"
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        className="app-menu-button"
        onClick={toggle}
      >
        ≡
      </button>
      {anchor !== null && (
        <ContextMenu
          x={anchor.x}
          y={anchor.y}
          align="right"
          ignoreRef={buttonRef}
          items={[
            { label: "新しいタブ", onSelect: onNewTab },
            { label: "新しいウィンドウ", onSelect: onNewWindow },
            { label: `${APP_NAME} について`, onSelect: onAbout },
          ]}
          onClose={() => setAnchor(null)}
        />
      )}
    </>
  );
}
