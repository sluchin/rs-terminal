/**
 * IME の確定で文字が 2 回送られる不具合を避ける, 一時的な対応.
 *
 * 入力ソースを切り替えた直後の確定は, WebKitGTK が `compositionstart` を出さないことがある.
 * このとき xterm.js は, 変換中のキー (keyCode 229) の分と `compositionend` の分で, 同じ文字列を 2 回送る.
 *
 * xterm.js を更新すると, `tests/imeUpstream.test.ts` が失敗する. `docs/setup.md` の手順で, 外せるかを確かめる.
 * 外すときは, このファイルと, その試験, 設定の `imeWorkaround` を消す (監視の `imeMonitor.ts` は残す).
 */

/**
 * 端末を載せた要素に, 対応を取り付けます.
 *
 * @param container - 端末 (xterm.js) を載せた要素. xterm.js の入力欄より先に, 捕捉の段階で受け取る.
 * @param enabled - 対応を使うかどうかを返す関数 (設定の `imeWorkaround`). イベントのたびに呼ぶ.
 * @returns 取り外す関数.
 */
export function installImeWorkaround(
  container: HTMLElement,
  enabled: () => boolean,
): () => void {
  let composing = false;
  let processKey = false;
  // xterm.js の送信 (先に登録した setTimeout) より後に空にする. 次の変換が始まっていれば, 残す.
  // 入力欄に文字が残ると, キーの分の差分がずれて, 残った文字まで送り直すため.
  const clearLater = (event: Event): void => {
    const textarea = event.target as HTMLTextAreaElement;
    setTimeout(() => {
      if (!composing) textarea.value = "";
    }, 0);
  };
  const onInput = (event: Event): void => {
    if (enabled() && !(event as InputEvent).isComposing) clearLater(event);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    processKey = event.keyCode === 229;
  };
  const onCompositionStart = (): void => {
    composing = true;
  };
  // 開始のない compositionend は, xterm.js より先に (祖先の捕捉の段階で) 止めて, キーの分だけを送らせる.
  const onCompositionEnd = (event: Event): void => {
    const started = composing;
    composing = false;
    if (!enabled()) return;
    // キーの分が無いとき (keyCode 229 が来ていない) は, 文字を失わないように, そのまま渡す.
    if (!started && processKey) event.stopPropagation();
    clearLater(event);
  };
  container.addEventListener("input", onInput, true);
  container.addEventListener("keydown", onKeyDown, true);
  container.addEventListener("compositionstart", onCompositionStart, true);
  container.addEventListener("compositionend", onCompositionEnd, true);
  return () => {
    container.removeEventListener("input", onInput, true);
    container.removeEventListener("keydown", onKeyDown, true);
    container.removeEventListener("compositionstart", onCompositionStart, true);
    container.removeEventListener("compositionend", onCompositionEnd, true);
  };
}
