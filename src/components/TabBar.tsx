import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
} from "react";
import ContextMenu from "@/components/ContextMenu";
import type { ShellChoice } from "@/services/tauriApi";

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
  /** 新しいタブを作るときに呼ぶ. */
  onNew: () => void;
  /** 右クリックのメニューで, シェルを選んで新しいタブを作るときに, 選んだシェルの値で呼ぶ. */
  onNewWithShell: (shell: string) => void;
  /** 右クリックのメニューに出すシェル. 空なら, メニューを出さない. */
  shells: ShellChoice[];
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
  onNew,
  onNewWithShell,
  shells,
  onMove,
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
  // 右クリックのメニューを出す位置.
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  /** 右クリックで, シェルを選ぶメニューを出す. 選べるシェルが無ければ, OS 標準のメニューのままにする. */
  const openMenu = (event: ReactMouseEvent): void => {
    if (shells.length === 0) return;
    event.preventDefault();
    setMenu({ x: event.clientX, y: event.clientY });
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
      {items.map(({ id, serial }, index) => (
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
          onContextMenu={openMenu}
          onMouseDown={(event) => {
            // 左ボタンで, 閉じるボタン以外から始めたときだけ, ドラッグの候補にする.
            if (
              event.button !== 0 ||
              (event.target as Element).closest(".tab-close")
            ) {
              return;
            }
            update({ id, startX: event.clientX, active: false, over: index });
          }}
        >
          <button
            role="tab"
            aria-selected={id === activeId}
            className="tab-title"
            onClick={() => onSelect(id)}
          >
            {`端末 ${serial}`}
          </button>
          <button
            aria-label={`端末 ${serial} を閉じる`}
            className="tab-close"
            onClick={() => onClose(id)}
          >
            ×
          </button>
        </div>
      ))}
      <button
        aria-label="新しいタブ"
        className="tab-new"
        onClick={onNew}
        onContextMenu={openMenu}
      >
        +
      </button>
      {menu !== null && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={shells.map((shell) => ({
            label: `${shell.label} で新しいタブ`,
            onSelect: () => onNewWithShell(shell.value),
          }))}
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
