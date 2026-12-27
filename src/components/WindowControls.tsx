import type { ReactElement } from "react";
import log from "loglevel";
import { t } from "@/i18n";
import {
  minimizeWindow,
  quitApp,
  toggleMaximizeWindow,
} from "@/services/tauriApi";

/**
 * OS の枠が無いウィンドウの, 最小化, 最大化, 閉じるのボタン.
 *
 * @returns ボタンの並び.
 */
export default function WindowControls(): ReactElement {
  const run = (action: () => Promise<void>) => (): void => {
    action().catch((e) => log.error("window control failed", e));
  };
  return (
    <div className="window-controls">
      <button aria-label={t("Minimize")} onClick={run(minimizeWindow)}>
        <span className="window-minimize" />
      </button>
      <button aria-label={t("Maximize")} onClick={run(toggleMaximizeWindow)}>
        <span className="window-maximize" />
      </button>
      <button aria-label={t("Close window")} onClick={run(quitApp)}>
        ×
      </button>
    </div>
  );
}
