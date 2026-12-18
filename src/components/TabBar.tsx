import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import ContextMenu, { type ContextMenuItem } from "@/components/ContextMenu";
import type { ShellChoice } from "@/services/tauriApi";
import { t } from "@/i18n";

/** ドラッグを始めたとみなす, マウスの動き (px). これより小さい動きは, クリックとして扱う. */
const DRAG_THRESHOLD_PX = 5;

/** タブの横の範囲. */
export interface TabRect {
  /** 左端. */
  left: number;
  /** 右端. */
  right: number;
}

/**
 * 横の位置に当たるタブの番号を返す.
 *
 * タブの間と, 両端の外は, いちばん近いタブにする (右へ動かすときは, 右端のタブを越えても, 最後に入れる).
 *
 * @param x - 横の位置.
 * @param rects - タブの横の範囲 (並べた順).
 * @returns タブの番号. タブが無ければ 0.
 */
export function indexAt(x: number, rects: TabRect[]): number {
  const index = rects.findIndex((rect) => x <= rect.right);
  return index < 0 ? Math.max(rects.length - 1, 0) : index;
}

/** ドラッグの状態. */
interface Drag {
  /** ドラッグしているタブの ID. */
  id: number;
  /** ドラッグを始めたときの, マウスの横の位置. */
  startX: number;
  /** しきい値を越えて, ドラッグになったか (越えるまでは, クリック). */
  active: boolean;
  /** いま, マウスが当たっているタブの番号 (落とす先). */
  over: number;
}

/** 表示するタブ. */
export interface TabItem {
  /** タブの ID. */
  id: number;
  /** 名前の番号 (「端末 1」の 1). 動かしても変わらない. */
  serial: number;
  /** 手で付けた名前. あれば, いちばん先に使う. */
  name?: string;
  /** 端末のタイトル (シェルが送ったもの). 手で付けた名前が無いときに使う. 空なら, 「端末 N」. */
  title?: string;
}

/**
 * タブに出す名前を決める. 手で付けた名前, 端末のタイトル, 「端末 N」の順に使う.
 *
 * @param item - タブ.
 * @returns 名前.
 */
export function tabLabel(item: TabItem): string {
  const title = item.title?.trim() ?? "";
  return (
    item.name ??
    (title === "" ? t("Terminal {n}", { n: String(item.serial) }) : title)
  );
}

/** {@link TabBar} の引数. */
export interface TabBarProps {
  /** タブを, 並べた順に. */
  tabs: TabItem[];
  /** 選んでいるタブの ID. */
  activeId: number;
  /** タブを選んだときに呼ぶ. */
  onSelect: (id: number) => void;
  /** タブを閉じるときに呼ぶ. */
  onClose: (id: number) => void;
  /** 右クリックのメニューで, タブの名前を変えたときに, タブの ID と新しい名前で呼ぶ. 空なら, 手で付けた名前を外す. */
  onRename: (id: number, name: string) => void;
  /** 右クリックのメニューで, このタブより右のタブを全て閉じるときに, このタブの ID で呼ぶ. */
  onCloseRight: (id: number) => void;
  /** 右クリックのメニューで, このタブ以外のタブを全て閉じるときに, このタブの ID で呼ぶ. */
  onCloseOthers: (id: number) => void;
  /** 新しいタブを作るときに呼ぶ. */
  onNew: () => void;
  /** 右クリックのメニューで, シェルを選んで新しいタブを作るときに, 選んだシェルの値で呼ぶ. */
  onNewWithShell: (shell: string) => void;
  /** 右クリックのメニューに出すシェル. 空なら, メニューを出さない. */
  shells: ShellChoice[];
  /** タブ列の右端に置くもの (アプリのメニューのボタン). */
  trailing?: ReactNode;
  /** タブをドラッグして, 別のタブの位置で放したときに, 動かすタブの ID と動かした先の位置で呼ぶ. */
  onMove: (id: number, toIndex: number) => void;
}

/**
 * タブの一覧と, 新しいタブを作るボタンを表示する.
 *
 * タブは, マウスでドラッグして並べ替えられる. HTML5 のドラッグ&ドロップは, WebView によって動かないことがあるので,
 * マウスのイベント (押す, 動かす, 放す) で実装している.
 *
 * @param props - {@link TabBarProps}.
 * @returns タブの列を表す要素.
 */
export default function TabBar({
  tabs: items,
  activeId,
  onSelect,
  onClose,
  onRename,
  onCloseRight,
  onCloseOthers,
  onNew,
  onNewWithShell,
  shells,
  onMove,
  trailing,
}: TabBarProps): ReactElement {
  const tabs = useRef<(HTMLDivElement | null)[]>([]);
  const tabIds = items.map((item) => item.id);
  // ドラッグの状態. イベントの関数から最新の値を読むために ref にも持ち, 見た目のために state にも持つ.
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const onMoveRef = useRef(onMove);
  useEffect(() => {
    onMoveRef.current = onMove;
  }, [onMove]);
  const dragging = drag !== null;
  // 右クリックのメニューを出す位置と, 右クリックしたタブの ID (「+」ボタンなら null).
  // 名前を変えている途中のタブの ID と, 入力欄の文字列.
  const [renaming, setRenaming] = useState<{
    id: number;
    value: string;
  } | null>(null);
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    tabId: number | null;
  } | null>(null);

  /**
   * 右クリックで, メニューを出す.
   *
   * タブでは,「タブを閉じる」「右のタブを閉じる」「他のタブを閉じる」と, シェルを選ぶ項目を出す.「+」ボタンでは, シェルを選ぶ項目だけを出す
   * (選べるシェルが無ければ, OS 標準のメニューのままにする).
   *
   * @param event - 右クリックのイベント.
   * @param tabId - 右クリックしたタブの ID. 「+」ボタンなら null.
   */
  const openMenu = (event: ReactMouseEvent, tabId: number | null): void => {
    if (tabId === null && shells.length === 0) return;
    event.preventDefault();
    setMenu({ x: event.clientX, y: event.clientY, tabId });
  };

  /**
   * タブのメニューに出す, タブを閉じる項目を作る. 閉じるタブが無い項目は, 選べなくする.
   *
   * @param tabId - 右クリックしたタブの ID. 「+」ボタンなら null.
   * @returns 項目. 「+」ボタンなら, 空.
   */
  const closeItems = (tabId: number | null): ContextMenuItem[] => {
    if (tabId === null) return [];
    const index = tabIds.indexOf(tabId);
    return [
      {
        label: t("Rename tab..."),
        onSelect: () =>
          setRenaming({
            id: tabId,
            value: tabLabel(items[index]),
          }),
      },
      { label: t("Close tab"), onSelect: () => onClose(tabId) },
      {
        label: t("Close tabs to the right"),
        disabled: index === tabIds.length - 1,
        onSelect: () => onCloseRight(tabId),
      },
      {
        label: t("Close other tabs"),
        disabled: tabIds.length === 1,
        onSelect: () => onCloseOthers(tabId),
      },
    ];
  };

  const update = (next: Drag | null): void => {
    dragRef.current = next;
    setDrag(next);
  };

  useEffect(() => {
    if (!dragging) return;
    const move = (event: MouseEvent): void => {
      // 受け付けるのは, ドラッグの候補があるとき (dragging が真) だけなので, 空ではない.
      const current = dragRef.current as Drag;
      if (
        !current.active &&
        Math.abs(event.clientX - current.startX) < DRAG_THRESHOLD_PX
      ) {
        return;
      }
      const rects = tabIds.map((_, index) =>
        (tabs.current[index] as HTMLDivElement).getBoundingClientRect(),
      );
      update({ ...current, active: true, over: indexAt(event.clientX, rects) });
    };
    const up = (): void => {
      const current = dragRef.current;
      if (current?.active) onMoveRef.current(current.id, current.over);
      update(null);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, [dragging, tabIds]);

  return (
    <div className="tab-bar" role="tablist">
      {items.map((item, index) => {
        const { id } = item;
        const label = tabLabel(item);
        return (
          <div
            key={id}
            ref={(element) => {
              tabs.current[index] = element;
            }}
            className={tabClass(
              id === activeId,
              drag?.active === true && drag.id === id,
              drag?.active === true && drag.id !== id && drag.over === index,
            )}
            onContextMenu={(event) => openMenu(event, id)}
            onMouseDown={(event) => {
              // 左ボタンで, 閉じるボタン以外から始めたときだけ, ドラッグの候補にする.
              if (
                event.button !== 0 ||
                (event.target as Element).closest(".tab-close, .tab-rename")
              ) {
                return;
              }
              update({ id, startX: event.clientX, active: false, over: index });
            }}
          >
            {renaming?.id === id ? (
              <input
                className="tab-rename"
                aria-label={t("Tab name")}
                autoFocus
                onFocus={(event) => event.target.select()}
                value={renaming.value}
                onChange={(event) =>
                  setRenaming({ id, value: event.target.value })
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    onRename(id, renaming.value);
                    setRenaming(null);
                  } else if (event.key === "Escape") {
                    setRenaming(null);
                  }
                }}
                onBlur={() => {
                  onRename(id, renaming.value);
                  setRenaming(null);
                }}
              />
            ) : (
              <button
                role="tab"
                aria-selected={id === activeId}
                className="tab-title"
                title={label}
                onClick={() => onSelect(id)}
              >
                {label}
              </button>
            )}
            <button
              aria-label={t("Close {name}", { name: label })}
              className="tab-close"
              onClick={() => onClose(id)}
            >
              ×
            </button>
          </div>
        );
      })}
      <button
        aria-label={t("New tab")}
        className="tab-new"
        onClick={onNew}
        onContextMenu={(event) => openMenu(event, null)}
      >
        +
      </button>
      {trailing !== undefined && <div className="tab-trailing">{trailing}</div>}
      {menu !== null && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={[
            ...closeItems(menu.tabId),
            ...shells.map((shell) => ({
              label: t("New tab with {shell}", { shell: shell.label }),
              onSelect: () => onNewWithShell(shell.value),
            })),
          ]}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}

/**
 * タブの class を決める.
 *
 * @param active - 選んでいるタブか.
 * @param dragging - ドラッグしているタブか.
 * @param over - ドラッグ中に, 上にあるタブ (落とす先) か.
 * @returns class の文字列.
 */
function tabClass(active: boolean, dragging: boolean, over: boolean): string {
  return [
    "tab",
    active ? "tab-active" : "",
    dragging ? "tab-dragging" : "",
    over ? "tab-drop-target" : "",
  ]
    .filter(Boolean)
    .join(" ");
}
