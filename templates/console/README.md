# Suzume 開発プロジェクト

- `src/` に React の管理画面、共通 UI、デザイントークン、API クライアント、Planner サンプルがあります。
- `api/` に指定した言語の API があります。
- `docs/suzume-ui-v2.0.md` に UI の設計仕様があります。

## コンソールを起動する

Node.js 22 以降を使用します。このディレクトリで実行し、Vite が表示する URL を開きます。

```sh
npm ci
npm run dev
```

本番用のビルドには `npm run build` を使います。

## API を起動する

起動方法は [API の README](api/README.md) を参照してください。Rust を選んだ場合は、別のターミナルで次を実行すると認証・ユーザー管理 API が起動します。展開時に生成した開発用の鍵を使います。

```sh
cd api
cargo run --locked
```

初回は `api/.env` の `SUZUME_SETUP_KEY` を入力して Administrator を作成し、TOTP を登録します。Vite はポート 8080 の API に接続します。永続化には PostgreSQL を使用してください。Rust 以外のテンプレートには認証 API が含まれていません。

独自の画面を追加する方法は [コンソール開発ガイド](https://github.com/N7CmiYazaki/Suzume-OSS/blob/main/suzume/README.md#独自画面を追加する) を参照してください。

## ライセンス

Suzume 由来のコードには [Apache License 2.0](./LICENSE) が適用されます。[UI ライブラリのライセンス](./public/UI-LICENSES.txt) もご確認ください。

Rust プロジェクトでは、Cloudflare Workers に単独で配備する方法を [cloud/README.md](cloud/README.md) に記載しています。
