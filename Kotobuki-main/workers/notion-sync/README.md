# kotobuki-notion-sync

Notion の既存DBから Kotobuki へ、記事を下書きとして全自動同期する Worker。
Notion AI は使わない（Notion API は全プラン無料）。文章生成は GPT 側／人が Notion に書く。

## 動作

- Cron（5分毎）で DB をポーリングし、ステータスが Ready（`READY_VALUES`、既定 `Ready,連携待ち,送る`）の行だけ処理
- ページ本文（ブロック）を Markdown に変換し、BFF の `POST /cms/posts` で `draft` 保存
- 同期後、Notion 行へ KotobukiID とステータス `Synced` を書き戻し（二重取込防止。BFF側の存在確認でも防止）
- 手動実行: `POST /sync`（`Authorization: Bearer <INTEGRATION_TOKEN>`）

## セットアップ

```sh
cd workers/notion-sync
# wrangler.jsonc の NOTION_DATABASE_ID を対象DBのIDに書き換える
wrangler secret put NOTION_TOKEN        # Notion 内部インテグレーションのトークン (ntn_...)
wrangler secret put INTEGRATION_TOKEN   # BFF (kotobuki-bff) と同じ値を設定
wrangler deploy
```

前提:
- BFF 側に同じ `INTEGRATION_TOKEN` が Secret 設定されていること（ゲートN-1）
- Notion 側で対象DBにインテグレーションが「コネクションを追加」で接続されていること

## プロパティ対応（候補名で自動吸収、必要なら vars で上書き）

| Kotobuki | Notion プロパティ候補 |
|---|---|
| title | title 型プロパティ（自動検出） |
| id (slug) | `Slug / スラッグ`、無ければ `notion-<pageID8桁>` |
| category | `Category / カテゴリ` (select) |
| tags | `Tags / タグ` (multi_select) |
| excerpt | `Excerpt / 抜粋 / 概要` (rich_text) |
| bylines | `Author / 著者` |
| 同期判定 | `Status / ステータス` (status/select) |
| 書き戻し | `KotobukiID / 連携ID` があれば記録 |
