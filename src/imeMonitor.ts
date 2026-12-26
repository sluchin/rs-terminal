/**
 * IME の入力の不具合を検出して, ログに残す監視.
 *
 * 変換で確定した文字列と, その直後に端末から疑似端末へ送った文字列を比べる.
 * 食い違ったときだけ, 両方の文字列と, 直前の IME のイベントを, 警告のログに書く.
 * 変換していないときの IME のキー (keyCode 229) の直後に, 前に確定した文字列を送った場合も書く.
 */

import log from "loglevel";

/** 確定のあと, 送信がそろうのを待つ時間 (ミリ秒). xterm.js は, `setTimeout(0)` で送る. */
export const SETTLE_MS = 50;
/** ログに添える, 直前のイベントの数. */
export const HISTORY_SIZE = 20;
/** 送り直しを調べるために覚えておく, 確定した文字列の数. */
export const RECENT_SIZE = 5;

/** 食い違いの種類. */
export type ImeAnomaly = "duplicated" | "resent" | "lost";

/** {@link installImeMonitor} の戻り値. */
export interface ImeMonitor {
  /** 端末が疑似端末へ送る文字列を, 知らせる. */
  sent: (data: string) => void;
  /** 監視をやめる. */
  dispose: () => void;
}

/**
 * 確定した文字列と, 送った文字列を比べます.
 *
 * @param committed - 変換で確定した文字列.
 * @param sent - 確定のあとに送った文字列をつないだもの.
 * @param previous - 1 つ前に確定した文字列. 無ければ空.
 * @returns 食い違いの種類. 無ければ `null`.
 */
export function findAnomaly(
  committed: string,
  sent: string,
  previous: string,
): ImeAnomaly | null {
  const count = sent.split(committed).length - 1;
  if (count === 0) return "lost";
  if (count > 1) return "duplicated";
  const rest = sent.replace(committed, "");
  return previous !== "" && rest.includes(previous) ? "resent" : null;
}

/**
 * 端末を載せた要素に, 監視を取り付けます.
 *
 * @param container - 端末 (xterm.js) を載せた要素.
 * @returns {@link ImeMonitor}.
 */
export function installImeMonitor(container: HTMLElement): ImeMonitor {
  const logger = log.getLogger("ime");
  const history: string[] = [];
  let sent: string[] = [];
  let previous = "";
  // 直近に確定した文字列 (2 文字以上. 1 文字の句読点などは, 続けて打つので除く).
  const recent: string[] = [];
  let composing = false;
  // 変換していないときの keydown(229) の直後だけ, 値を持つ.
  let processKey: ReturnType<typeof setTimeout> | undefined;
  // 比べるのを待っている, 確定した文字列.
  let pending: {
    committed: string;
    timer: ReturnType<typeof setTimeout>;
  } | null = null;

  const record = (entry: string): void => {
    history.push(entry);
    if (history.length > HISTORY_SIZE) history.shift();
  };
  const settle = (): void => {
    if (pending === null) return;
    const { committed, timer } = pending;
    clearTimeout(timer);
    pending = null;
    const anomaly = findAnomaly(committed, sent.join(""), previous);
    if (anomaly !== null) {
      logger.warn(
        `IME input anomaly (${anomaly}): committed=${JSON.stringify(committed)}` +
          ` sent=${JSON.stringify(sent)} events=${history.join(" ")}`,
      );
    }
    previous = committed;
    sent = [];
  };

  const disarm = (): void => {
    clearTimeout(processKey);
    processKey = undefined;
  };
  // 確定を伴わない送り直し. 確定を待っている間の送信は, settle が比べる.
  const checkResent = (data: string): void => {
    if (processKey === undefined || pending !== null) return;
    const committed = recent.find((text) => data.includes(text));
    if (committed === undefined) return;
    logger.warn(
      `IME input anomaly (resent-without-composition):` +
        ` committed=${JSON.stringify(committed)} sent=${JSON.stringify(data)}` +
        ` events=${history.join(" ")}`,
    );
  };

  // 変換中でないキーの文字は, ログに残さない (パスワードの入力などが入るため).
  const onKeyDown = (event: KeyboardEvent): void => {
    settle();
    sent = [];
    record(event.keyCode === 229 ? "keydown(229)" : "keydown");
    disarm();
    if (event.keyCode === 229 && !composing) {
      // xterm.js の送信 (setTimeout) より後に切れる.
      processKey = setTimeout(disarm, SETTLE_MS);
    }
  };
  const onComposition = (event: Event): void => {
    const data = (event as CompositionEvent).data;
    record(`${event.type}(${JSON.stringify(data)})`);
    composing = event.type === "compositionstart";
    if (composing) {
      disarm();
      settle();
      sent = [];
    } else if (data !== "") {
      settle();
      pending = { committed: data, timer: setTimeout(settle, SETTLE_MS) };
      if ([...data].length >= 2) {
        recent.unshift(data);
        recent.splice(RECENT_SIZE);
      }
    }
  };
  const onInput = (event: Event): void => {
    const input = event as InputEvent;
    record(
      `input(${input.inputType},${JSON.stringify(input.data)},${input.isComposing})`,
    );
  };
  const listeners = [
    ["keydown", onKeyDown],
    ["compositionstart", onComposition],
    ["compositionend", onComposition],
    ["input", onInput],
  ] as const;
  for (const [type, listener] of listeners) {
    container.addEventListener(type, listener as EventListener, true);
  }

  return {
    sent: (data) => {
      checkResent(data);
      sent.push(data);
      // 確定を待っていないときの入力 (通常のキー) は, ためない.
      if (sent.length > HISTORY_SIZE) sent.shift();
    },
    dispose: () => {
      if (pending !== null) clearTimeout(pending.timer);
      pending = null;
      disarm();
      for (const [type, listener] of listeners) {
        container.removeEventListener(type, listener as EventListener, true);
      }
    },
  };
}
