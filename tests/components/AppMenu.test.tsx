import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AppMenu from "@/components/AppMenu";

const setup = () => {
  const handlers = {
    onNewTab: vi.fn(),
    onNewWindow: vi.fn(),
    onAbout: vi.fn(),
  };
  render(<AppMenu {...handlers} />);
  return handlers;
};

describe("AppMenu", () => {
  it("「≡」を押すと、新しいタブ、新しいウィンドウ、「〜について」のメニューを出す", () => {
    setup();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "メニュー" }));
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["新しいタブ", "新しいウィンドウ", "rsterminal について"]);
    expect(screen.getByRole("button", { name: "メニュー" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("項目を選ぶと、その処理を呼んで、メニューを閉じる", () => {
    const { onNewTab, onNewWindow, onAbout } = setup();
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
      screen.getByRole("menuitem", { name: "rsterminal について" }),
    );
    expect(onAbout).toHaveBeenCalledOnce();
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
