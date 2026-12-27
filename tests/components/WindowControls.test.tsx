import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/services/tauriApi", () => ({
  minimizeWindow: vi.fn(),
  quitApp: vi.fn(),
  toggleMaximizeWindow: vi.fn(),
}));

import WindowControls from "@/components/WindowControls";
import {
  minimizeWindow,
  quitApp,
  toggleMaximizeWindow,
} from "@/services/tauriApi";

describe("WindowControls", () => {
  it("最小化、最大化、閉じるを呼ぶ。失敗しても、例外にしない", async () => {
    vi.mocked(minimizeWindow).mockResolvedValue(undefined);
    vi.mocked(toggleMaximizeWindow).mockResolvedValue(undefined);
    vi.mocked(quitApp).mockRejectedValue(new Error("no"));
    render(<WindowControls />);
    for (const name of ["最小化", "最大化", "ウィンドウを閉じる"]) {
      fireEvent.click(screen.getByRole("button", { name }));
    }
    await act(async () => {});
    expect(minimizeWindow).toHaveBeenCalled();
    expect(toggleMaximizeWindow).toHaveBeenCalled();
    expect(quitApp).toHaveBeenCalled();
  });
});
