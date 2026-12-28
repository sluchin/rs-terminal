# 環境構築

rsterminal (Tauri v2 + Rust + React + TypeScript) の、開発環境の構築手順です。

## 開発環境の要件

- **OS**: Linux (Ubuntu / Debian 系)、macOS、Windows
- **Node.js**: v22 以上 (npm)
- **Rust**: stable (rustup)

### Linux のシステムライブラリ

Tauri v2 のビルドに必要なライブラリを入れます。

```bash
sudo apt update
sudo apt install build-essential curl wget libssl-dev libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf
```

## 開発サーバーの起動

```bash
npm install
npm run tauri:dev
```

フロントエンドと Rust の、どちらも変更時に自動で再読み込みします。

## コマンド

すべてリポジトリのルートで実行します (`package.json` の scripts)。

| コマンド | 内容 |
| :--- | :--- |
| `npm run tauri:dev` | 開発サーバーを起動して、アプリを開く |
| `npm run tauri:build` | 配布用のパッケージを作る |
| `npm run build` | フロントエンドをビルドする (`dist/`) |
| `npm run bindings:generate` | Rust のコマンドから、フロントエンドの型 `src/bindings.ts` を作り直す |
| `npm run test` | フロントエンドのテスト (Vitest) |
| `npm run test:rust` | バックエンドのテスト (`cargo test`) |
| `npm run test:all` | 両方のテスト |
| `npm run lint:all` | eslint と clippy |
| `npm run format` / `format:check` | 整形する / 整形を確認する (Prettier、`cargo fmt`、markdownlint) |
| `npm run coverage` | カバレッジ。フロントエンドもバックエンドも 100% でなければ失敗する (`cargo-tarpaulin` が要る) |
| `npm run doc` | ドキュメントの生成 (TypeDoc、`cargo doc`) |
| `npm run check` | 整形の確認、静的解析、テスト (CI と同じ) |

`npm run test:rust` と `npm run lint:rust` は、`dist/` を参照するので、先に `npm run build` を実行します。

## ディレクトリ構成

```text
rs-terminal/
├── src/                      フロントエンド (React / TypeScript)
│   ├── bindings.ts           tauri-specta が作る IPC の型 (手で編集しない)
│   ├── configContext.ts      読み込んだ設定を、端末へ渡す
│   ├── paneRegistry.ts       画面ごとの処理 (検索、コピー、貼り付け) の登録
│   ├── keymap.ts             キーの割り当ての解釈と、キー入力の照合
│   ├── layout.ts             タブと分割の状態 (reducer、分割の割合、タブの並べ替え)
│   ├── components/           TerminalView.tsx (xterm.js の表示)、PaneTree.tsx (分割した画面)、TabBar.tsx (タブ)
│   └── services/             tauriApi.ts (IPC の呼び出し)
├── tests/                    フロントエンドのテスト (src/ と同じ構成)
├── src-tauri/                バックエンド (Rust)
│   ├── src/config.rs         設定ファイルの読み込み
│   ├── src/lib.rs            疑似端末とシェルの決定は、共通の crate (rs-pty) から再公開する
│   ├── src/commands/         IPC コマンド
│   ├── tests/unit/           単体テスト (src/ と同じ構成)
│   ├── capabilities/         Tauri の権限設定
│   └── build.rs              アプリ独自のコマンドの一覧
└── docs/                     文書
```

## IPC

| コマンド | 内容 |
| :--- | :--- |
| `start_pty(id, rows, cols)` | シェルを疑似端末の中で起動する (同じ ID が起動済みなら置き換える) |
| `write_pty(id, data)` | 疑似端末へ入力を送る |
| `resize_pty(id, rows, cols)` | 疑似端末の大きさを変える |
| `stop_pty(id)` | 疑似端末を終了する |
| `download_update()` | 新しいリリースをダウンロードして、署名を確かめる。入れ替えは、アプリが終わるときに行う |
| `load_config()` | 設定ファイルを読み込む。読めなくても、既定の設定と理由を返す |

疑似端末の ID は、フロントエンドが決めます。出力を受け取る側が、起動の前に登録できるようにするためです。

| イベント | 内容 |
| :--- | :--- |
| `pty-output` | 疑似端末の出力 (`{ id, data }`) |
| `pty-exit` | 疑似端末の中のプロセスの終了 (`{ id }`) |

新しいコマンドを足すときは、`#[tauri::command]` の後に `#[specta::specta]` を付けて、`src-tauri/src/lib.rs` の `specta_builder` の `collect_commands!` に登録します。そのあと `npm run bindings:generate` で `src/bindings.ts` を作り直し、`src-tauri/build.rs` の `COMMANDS` と `src-tauri/capabilities/default.json` に足します。作り直しや足し忘れがあると、`cargo test` の `test_specta_builder_bindings_up_to_date` か `test_capabilities_allow_every_command` が失敗します。

## 検索、コピー、貼り付け

- 検索は、xterm.js の検索アドオン (`@xterm/addon-search`) を使い、入力欄は `TerminalView` が持ちます。
- コピーと貼り付けは、Tauri のクリップボードのプラグイン (`tauri-plugin-clipboard-manager`) を使います。権限は `capabilities/default.json` の `clipboard-manager:allow-read-text` と `clipboard-manager:allow-write-text` です。
- ログの記録は、`src-tauri/src/session_log.rs` (Tauri に依存しない) が書き、`commands/session_log.rs` の `start_log`、`stop_log`、`is_logging` が操作します。ファイルは、Tauri のダイアログのプラグイン (`tauri-plugin-dialog`) の保存の画面で選びます。権限は `dialog:allow-save` です。疑似端末の出力は `commands/pty.rs` が記録に渡し、シェルの終了と `stop_pty` で記録を止めます。
- 検索、コピー、貼り付けのキーは、選んでいる画面だけに届けます。端末は、表示するあいだ、画面の ID で処理を `PaneRegistry` に登録し、`App` が、選んでいる画面の処理を呼びます。

## 設定ファイル

利用者向けの説明は [README.md](../README.md) にあります。実装は次のとおりです。

- `src-tauri/src/config.rs` の `load_from` が読みます。ファイルが無ければ既定値で、書式が正しくなければ、既定値と理由 (`ConfigResult.error`) を返します。
- 場所は、アプリが管理する `ConfigPath` で決めます (既定は `dirs::config_dir()` の下の `rsterminal/config.json`)。テストでは、一時ファイルを指します。
- キーの割り当ては、バックエンドは文字列のまま持ちます (`Keybindings`)。解釈と照合は、フロントエンドの `src/keymap.ts` が行い、解釈できない割り当ては、理由を画面に表示します。
- フロントエンドは、起動時に `load_config` で 1 回読み、`ConfigContext` で端末へ渡します。シェルと引数と作業ディレクトリは、`start_pty` が、起動のたびに読みます。

## ログ

- バックエンドは `src-tauri/src/logging.rs` で、標準エラー出力とログファイル (`<データディレクトリ>/rsterminal/logs/rsterminal.log`。5 MB で世代送り、3 世代) へ出します。場所と見かたは [README.md](../README.md) にあります。
- レベルは、環境変数 `RUST_LOG` で上書きできます (既定は、デバッグ版がデバッグ以上、リリース版が情報以上)。
- フロントエンドは loglevel を使います。`src/services/logForwarder.ts` が、ログを開発者ツールのコンソールに加えて、`log_frontend_message` コマンドでバックエンドへ転送します (機能ごとのロガーの名前は `front/<名前>` になります)。
- 端末の入出力の内容や、パスワードなどの秘密は、ログに書きません。例外として、`src/imeMonitor.ts` は、IME で確定した文字と送った文字が食い違ったときに、両方の文字を警告に書きます (ロガーの名前は `ime`)。

## IME の対応を外せるか確かめる

`src/imeWorkaround.ts` は、WebKitGTK が変換の開始を知らせないときに、確定した文字が 2 回入力される不具合を避けます。xterm.js や WebKitGTK を更新したら、次の手順で、まだ必要かを確かめます。xterm.js の版が変わると、`tests/imeUpstream.test.ts` が失敗します。

```sh
npm run test:ime
```

このコマンドは、デバッグ版をビルドし、仮想ディスプレイで rsterminal と Mozc を動かして、キーを打ち、シェルに届いた文字を調べます (`tests/ime/check_ime.py`)。対応を切った場合と、入れた場合の 2 回を実行します。利用者の設定と、動いている ibus は変えません。

必要なパッケージは、Ubuntu の場合、次のとおりです。

```sh
sudo apt install xvfb xdotool ibus ibus-mozc dbus
```

| 表示される判定 | することと、終了コード |
| :--- | :--- |
| 対応は、まだ必要です | `tests/imeUpstream.test.ts` の `CHECKED_VERSION` を、新しい版に直します (0) |
| 対応は外せます | `src/imeWorkaround.ts`、その呼び出し、`tests/imeUpstream.test.ts`、設定の `imeWorkaround` を消します。監視 (`src/imeMonitor.ts`) は残します (0) |
| 対応を入れても、正しく入力できません | 対応を直します (1) |
| 確かめられません | 表示された理由を取り除いて、実行し直します (2) |

確かめられるのは、Linux の X11 と、ibus と Mozc の組み合わせだけです。Wayland の画面と、ほかの OS は対象外です。

## GitHub Actions

| ワークフロー | 内容 |
| :--- | :--- |
| `ci.yml` | `main` への push と、すべての PR で実行する。`check` (整形、静的解析、テスト)、`coverage` (100% でなければ失敗)、`deploy-docs` (TypeDoc と `cargo doc` を GitHub Pages に公開) |
| `release.yml` | `v*` のタグの push で、3 OS 向けにビルドして、更新ファイルに署名し、GitHub Releases にドラフトを作る (手順は [release.md](release.md))。手動でも実行できる (成果物は Artifacts) |
| `debug-build.yml` | 手動で実行する。選んだ OS 向けのデバッグ版 (`tauri build --debug`) を作って、Artifacts に置く (14 日で消える) |
