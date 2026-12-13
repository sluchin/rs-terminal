import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ContextMenu from "@/components/ContextMenu";

describe("ContextMenu", () => {
  const setup = () => {
    const onClose = vi.fn();
    const onCopy = vi.fn();
    const onPaste = vi.fn();
    const view = render(
      <div>
        <button>outside</button>
        <ContextMenu
          x={30}
          y={40}
          onClose={onClose}
          items={[
            { label: "コピー", disabled: true, onSelect: onCopy },
            { label: "貼り付け", onSelect: onPaste },
          ]}
        />
      </div>,
    );
    return { onClose, onCopy, onPaste, ...view };
  };

  it("指定した位置に、項目を表示する", () => {
    setup();
    const menu = screen.getByRole("menu");
    expect(menu.style.left).toBe("30px");
    expect(menu.style.top).toBe("40px");
    expect(screen.getAllByRole("menuitem")).toHaveLength(2);
  });

  it("align が right なら、x をメニューの右端にそろえる", () => {
    render(
      <ContextMenu
        x={window.innerWidth - 10}
        y={20}
        align="right"
        onClose={vi.fn()}
        items={[{ label: "項目", onSelect: vi.fn() }]}
      />,
    );
    const menu = screen.getByRole("menu");
    expect(menu.style.right).toBe("10px");
    expect(menu.style.left).toBe("");
    expect(menu.style.top).toBe("20px");
  });

  it("ignoreRef の中を押しても、閉じない。そのほかの外を押すと、閉じる", () => {
    const onClose = vi.fn();
    const ref = { current: null as HTMLElement | null };
    render(
      <div>
        <button ref={(el) => void (ref.current = el)}>opener</button>
        <button>outside</button>
        <ContextMenu
          x={0}
          y={0}
          ignoreRef={ref}
          onClose={onClose}
          items={[{ label: "項目", onSelect: vi.fn() }]}
        />
      </div>,
    );
    fireEvent.pointerDown(screen.getByText("opener"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByText("outside"));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("項目を選ぶと、閉じて、処理を呼ぶ", () => {
    const { onClose, onPaste } = setup();
    fireEvent.click(screen.getByRole("menuitem", { name: "貼り付け" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onPaste).toHaveBeenCalledTimes(1);
  });

  it("選べない項目は、何も呼ばない", () => {
    const { onClose, onCopy } = setup();
    fireEvent.click(screen.getByRole("menuitem", { name: "コピー" }));
    expect(onCopy).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("メニューの外を押すと、閉じる。中を押しても、閉じない", () => {
    const { onClose } = setup();
    fireEvent.pointerDown(screen.getByRole("menu"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByText("outside"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Esc を押すと閉じる。ほかのキーでは閉じない", () => {
    const { onClose } = setup();
    fireEvent.keyDown(window, { key: "a" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ウィンドウがフォーカスを失うと閉じる", () => {
    const { onClose } = setup();
    fireEvent.blur(window);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("消えたあとは、イベントを聞かない", () => {
    const { onClose, unmount } = setup();
    unmount();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });
});
