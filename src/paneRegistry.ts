import { createContext } from "react";

/** 画面 (端末) ごとに用意する, キー操作で呼ばれる処理. */
export interface PaneHandle {
  /** 検索の入力欄を開く. */
  find: () => void;
  /** 選んでいる文字列を, クリップボードへコピーする. */
  copy: () => Promise<void>;
  /** クリップボードの文字列を貼り付ける. */
  paste: () => Promise<void>;
  /** 渡した文字列を貼り付けて, 端末にフォーカスを移す. */
  pasteText: (text: string) => void;
  /** 端末にフォーカスを移す. */
  focus: () => void;
}

/**
 * 画面の ID ごとの {@link PaneHandle}. 端末が, 表示するあいだ登録する.
 * App が, キー操作を, 選んでいる画面へ届けるために使う.
 */
export type PaneRegistry = Map<number, PaneHandle>;

/** {@link PaneRegistry} を, 端末へ渡す. */
export const PaneRegistryContext = createContext<PaneRegistry | null>(null);
