import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/TerminalView", () => ({
  default: ({
    id,
    active,
    onExit,
  }: {
    id: number;
    active: boolean;
    onExit: () => void;
  }) => (
    <button data-testid={`term-${id}`} data-active={active} onClick={onExit} />
  ),
}));

import App from "@/App";

const terms = () => screen.getAllByTestId(/^term-/);
const ctrlShift = (code: string) =>
  fireEvent.keyDown(window, { code, ctrlKey: true, shiftKey: true });

describe("App", () => {
  it("最初は、タブが 1 つで、端末が 1 つ", () => {
    render(<App />);
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    expect(terms()).toHaveLength(1);
  });

  it("+ で、タブを足す。見えていないタブの端末も残す", () => {
    render(<App />);
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    expect(terms()).toHaveLength(2);
    expect(document.querySelectorAll(".tab-panel-active")).toHaveLength(1);
  });

  it("タブを選ぶと、そのタブが見える", () => {
    render(<App />);
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    fireEvent.click(screen.getByText("端末 1"));
    const panels = document.querySelectorAll(".tab-panel");
    expect(panels[0]).toHaveClass("tab-panel-active");
  });

  it("× で、タブを閉じる", () => {
    render(<App />);
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    fireEvent.click(screen.getByLabelText("端末 1 を閉じる"));
    expect(screen.getAllByRole("tab")).toHaveLength(1);
  });

  it("端末が終了したら、その画面を閉じる", () => {
    render(<App />);
    ctrlShift("KeyE");
    expect(terms()).toHaveLength(2);
    fireEvent.click(terms()[1]);
    expect(terms()).toHaveLength(1);
  });

  it("画面を押すと、その画面を選ぶ", () => {
    render(<App />);
    ctrlShift("KeyE");
    const before = terms();
    expect(before[1]).toHaveAttribute("data-active", "true");
    fireEvent.mouseDown(before[0].parentElement as HTMLElement);
    expect(terms()[0]).toHaveAttribute("data-active", "true");
  });

  it("キーで、タブと分割を操作する", () => {
    render(<App />);
    ctrlShift("KeyT");
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    ctrlShift("KeyO");
    expect(document.querySelector(".split-column")).not.toBeNull();
    ctrlShift("KeyW");
    expect(document.querySelector(".split-column")).toBeNull();
    fireEvent.keyDown(window, { code: "PageUp", ctrlKey: true });
    expect(document.querySelectorAll(".tab-panel")[0]).toHaveClass(
      "tab-panel-active",
    );
  });

  it("割り当てたキーは、端末へ渡さない", () => {
    render(<App />);
    const event = new KeyboardEvent("keydown", {
      code: "KeyT",
      ctrlKey: true,
      shiftKey: true,
      cancelable: true,
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("割り当てていないキーは、何もしない", () => {
    render(<App />);
    const event = new KeyboardEvent("keydown", {
      code: "KeyA",
      cancelable: true,
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(screen.getAllByRole("tab")).toHaveLength(1);
  });
});
