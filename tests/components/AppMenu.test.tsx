import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AppMenu from "@/components/AppMenu";

const setup = () => {
  const handlers = {
    onNewTab: vi.fn(),
    onHistory: vi.fn(),
    onNewWindow: vi.fn(),
    onToggleLog: vi.fn(),
    onOpen: vi.fn(),
    onCheckForUpdates: vi.fn(),
    onAbout: vi.fn(),
  };
  const view = render(<AppMenu {...handlers} logging={false} />);
  return { ...handlers, rerender: view.rerender };
};

describe("AppMenu", () => {
  it("「≡」を押すと、新しいタブ、新しいウィンドウ、「〜について」のメニューを出す", () => {
    setup();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual([
      "新しいタブ",
      "新しいウィンドウ",
      "クリップボードの履歴",
      "ログを開始",
      "更新を確認",
      "rsterminal について",
    ]);
    expect(screen.getByRole("button", { name: "メニュー" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("項目を選ぶと、その処理を呼んで、メニューを閉じる", () => {
    const { onNewTab, onNewWindow, onHistory, onCheckForUpdates, onAbout } =
      setup();
    const button = screen.getByRole("button", { name: "メニュー" });
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("menuitem", { name: "新しいタブ" }));
    expect(onNewTab).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    fireEvent.click(button);
    fireEvent.click(screen.getByRole("menuitem", { name: "新しいウィンドウ" }));
    expect(onNewWindow).toHaveBeenCalledOnce();

    fireEvent.click(button);
    fireEvent.click(
      screen.getByRole("menuitem", { name: "クリップボードの履歴" }),
    );
    expect(onHistory).toHaveBeenCalledOnce();

    fireEvent.click(button);
    fireEvent.click(screen.getByRole("menuitem", { name: "更新を確認" }));
    expect(onCheckForUpdates).toHaveBeenCalledOnce();

    fireEvent.click(button);
    fireEvent.click(
      screen.getByRole("menuitem", { name: "rsterminal について" }),
    );
    expect(onAbout).toHaveBeenCalledOnce();
  });

  it("開くときに onOpen を呼び、記録中なら「ログを停止」を出す。選ぶと onToggleLog を呼ぶ", () => {
    const {
      onOpen,
      onToggleLog,
      onNewTab,
      onNewWindow,
      onHistory,
      onCheckForUpdates,
      onAbout,
      rerender,
    } = setup();
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    expect(onOpen).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("menuitem", { name: "ログを開始" }));
    expect(onToggleLog).toHaveBeenCalledOnce();
    rerender(
      <AppMenu
        onNewTab={onNewTab}
        onHistory={onHistory}
        onNewWindow={onNewWindow}
        onToggleLog={onToggleLog}
        onOpen={onOpen}
        onCheckForUpdates={onCheckForUpdates}
        onAbout={onAbout}
        logging
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    expect(
      screen.getByRole("menuitem", { name: "ログを停止" }),
    ).toBeInTheDocument();
  });

  it("開いているときに「≡」をもう一度押すと、閉じる (開き直さない)", () => {
    setup();
    const button = screen.getByRole("button", { name: "メニュー" });
    fireEvent.click(button);
    fireEvent.pointerDown(button);
    fireEvent.click(button);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("メニューの外を押すと、閉じる", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
