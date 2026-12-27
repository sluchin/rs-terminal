import { createContext } from "react";

/** 画面 (端末) ごとに用意する, キー操作で呼ばれる処理. */
export interface PaneHandle {
  /** 検索の入力欄を開く. */
  find: () => void;
  /** 選んでいる文字列を, クリップボードへコピーする. */
  copy: () => Promise<void>;
  /** クリップボードの文字列を貼り付ける. */
  paste: () => Promise<void>;
  /** 文字を選んでいるかを返す. */
  hasSelection: () => boolean;
  /** 選択を解除する. */
  clearSelection: () => void;
  /** 画面の文字を残して, プログラムが変えた状態を元に戻す. */
  reset: () => void;
  /** 状態を元に戻して, 画面とスクロールバックを消す. */
  resetAndClear: () => void;
  /** スクロールバックを含む全ての文字を選ぶ. 選んだらコピーする設定なら, コピーする. */
  selectAll: () => void;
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
