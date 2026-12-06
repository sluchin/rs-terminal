import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TabBar from "@/components/TabBar";

describe("TabBar", () => {
  const setup = () => {
    const handlers = {
      onSelect: vi.fn(),
      onClose: vi.fn(),
      onNew: vi.fn(),
      onMove: vi.fn(),
    };
    render(<TabBar tabIds={[1, 3]} activeId={3} {...handlers} />);
    return handlers;
  };

  it("タブを並べて、選んでいるタブを示す", () => {
    setup();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["端末 1", "端末 2"]);
    expect(tabs[0]).toHaveAttribute("aria-selected", "false");
    expect(tabs[1]).toHaveAttribute("aria-selected", "true");
  });

  it("タブを押すと、選ぶ", () => {
    const { onSelect } = setup();
    fireEvent.click(screen.getByText("端末 1"));
    expect(onSelect).toHaveBeenCalledWith(1);
  });

  it("× を押すと、閉じる", () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByLabelText("端末 2 を閉じる"));
    expect(onClose).toHaveBeenCalledWith(3);
  });

  it("+ を押すと、新しいタブを作る", () => {
    const { onNew } = setup();
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    expect(onNew).toHaveBeenCalledOnce();
  });

  it("タブをドラッグして別のタブへ落とすと、その位置へ動かす", () => {
    const { onMove } = setup();
    const [first, second] = screen
      .getAllByRole("tab")
      .map((tab) => tab.parentElement as HTMLElement);
    fireEvent.dragStart(second);
    fireEvent.dragOver(first);
    fireEvent.drop(first);
    expect(onMove).toHaveBeenCalledWith(3, 0);
  });

  it("ドラッグしていなければ、落としても動かさない", () => {
    const { onMove } = setup();
    const [first] = screen
      .getAllByRole("tab")
      .map((tab) => tab.parentElement as HTMLElement);
    fireEvent.drop(first);
    expect(onMove).not.toHaveBeenCalled();
  });

  it("落としたあとは、続けて落としても動かさない", () => {
    const { onMove } = setup();
    const [first, second] = screen
      .getAllByRole("tab")
      .map((tab) => tab.parentElement as HTMLElement);
    fireEvent.dragStart(second);
    fireEvent.drop(first);
    fireEvent.drop(first);
    expect(onMove).toHaveBeenCalledOnce();
  });
});
