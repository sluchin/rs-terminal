import { createContext } from "react";
import type { Config } from "@/services/tauriApi";

/**
 * 読み込んだ設定. 設定を読み込んだあとにだけ, 値を入れる (読み込み前は, 端末を表示しない).
 */
export const ConfigContext = createContext<Config | null>(null);
