import { useEffect, type ReactElement } from "react";
import type { AppInfo } from "@/services/tauriApi";
import { t } from "@/i18n";

/** アプリの名前 (メニューの「〜について」の項目に出す). */
export const APP_NAME = "rsterminal";
/** ライセンスの名前 (`src-tauri/Cargo.toml` の `license`). */
export const LICENSE = "GPL-3.0-or-later";
/** ソースコードのリポジトリ. */
export const REPOSITORY = "https://github.com/sluchin/rs-terminal";

/** {@link AboutDialog} の引数. */
export interface AboutDialogProps {
  /** 表示する名前とバージョン. */
  info: AppInfo;
  /** ダイアログを閉じるときに呼ぶ. */
  onClose: () => void;
}

/**
 * アプリの名前, バージョン, ライセンス, リポジトリを出すダイアログ.
 *
 * 「閉じる」ボタン, Esc, ダイアログの外を押すと, 閉じる.
 *
 * @param props - {@link AboutDialogProps}.
 * @returns ダイアログを表す要素.
 */
export default function AboutDialog({
  info,
  onClose,
}: AboutDialogProps): ReactElement {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="about-backdrop" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("About {name}", { name: info.name })}
        className="about"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2>{info.name}</h2>
        <dl>
          <dt>{t("Version")}</dt>
          <dd>{info.version}</dd>
          <dt>{t("License")}</dt>
          <dd>{LICENSE}</dd>
          <dt>{t("Repository")}</dt>
          <dd>{REPOSITORY}</dd>
        </dl>
        <button autoFocus onClick={onClose}>
          {t("Close")}
        </button>
      </div>
    </div>
  );
}
