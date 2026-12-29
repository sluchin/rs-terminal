import { useRef, useState, type ReactElement } from "react";
import { APP_NAME } from "@/components/AboutDialog";
import ContextMenu from "@/components/ContextMenu";
import { t } from "@/i18n";

/** {@link AppMenu} の引数. */
export interface AppMenuProps {
  /** 「新しいタブ」を選んだときに呼ぶ. */
  onNewTab: () => void;
  /** 「クリップボードの履歴」を選んだときに呼ぶ. */
  onHistory: () => void;
  /** 「新しいウィンドウ」を選んだときに呼ぶ. */
  onNewWindow: () => void;
  /** 「ログを開始」か「ログを停止」を選んだときに呼ぶ. */
  onToggleLog: () => void;
  /** 選んでいる画面の出力を, 記録中か. 項目の名前が変わる. */
  logging: boolean;
  /** メニューを開くときに呼ぶ (記録中かを, 調べ直すため). */
  onOpen: () => void;
  /** 「更新を確認」を選んだときに呼ぶ. */
  onCheckForUpdates: () => void;
  /** 「〜について」を選んだときに呼ぶ. */
  onAbout: () => void;
}

/**
 * タブ列の右端に置く, 「≡」のボタンと, アプリのメニュー.
 *
 * メニューには, 新しいタブ, 新しいウィンドウ, クリップボードの履歴, ログの開始 (記録中は停止), 更新の確認,
 * 「〜について」を出す. ボタンの下に, 右端をそろえて開く. 項目を選ぶ, 外を押す, Esc を押すと, 閉じる.
 *
 * @param props - {@link AppMenuProps}.
 * @returns ボタンと, 開いているメニューを表す要素.
 */
export default function AppMenu({
  onNewTab,
  onHistory,
  onNewWindow,
  onToggleLog,
  logging,
  onOpen,
  onCheckForUpdates,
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
    onOpen();
    const rect = (
      buttonRef.current as HTMLButtonElement
    ).getBoundingClientRect();
    setAnchor({ x: rect.right, y: rect.bottom });
  };

  return (
    <>
      <button
        ref={buttonRef}
        aria-label={t("Menu")}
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
            { label: t("New tab"), onSelect: onNewTab },
            { label: t("New window"), onSelect: onNewWindow },
            { label: t("Clipboard history"), onSelect: onHistory },
            {
              label: logging ? t("Stop logging") : t("Start logging"),
              onSelect: onToggleLog,
            },
            { label: t("Check for updates"), onSelect: onCheckForUpdates },
            { label: t("About {name}", { name: APP_NAME }), onSelect: onAbout },
          ]}
          onClose={() => setAnchor(null)}
        />
      )}
    </>
  );
}
