import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PasteHistoryDialog from "@/components/PasteHistoryDialog";

const setup = (
  entries: string[] = ["one", "two\nlines"],
  defaults: string[] = [],
) => {
  const handlers = {
    onSelect: vi.fn(),
    onClear: vi.fn(),
    onRemove: vi.fn(),
    onClose: vi.fn(),
    onRecord: vi.fn(),
    onAdd: vi.fn(),
    readClipboard: vi.fn().mockResolvedValue("clip"),
    isPasteKey: vi.fn((event: { key: string }) => event.key === "F2"),
  };
  render(
    <PasteHistoryDialog
      entries={entries}
      defaults={defaults}
      recording
      {...handlers}
    />,
  );
  return handlers;
};

const item = (name: string) => screen.getByRole("button", { name });

describe("PasteHistoryDialog", () => {
  it("新しい順に出して、改行は記号にする。先頭にフォーカスする", () => {
    setup();
    expect(item("one")).toHaveFocus();
    expect(item("two↵lines")).toHaveAttribute("title", "two\nlines");
  });

  it("クリックした文字列を選ぶ", () => {
    const { onSelect, onClose } = setup();
    fireEvent.mouseDown(item("two↵lines"));
    fireEvent.click(item("two↵lines"));
    expect(onSelect).toHaveBeenCalledWith("two\nlines");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("矢印と Ctrl+N、Ctrl+P で移る。端より先へは行かない", () => {
    setup();
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(item("two↵lines")).toHaveFocus();
    fireEvent.keyDown(window, { key: "n", ctrlKey: true });
    expect(item("two↵lines")).toHaveFocus();
    fireEvent.keyDown(window, { key: "p", ctrlKey: true });
    expect(item("one")).toHaveFocus();
    fireEvent.keyDown(window, { key: "ArrowUp" });
    fireEvent.keyDown(window, { key: "a" });
    expect(item("one")).toHaveFocus();
  });

  it("Esc、閉じるボタン、外を押すと、閉じる", () => {
    const { onClose } = setup();
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(item("閉じる"));
    fireEvent.mouseDown(screen.getByRole("dialog").parentElement as Element);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("記録するかどうかを切り替える", () => {
    const { onRecord } = setup();
    fireEvent.click(
      screen.getByRole("checkbox", { name: "クリップボードを記録する" }),
    );
    expect(onRecord).toHaveBeenCalledWith(false);
  });

  it("全履歴を消去できる", () => {
    const { onClear } = setup();
    fireEvent.click(item("全履歴を消去"));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it("空なら、そのことを出して、消去は押せない", () => {
    setup([]);
    expect(screen.getByText("履歴はありません")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveFocus();
    expect(item("全履歴を消去")).toBeDisabled();
    fireEvent.keyDown(window, { key: "ArrowDown" });
  });

  const input = () => screen.getByLabelText("追加する文字列");

  it("定型文を、履歴の下に出して、選べる", () => {
    const { onSelect } = setup([], ["git status"]);
    expect(screen.getByText("定型文")).toBeInTheDocument();
    expect(item("git status")).toHaveFocus();
    fireEvent.click(item("git status"));
    expect(onSelect).toHaveBeenCalledWith("git status");
  });

  it("入力した文字列を、ボタンか Ctrl+Enter で追加する", () => {
    const { onAdd } = setup();
    expect(item("追加")).toBeDisabled();
    fireEvent.keyDown(input(), { key: "Enter", ctrlKey: true });
    fireEvent.change(input(), { target: { value: "a" } });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onAdd).not.toHaveBeenCalled();
    fireEvent.click(item("追加"));
    fireEvent.change(input(), { target: { value: "b" } });
    fireEvent.keyDown(input(), { key: "Enter", ctrlKey: true });
    expect(onAdd.mock.calls).toEqual([["a"], ["b"]]);
    expect(input()).toHaveValue("");
  });

  it("右クリックと貼り付けのキーで、クリップボードを貼る。読めなくても、例外にしない", async () => {
    const { readClipboard } = setup();
    fireEvent.contextMenu(input());
    await act(async () => {});
    fireEvent.keyDown(input(), { key: "F2" });
    await act(async () => {});
    expect(input()).toHaveValue("clipclip");
    readClipboard.mockRejectedValue(new Error("empty"));
    fireEvent.contextMenu(input());
    await act(async () => {});
    expect(input()).toHaveValue("clipclip");
  });

  it("入力欄の中の矢印は、項目を移らない", () => {
    setup();
    input().focus();
    fireEvent.keyDown(input(), { key: "ArrowDown" });
    expect(input()).toHaveFocus();
  });

  const box = (name: string) =>
    screen.getByRole("checkbox", { name: `${name} を選ぶ` });

  it("チェックを付けた項目だけを削除する。定型文には付けない", () => {
    const { onRemove, onSelect } = setup(["one", "two", "three"], ["fixed"]);
    // 項目の 3 つと、記録するかどうかの 1 つ
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
    expect(item("選択を削除")).toBeDisabled();
    fireEvent.click(box("one"));
    fireEvent.click(box("two"));
    fireEvent.click(box("three"));
    fireEvent.click(box("two"));
    fireEvent.click(item("選択を削除"));
    expect(onRemove).toHaveBeenCalledWith(["one", "three"]);
    fireEvent.keyDown(window, { key: "Delete" });
    expect(onRemove).toHaveBeenCalledTimes(2);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("チェックが無ければ、Delete はいまの項目を削除する", () => {
    const { onRemove } = setup(["one", "two"], ["fixed"]);
    box("two").focus();
    fireEvent.keyDown(window, { key: "Delete" });
    expect(onRemove).toHaveBeenLastCalledWith(["two"]);
    item("fixed").focus();
    fireEvent.keyDown(window, { key: "Delete" });
    input().focus();
    fireEvent.keyDown(input(), { key: "Delete" });
    item("閉じる").focus();
    fireEvent.keyDown(window, { key: "Delete" });
    expect(onRemove).toHaveBeenCalledOnce();
  });

  it("履歴が変わったら、先頭を選んでいれば新しい先頭に、ほかは同じ項目にする", () => {
    const props = {
      defaults: ["fixed"],
      recording: true,
      onSelect: vi.fn(),
      onClear: vi.fn(),
      onRemove: vi.fn(),
      onClose: vi.fn(),
      onRecord: vi.fn(),
      onAdd: vi.fn(),
      readClipboard: vi.fn().mockResolvedValue(""),
      isPasteKey: vi.fn(() => false),
    };
    const { rerender } = render(
      <PasteHistoryDialog entries={["one", "two"]} {...props} />,
    );
    const update = (...entries: string[]) =>
      rerender(<PasteHistoryDialog entries={entries} {...props} />);
    const box = (name: string) =>
      screen.getByRole("checkbox", { name: `${name} を選ぶ` });
    // 先頭を選んでいれば、新しい先頭にする
    update("new", "one", "two");
    expect(item("new")).toHaveFocus();
    // 2 番目からは、同じ項目を追う
    act(() => item("one").focus());
    update("newer", "new", "one", "two");
    expect(item("one")).toHaveFocus();
    // 消えたら、同じ位置にする
    update("newer", "new", "two");
    expect(item("two")).toHaveFocus();
    // 上が消えて先頭になったら、次からは新しい先頭にする
    update("two");
    update("three", "two");
    expect(item("three")).toHaveFocus();
    // チェックボックスは、そのまま
    act(() => box("three").focus());
    update("four", "three", "two");
    expect(box("three")).toHaveFocus();
    // 外れたら、同じ項目の同じ部品に戻す
    act(() => box("three").blur());
    update("three", "four", "two");
    expect(box("three")).toHaveFocus();
    // 定型文は、同じ定型文のままにする
    act(() => item("fixed").focus());
    update("five", "three");
    expect(item("fixed")).toHaveFocus();
    // チェックボックスのあった位置に定型文が来たら、そのボタンにする
    act(() => box("three").focus());
    update("five");
    expect(item("fixed")).toHaveFocus();
    // 入力中は、フォーカスを奪わない
    act(() => screen.getByLabelText("追加する文字列").focus());
    update("newest");
    expect(screen.getByLabelText("追加する文字列")).toHaveFocus();
  });
});

describe("PasteHistoryDialog の項目が無いとき", () => {
  it("ダイアログにフォーカスする", () => {
    render(
      <PasteHistoryDialog
        entries={[]}
        defaults={[]}
        recording
        onSelect={vi.fn()}
        onClear={vi.fn()}
        onRemove={vi.fn()}
        onClose={vi.fn()}
        onRecord={vi.fn()}
        onAdd={vi.fn()}
        readClipboard={vi.fn()}
        isPasteKey={() => false}
      />,
    );
    expect(screen.getByRole("dialog")).toHaveFocus();
  });
});
