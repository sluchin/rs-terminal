import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AboutDialog, { LICENSE, REPOSITORY } from "@/components/AboutDialog";

const info = { name: "rsterminal", version: "0.1.0" };

describe("AboutDialog", () => {
  it("名前、バージョン、ライセンス、リポジトリを出す", () => {
    render(<AboutDialog info={info} onClose={vi.fn()} />);
    expect(
      screen.getByRole("dialog", { name: "rsterminal について" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading")).toHaveTextContent("rsterminal");
    expect(screen.getByText("0.1.0")).toBeInTheDocument();
    expect(screen.getByText(LICENSE)).toBeInTheDocument();
    expect(screen.getByText(REPOSITORY)).toBeInTheDocument();
  });

  it("「閉じる」を押すと、閉じる", () => {
    const onClose = vi.fn();
    render(<AboutDialog info={info} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("Esc で閉じる。ほかのキーでは、閉じない", () => {
    const onClose = vi.fn();
    render(<AboutDialog info={info} onClose={onClose} />);
    fireEvent.keyDown(window, { key: "a" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("ダイアログの外を押すと閉じるが、中を押しても閉じない", () => {
    const onClose = vi.fn();
    const { container } = render(<AboutDialog info={info} onClose={onClose} />);
    fireEvent.mouseDown(screen.getByRole("dialog"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(container.querySelector(".about-backdrop") as Element);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("消えるときに、キーの受け取りをやめる", () => {
    const onClose = vi.fn();
    const { unmount } = render(<AboutDialog info={info} onClose={onClose} />);
    unmount();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });
});
