# Suzume API テンプレート（JavaScript）

Node.js 22 以降で実行します。

```sh
node server.mjs
```

既定では `127.0.0.1:8080` で起動します。環境変数 `PORT` で変更できます。

```sh
curl --fail http://127.0.0.1:8080/health
curl --fail http://127.0.0.1:8080/ready
```

`server.mjs` にアプリケーションの API を追加できます。認証、TOTP、ユーザー管理が必要な場合は Rust API を選ぶか、選択した言語で実装してください。
