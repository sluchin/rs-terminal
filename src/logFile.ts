/**
 * ログのファイルの, 既定の名前を作る.
 *
 * @param now - 名前に入れる時刻 (記録を始める時刻).
 * @returns `rsterminal-20261214-093000.log` の形の名前.
 */
export function defaultLogName(now: Date): string {
  const two = (n: number): string => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`;
  const time = `${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
  return `rsterminal-${date}-${time}.log`;
}
