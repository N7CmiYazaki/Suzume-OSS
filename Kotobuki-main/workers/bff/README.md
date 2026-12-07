# Kotobuki BFF (Cloudflare Workers)

仕様書 §4.7 / §5 の BFF 層。ブラウザと Heroku Rust API の間に立ち、
トークン管理とサービス間認証を担当する。

```
Browser ──HTTPS──> Cloudflare Access ──> Workers BFF ──HMAC署名──> Heroku Rust API
   Cookie: kb_session (HttpOnly/Secure/SameSite=Strict)      KV: トークン保管
   CSRF:   kb_csrf + X-CSRF-Token (double-submit)
```

## セットアップ

```sh
cd workers/bff
wrangler kv namespace create SESSIONS   # 出力IDを wrangler.jsonc に設定
wrangler secret put SERVICE_AUTH_SECRET # Heroku Config Vars と同一の値
wrangler deploy
```

フロントエンドは `VITE_BFF_URL=https://kotobuki-bff.<account>.workers.dev` を設定してビルド。
未設定の場合はデモモード (ローカル認証・ローカルレンダリング) で動作する。

## 責務 (仕様書 §1.4)

- ブラウザには認証トークンを直接公開しない (§4.7)
- アクセストークン (JWT 10分) / 更新トークン (7日・ローテーション) を KV で管理
- 期限切れ時は `/auth/refresh` を自動実行 (再利用検知時は全セッション失効)
- mutating リクエストは CSRF double-submit を検証
- Heroku への全リクエストに HMAC-SHA256 署名 + timestamp + nonce を付与 (§5.2)
- 共有秘密鍵は Workers Secret / Heroku Config Vars にのみ保管

## 公開サイトとの分離

公開サイト (Blogsiteproject / Cloudflare Pages) はこの BFF を経由しない。
静的ファイルは R2/Pages から直接配信する (仕様書 §1.1)。