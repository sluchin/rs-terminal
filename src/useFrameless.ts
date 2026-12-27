import { useEffect, useState } from "react";
import log from "loglevel";
import { isDecorated } from "@/services/tauriApi";

/**
 * OS がウィンドウの枠を描かないかを調べる.
 *
 * @returns 枠が無ければ `true`. 調べ終わるまでと, 調べられないときは `false`.
 */
export function useFrameless(): boolean {
  const [frameless, setFrameless] = useState(false);
  useEffect(() => {
    isDecorated()
      .then((decorated) => setFrameless(!decorated))
      .catch((e) => log.error("is_decorated failed", e));
  }, []);
  return frameless;
}
