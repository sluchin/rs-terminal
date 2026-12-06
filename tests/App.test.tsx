import { act, fireEvent, render, screen } from "@testing-library/react";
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

vi.mock("@/services/tauriApi", () => ({ loadConfig: vi.fn() }));

import App from "@/App";
import { loadConfig, type Config, type Keybindings } from "@/services/tauriApi";

const DEFAULT_KEYBINDINGS: Keybindings = {
  newTab: "Mod+Shift+T",
  closePane: "Mod+Shift+W",
  splitRow: "Mod+Shift+E",
  splitColumn: "Mod+Shift+O",
  nextTab: "Mod+PageDown",
  prevTab: "Mod+PageUp",
  moveTabNext: "Mod+Shift+PageDown",
  moveTabPrev: "Mod+Shift+PageUp",
};

const config: Config = {
  fontFamily: "monospace",
  fontSize: 14,
  background: "#181a20",
  foreground: "#e6e6e6",
  shell: null,
  shellArgs: [],
  cwd: null,
  keybindings: DEFAULT_KEYBINDINGS,
};

/** 設定を読み込ませて、画面を表示する. */
async function renderApp(
  error: string | null = null,
  keybindings: Partial<Keybindings> = {},
): Promise<void> {
  vi.mocked(loadConfig).mockResolvedValue({
    config: {
      ...config,
      keybindings: { ...DEFAULT_KEYBINDINGS, ...keybindings },
    },
    error,
  });
  render(<App />);
  await act(async () => {});
}

const terms = () => screen.getAllByTestId(/^term-/);
const ctrlShift = (code: string) =>
  fireEvent.keyDown(window, { code, ctrlKey: true, shiftKey: true });

describe("App", () => {
  it("設定を読み込むまでは、何も表示しない", () => {
    vi.mocked(loadConfig).mockReturnValue(new Promise(() => {}));
    const { container } = render(<App />);
    expect(container).toBeEmptyDOMElement();
  });

  it("読み込んだ背景の色を、画面に使う", async () => {
    await renderApp();
    expect(document.querySelector(".app")).toHaveStyle({
      background: "#181a20",
    });
  });

  it("設定を読めなかった理由を表示して、閉じられる", async () => {
    await renderApp("設定ファイルの書式が正しくない");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "設定ファイルの書式が正しくない",
    );
    fireEvent.click(screen.getByText("閉じる"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("読めたら、理由は表示しない", async () => {
    await renderApp();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("設定したキーの割り当てで、操作する", async () => {
    await renderApp(null, { newTab: "Alt+N" });
    fireEvent.keyDown(window, { code: "KeyN", altKey: true });
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    // 置き換えた古い割り当ては、効かない
    ctrlShift("KeyT");
    expect(screen.getAllByRole("tab")).toHaveLength(2);
  });

  it("解釈できないキーの割り当ては、理由を表示する", async () => {
    await renderApp(null, { newTab: "Mod+Foo" });
    expect(screen.getByRole("alert")).toHaveTextContent("newTab");
    expect(screen.getByRole("alert")).toHaveTextContent("Foo");
  });

  it("設定の読み込みの理由と、キーの割り当ての理由を、まとめて表示する", async () => {
    await renderApp("設定ファイルの書式が正しくない", { newTab: "Mod+Foo" });
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("設定ファイルの書式が正しくない");
    expect(alert).toHaveTextContent("newTab");
  });

  it("設定の読み込みが失敗したら、その旨を表示する", async () => {
    vi.mocked(loadConfig).mockRejectedValue("boom");
    render(<App />);
    await act(async () => {});
    expect(screen.getByRole("alert")).toHaveTextContent("boom");
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("最初は、タブが 1 つで、端末が 1 つ", async () => {
    await renderApp();
    expect(screen.getAllByRole("tab")).toHaveLength(1);
    expect(terms()).toHaveLength(1);
  });

  it("+ で、タブを足す。見えていないタブの端末も残す", async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    expect(terms()).toHaveLength(2);
    expect(document.querySelectorAll(".tab-panel-active")).toHaveLength(1);
  });

  it("タブを選ぶと、そのタブが見える", async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    fireEvent.click(screen.getByText("端末 1"));
    const panels = document.querySelectorAll(".tab-panel");
    expect(panels[0]).toHaveClass("tab-panel-active");
  });

  it("× で、タブを閉じる", async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    fireEvent.click(screen.getByLabelText("端末 1 を閉じる"));
    expect(screen.getAllByRole("tab")).toHaveLength(1);
  });

  it("端末が終了したら、その画面を閉じる", async () => {
    await renderApp();
    ctrlShift("KeyE");
    expect(terms()).toHaveLength(2);
    fireEvent.click(terms()[1]);
    expect(terms()).toHaveLength(1);
  });

  it("画面を押すと、その画面を選ぶ", async () => {
    await renderApp();
    ctrlShift("KeyE");
    const before = terms();
    expect(before[1]).toHaveAttribute("data-active", "true");
    fireEvent.mouseDown(before[0].parentElement as HTMLElement);
    expect(terms()[0]).toHaveAttribute("data-active", "true");
  });

  it("キーで、タブと分割を操作する", async () => {
    await renderApp();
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

  it("割り当てたキーは、端末へ渡さない", async () => {
    await renderApp();
    const event = new KeyboardEvent("keydown", {
      code: "KeyT",
      ctrlKey: true,
      shiftKey: true,
      cancelable: true,
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("割り当てていないキーは、何もしない", async () => {
    await renderApp();
    const event = new KeyboardEvent("keydown", {
      code: "KeyA",
      cancelable: true,
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(screen.getAllByRole("tab")).toHaveLength(1);
  });

  it("境界をドラッグすると、割合が変わる", async () => {
    await renderApp();
    ctrlShift("KeyE");
    const split = document.querySelector(".split") as HTMLElement;
    vi.spyOn(split, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 500,
    } as DOMRect);
    fireEvent.mouseDown(screen.getByRole("separator"));
    fireEvent.mouseMove(window, { clientX: 300, clientY: 0 });
    fireEvent.mouseUp(window);
    const [first] = document.querySelectorAll(".split-child");
    expect(first).toHaveStyle({ flex: "0.3 1 0" });
  });

  it("タブをドラッグして並べ替える", async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText("新しいタブ"));
    const [first, second] = screen
      .getAllByRole("tab")
      .map((tab) => tab.parentElement as HTMLElement);
    fireEvent.dragStart(second);
    fireEvent.drop(first);
    // 動かしたタブ (選んでいる方) が先頭になる
    expect(screen.getAllByRole("tab")[0]).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("キーで、タブを動かす", async () => {
    await renderApp();
    ctrlShift("KeyT");
    ctrlShift("PageUp");
    expect(screen.getAllByRole("tab")[0]).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});
