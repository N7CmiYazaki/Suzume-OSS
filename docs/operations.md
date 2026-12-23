# 管理コンソールの運用

Rust API と PostgreSQL の構成で利用できます。開発用のメモリ保存と公開デモは基本機能に限定されます。

## 権限の委任

「ロールと権限」でカスタムロールを保存し、「ユーザー」でメールアドレスを開いて割り当てます。管理者自身の降格と停止はできません。変更後の API リクエストは DB で権限を再確認します。別のタブのメニューには再読み込みで反映されます。

| 権限 | 操作 |
| --- | --- |
| users.read | 一覧、詳細、集計、ユーザー検索 |
| users.create | 招待一覧、発行、再送、取り消し |
| users.update | editor・viewer の相互変更、再有効化 |
| users.delete | editor・viewer の停止、セッションと認証チャレンジの失効 |
| audit.read | 監査の検索、差分閲覧、CSV・JSON 出力 |
| manage_users | 上記すべて、管理者・カスタムロールの割り当て、ロール定義、保存期間設定。Administrator に個別付与 |

一覧画面から編集・停止する場合は users.read も付与します。停止は論理削除で、アカウント記録を保持します。カスタムロールの内部基本ロールは viewer です。既存の /me と /users は互換用の基本ロールを返します。追加の API はすべて /api/v1/auth の下にあります。

- GET /console は実効権限とロール定義を返します。PUT /roles は name と grants を受け取ります。
- GET /directory は q、role、status、totp、sort、page を指定できます。page は 0 起算、25 件ずつ返します。PUT /directory/{id} で role、active、manager を更新します。
- GET /dashboard はユーザー数、未失効セッション数、直近のログインと DB の日付に基づく 7 日間の認証結果を返します。キャッシュは 30 秒間有効です。稼働状況は集計取得時の API と DB の応答に基づきます。
- GET /audit は actor、target、action、from、until、page を指定できます。時刻は RFC 3339 で開始以上・終了未満、50 件ずつ返します。出力は検索結果をブラウザーで集めるため、大量の履歴は期間を区切ってください。出力中にデータが変わると結果も変わり得ます。
- PUT /retention の days は 0 で無期限（初期値）、1〜3650 で日数指定です。変更時と API 起動時、その後 24 時間ごとに期限外のログを削除します。最終ログインと認証推移にも保存期間が影響します。
- GET /history は本人の最新 50 件です。POST /2fa/reset は現在のパスワードと TOTP を確認し、全セッションを失効させます。次のログインには再登録が必要です。メニューと日時の表示言語、タイムゾーン、成功通知の記録、ダッシュボードの表示項目はブラウザーごとに設定できます。本文は日本語です。

## 招待

本番では API の環境変数に SUZUME_URL（HTTPS のコンソール URL）、SMTP_HOST、SMTP_FROM、SMTP_USER、SMTP_PASSWORD を設定します。STARTTLS の 587 番ポートを使います。開発環境では SMTP_HOST を省略すると管理画面にリンクが表示されます。第三者に共有しないでください。

POST /invitations は email と role（viewer または editor）を受け取ります。GET /invitations で返る id も指定すると再送し、前のリンクを失効させます。DELETE /invitations/{id} で取り消します。24 時間以内に本人がリンクを開くと POST /accept で token と password を送信します。初回ログイン時は TOTP を登録します。

## プラグイン SDK

信頼済みの拡張をソースに組み込む方式です。API の main.rs で app(state) の前に登録します。

```rust
state.register_plugin("reports", std::env::var("REPORTS").as_deref() == Ok("true"), vec![
    ("read", axum::routing::get(|| async { axum::Json(serde_json::json!({"rows": []})) })),
]);
```

この例では plugin.reports.read を持つ利用者だけが GET /api/v1/auth/plugins/reports/read を実行できます。対象データの判定にはハンドラーで axum::Extension<uuid::Uuid> から操作者 ID を取得できます。メソッド別に権限を分けるときは read、create、update、delete を別々の操作として登録してください。

React 側では src/main.tsx の描画前に登録します。

```tsx
import { registerPlugin, usePluginApi } from "./plugins";

function Reports() {
  const api = usePluginApi("reports");
  const [count, setCount] = React.useState<number>();
  return <button onClick={async () => {
    const result = await api<{ rows: unknown[] }>("read");
    setCount(result.rows.length);
  }}>集計 {count}</button>;
}
registerPlugin({
  id: "reports",
  enabled: import.meta.env.VITE_REPORTS === "true",
  screens: [{ id: "reports", label: "レポート", icon: "▤",
    Component: Reports, permission: "plugin.reports.read" }],
  activate() {
    // サインイン中の初期化と終了処理
    return () => {};
  },
});
```

settings に追加の ConsoleScreen を渡せます。フロントの enabled と API の有効化フラグは独立しています。停止するときは両方を無効にし、再ビルド・再起動してください。
