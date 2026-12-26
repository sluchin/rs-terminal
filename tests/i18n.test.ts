import { describe, it, expect, afterEach, vi } from "vitest";
import {
  getLanguage,
  initLanguage,
  languageOf,
  setLanguage,
  t,
  translateError,
  translateMessage,
} from "@/i18n";
import { commands } from "@/bindings";

vi.mock("@/bindings", () => ({ commands: { uiLanguage: vi.fn() } }));

describe("i18n", () => {
  afterEach(() => setLanguage("ja"));

  it("ロケールから、言語を取り出すこと (無ければ英語)", () => {
    expect(languageOf("ja-JP")).toBe("ja");
    expect(languageOf("en_US")).toBe("en");
    expect(languageOf("FR")).toBe("fr");
    expect(languageOf(undefined)).toBe("en");
  });

  it("日本語なら翻訳し、{名前} に値を入れること", () => {
    expect(getLanguage()).toBe("ja");
    expect(t("New tab")).toBe("新しいタブ");
    expect(t("About {name}", { name: "rsterminal" })).toBe(
      "rsterminal について",
    );
  });

  it("翻訳が無い言語と、翻訳が無い文字列は、英語のまま出すこと", () => {
    setLanguage("en");
    expect(t("About {name}", { name: "rsterminal" })).toBe("About rsterminal");
    setLanguage("ja");
    expect(t("No such text")).toBe("No such text");
    expect(t("Hello {who}")).toBe("Hello {who}");
  });

  it("値を含むバックエンドの文を、型として照合して訳すこと", () => {
    expect(
      translateMessage("Could not read the config file (/a/b.json): denied"),
    ).toBe("設定ファイルを読めない (/a/b.json): denied");
    // 型の無い文は、表のキーとして引く
    expect(translateMessage("Close")).toBe("閉じる");
    // 合う型が無ければ、そのまま
    expect(translateMessage("Something else (x)")).toBe("Something else (x)");
    setLanguage("en");
    expect(translateMessage("Could not read the config file (/a): x")).toBe(
      "Could not read the config file (/a): x",
    );
  });

  it("疑似端末の失敗の文を訳すこと", () => {
    expect(
      translateMessage(
        "Could not start the program (/no/sh): No such file or directory (os error 2)",
      ),
    ).toBe(
      "プログラムを起動できない (/no/sh): ファイルかディレクトリがありません (os error 2)",
    );
    expect(translateMessage("The shell git-bash was not found")).toBe(
      "シェル git-bash が見つからない",
    );
    expect(
      translateMessage("The shell ucrt64 was not found (found: msys2)"),
    ).toBe("シェル ucrt64 が見つからない (見つかったもの: msys2)");
  });

  it("バックエンドの言語を使うこと (取れなければ、そのまま)", async () => {
    vi.mocked(commands.uiLanguage).mockResolvedValueOnce("en");
    await initLanguage();
    expect(getLanguage()).toBe("en");
    setLanguage("ja");
    vi.mocked(commands.uiLanguage).mockRejectedValueOnce(new Error("none"));
    await initLanguage();
    expect(getLanguage()).toBe("ja");
  });
  it("OS の失敗の理由を訳すこと (os error の番号は残す)", () => {
    expect(translateError("/a/b: File exists")).toBe("/a/b: すでにあります");
    expect(translateError("/a: b/c: Permission denied (os error 13)")).toBe(
      "/a: b/c: 権限がありません (os error 13)",
    );
    expect(translateError("/a: Something else")).toBe("/a: Something else");
    expect(translateError("No such file or directory (os error 2)")).toBe(
      "ファイルかディレクトリがありません (os error 2)",
    );
    // 値を含む文の中の理由も、訳す
    expect(
      translateMessage(
        "Could not open the log file (/a): Permission denied (os error 13)",
      ),
    ).toBe("ログのファイルを開けない (/a): 権限がありません (os error 13)");
    expect(translateMessage("/x: File exists")).toBe("/x: すでにあります");
    setLanguage("en");
    expect(translateError("/a: File exists")).toBe("/a: File exists");
  });
});
