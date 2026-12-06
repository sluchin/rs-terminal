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
│   ├── components/           TerminalView.tsx (xterm.js の表示)
│   └── services/             tauriApi.ts (IPC の呼び出し)
├── tests/                    フロントエンドのテスト (src/ と同じ構成)
├── src-tauri/                バックエンド (Rust)
│   ├── src/pty.rs            疑似端末の起動、入出力、大きさの変更
│   ├── src/commands/         IPC コマンド
│   ├── tests/unit/           単体テスト (src/ と同じ構成)
│   ├── capabilities/         Tauri の権限設定
│   └── build.rs              アプリ独自のコマンドの一覧
└── docs/                     文書
```

## IPC

| コマンド | 内容 |
| :--- | :--- |
| `start_pty(rows, cols)` | シェルを疑似端末の中で起動する (起動済みなら置き換える) |
| `write_pty(data)` | 疑似端末へ入力を送る |
| `resize_pty(rows, cols)` | 疑似端末の大きさを変える |
| `stop_pty()` | 疑似端末を終了する |

| イベント | 内容 |
| :--- | :--- |
| `pty-output` | 疑似端末の出力 (文字列) |
| `pty-exit` | 疑似端末の中のプロセスの終了 |

新しいコマンドを足すときは、`#[tauri::command]` を付けて `src-tauri/src/lib.rs` の `generate_handler!` に登録し、`src-tauri/build.rs` の `COMMANDS` と `src-tauri/capabilities/default.json` に足します。足し忘れると、`cargo test` の `test_capabilities_allow_every_command` が失敗します。

## ログ

- バックエンドは環境変数 `RUST_LOG` でレベルを変えられます (既定は、デバッグ版がデバッグ以上、リリース版が情報以上)。
- フロントエンドは loglevel を使い、デバッグ版 (`npm run tauri:dev`) はデバッグ以上、リリース版は情報以上を出します。
