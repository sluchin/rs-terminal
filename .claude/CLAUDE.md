# プロジェクト設定

rsterminal は、Tauri v2 (バックエンド: Rust、フロントエンド: React 19 / TypeScript / Vite) で作るターミナル。疑似端末は共通の crate `rs-pty`、画面の表示は xterm.js。

## コマンド

すべてリポジトリのルートで実行する (`package.json` の scripts)。詳しくは `docs/setup.md`。

- 開発サーバー: `npm run tauri:dev`
- テスト: `npm run test` (Vitest) と `npm run test:rust` (`cargo test`)。`cargo` を使うコマンドは、先に `npm run build` で `dist/` を作る。
- 整形と静的解析とテスト (CI と同じ): `npm run check`
- カバレッジ (フロントエンドもバックエンドも 100%): `npm run coverage`

## プロジェクト構成

- `src/`: フロントエンド。`configContext.ts` は読み込んだ設定を端末へ渡す (読み込み前は、端末を表示しない。ウィンドウのフォーカスで読み直し、端末は作り直さず、見た目と大きさだけ反映する)。`paneRegistry.ts` は、検索、コピー、貼り付けの処理を、画面 (端末) の ID ごとに登録する (App が、選んでいる画面へキー操作を届ける。クリップボードは Tauri のプラグイン)。`keymap.ts` は設定の `keybindings` (文字列) の解釈とキー入力の照合 (バックエンドの `Keybindings` は文字列のまま持つ)。`layout.ts` はタブと分割の状態 (reducer。分割の割合とタブの並べ替えを含む) で、画面の表示から切り離してある。`components/` の `TerminalView.tsx` が xterm.js を表示して疑似端末とつなぎ、`PaneTree.tsx` が分割した画面、`TabBar.tsx` がタブを表示する。見えていないタブの端末も、消さずに残す。タブの並べ替えは、マウスのイベント (押す, 動かす, 放す) で実装する (HTML5 のドラッグ&ドロップは、Windows の WebView2 などで動かなかったため使わない。ドラッグ中のタブと落とす先は、class で目立たせる)。`tauri.conf.json` の `dragDropEnabled` は `false` のままにする。`services/tauriApi.ts` が IPC を呼ぶ。最後の 1 つの画面のシェルが終了したら、`quitApp` (ウィンドウを閉じる。権限 `core:window:allow-close`) で終了する。キーや × で最後の画面を閉じたときは、終了せず、新しいタブを開く。`bindings.ts` は tauri-specta が Rust の型から作る (手で編集しない)。
- `tests/`: フロントエンドのテスト。`src/` と同じ構成で置く (`src/App.tsx` のテストは `tests/App.test.tsx`)。
- `src-tauri/`: バックエンド。疑似端末 (`pty`) と起動するシェルの決定 (`shell`) は、rs-editor と共通の crate `rs-pty` (https://github.com/sluchin/rs-pty。`Cargo.toml` の git 依存) にあり、`lib.rs` が再公開する。直すときは rs-pty に入れて、`cargo update -p rs-pty` で取り込む。以下は、その中の決まり: `pty` (疑似端末と、ID ごとの管理。Tauri に依存しない。シェルの終了は、読み取りの終わりと、プロセスの待ち受け (別のスレッド) の早いほうで 1 回だけ知らせる。Windows の ConPTY は、プロセスが終わっても、疑似端末を閉じるまで読み取りが終わらないため)、`shell` (起動するシェルの決定。設定の `shell` に MinGW 系の名前 (`msys2`, `mingw64`, `git-bash` など) があれば、Windows で見つけた `bash` を `--login -i` で起動する。検出は関数を渡して、テストする。`choices` が, 右クリックのメニューに出すシェル (`list_shells`) を作る。`start_pty` の `shell` は, タブごとに選んだシェルで, 設定の `shellArgs` は使わない)、`src/logging.rs` (標準エラー出力とログファイルへの出力。5 MB で世代送り。フロントエンドのログは `commands/frontend_log.rs` で受ける。端末の入出力の内容は、ログに書かない。例外は、IME の不具合を検出したときの、確定した文字と送った文字 (`src/imeMonitor.ts`))、`src/config.rs` (設定ファイル `config.json` の読み込み。ファイルが無い、読めない、書式が正しくないときは、既定値で動く。場所は `ConfigPath` で管理して、テストでは一時ファイルを指す)、`src/paste_history.rs` (コピーと貼り付けの履歴の保存)、`src/commands/pty.rs` (IPC コマンド)、`tests/unit/` (単体テスト。`src/` と同じ構成。対象のソースの末尾で `#[path]` の子モジュールとして組み込み、`use super::*;` を使う)、`build.rs` の `COMMANDS` と `capabilities/default.json` (権限)。
- `.github/workflows/`: `ci.yml` (検査、カバレッジ、ドキュメントの公開)、`release.yml` (タグでリリース)、`debug-build.yml` (手動のデバッグ版)。
- `TODO.md`: ロードマップ。`docs/setup.md`: 開発者向けの文書。

## コードの規約

- 画面の文字列は、`src/i18n.ts` の `t()` で多言語化する。キーは英語の文字列で、日本語の翻訳は同じファイルの表 (`JA`) に置く。`{名前}` は値で置き換わる。モジュールの定数に入れる文字列は、英語のまま持ち、使う場所で `t()` を通す (言語が決まるのは、起動後のため)。言語は、バックエンドの `ui_language` が環境変数 (`LC_ALL`、`LC_MESSAGES`、`LANG` の順) から決める。バックエンドが返す失敗の文は英語にして、フロントエンドで `translateMessage` を通す。ログ (`log.*`、`log::*`) の文は、翻訳せず、英語で書く (言語を切り替えない)。

- フロントエンドとバックエンドは、Tauri の IPC (`invoke` とコマンド、イベント) だけで結ぶ。コマンドを足したら、`#[tauri::command]` の後に `#[specta::specta]` を付け、`lib.rs` の `specta_builder` の `collect_commands!` に登録して、`npm run bindings:generate` で `src/bindings.ts` を作り直す。さらに `build.rs` の `COMMANDS`、`capabilities/default.json`、`src/services/tauriApi.ts`、両方のテストを、まとめて直す (`bindings.ts` が合っていないと `cargo test` が失敗する)。
- ロジックは、Tauri のランタイムに依存しない関数として書き、`cargo test` で検証する。テストできない起動の部分だけを `#[cfg(not(tarpaulin_include))]` でカバレッジから除外して、理由をコメントに書く。
- Rust の公開する関数と構造体には、`///` のドキュメントコメントを付ける (引数は `# Arguments`、戻り値は `# Returns`、パニックしうるときは `# Panics`)。TypeScript の公開するものには、TSDoc を付ける。コメントは日本語で、文末は「.」。
- Rust の実行時のコード (`src`) で、`unwrap()` と `expect()` を避ける。IPC コマンドの失敗は、`Result<T, String>` で返す。
- TypeScript は `any` を避ける。ログは `console.*` ではなく `loglevel` を使う (`logForwarder.ts` が、バックエンドのログファイルへも転送する)。
- カバレッジは、フロントエンドもバックエンドも 100% を保つ。

## コミットガイドライン

- コミットメッセージは英語で記述
- **件名は、Conventional Commits の形式で書く**: `type(scope): description`。scope (括弧を含む) は、省略できる。description は、英語で、命令形 (例: `feat(terminal): Add the scrollback`)。
  - type は、次のどれか。
    - `feat`: 機能の追加
    - `fix`: バグの修正
    - `docs`: 文書とコメントだけの変更 (`*.md`、ソースのコメント)
    - `style`: 整形、規約の適用 (動作を変えない)
    - `refactor`: 動作を変えない、書き換え
    - `test`: テストだけの変更
    - `build`: ビルドと、開発環境の変更
    - `ci`: CI (`.github/`) の変更
    - `chore`: そのほかの雑務 (最初のコミット、`.gitignore` など)
  - scope は、変更の場所を表す短い名前 (例: `terminal`)。決まった一覧はない。
  - 互換性を壊す変更は、type (または scope) の直後に、感嘆符を付ける (Conventional Commits の仕様のとおり)。
  - 複数の type にまたがるときは、変更の中心になる type にする。
- 件名のあとに空行を 1 行入れて、本文を書く。本文はダッシュ/ハイフンで始まる箇条書き (例: `- Fix bug in parser`)。箇条書きの各行の間には、空行を入れない
- コミットメッセージに `Co-Authored-By` または Claude 帰属行を含めない
- **rebase したあとの push は、`git push --force-with-lease --force-if-includes origin <ブランチ名>` で行う** (`--force` は使わない。リモートに、手元に取り込んでいないコミットがあれば、push は失敗する)。ユーザーに依頼されたときだけ、push する。

## 開発ルール

- Markdown (`*.md`) の日本語の文章は、句読点に「、」「。」を使う (「,」「.」は使わない)。インラインコード・コードブロック・URL・ファイル名・数値 (`1.2.0`、`1,000`) は対象外。
- Markdown のコードブロック (3 つのバッククォートで囲んだ部分) の中の日本語は、ソースのコメントと同じく、句読点に「, 」「.」を使う。記号は、なるべく半角にする (`()` `""` `->` `<-` `~` `x` `>=` など)。罫線の図 (`─` `│` `▶` など) の中の矢印は、図がずれるので、そのままにする。見出しや番号付きリストの「1.」の形は変えない。`docs/` の生成物と、この `CLAUDE.md` は対象外。
- Markdown (`*.md`。この `CLAUDE.md` を除く) には、AI の目線の記述を書かない。読み手 (人) に向けて、事実、仕様、手順だけを書く。「承認されたら実装します」「教えてください」「提案します」のような、AI からの依頼や約束、作業の報告、「Claude が」のような書き手の記述は、会話で伝えて、ファイルには残さない。
- Markdown (`*.md`) と、ソースのコメントを書く・直すときは、本多勝一著『日本語の作文技術』の原則 (修飾語の順序、ねじれのない係り受け、簡潔な一文一義など) を、厳密に守って、文章をブラッシュアップする。
  - 修飾語は、長いものを前に、短いものを後ろに置く。句点・読点は、係り受けを区切る所だけに打つ (余分な読点を入れない)。
  - 主語と述語を対応させて、ねじれをなくす。1 つの文には、1 つのことだけを書く (長い文は、分ける)。
  - 冗長な説明、くり返し、読み手の役に立たない補足は、削る。
