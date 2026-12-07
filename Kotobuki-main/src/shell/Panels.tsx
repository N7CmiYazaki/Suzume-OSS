import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCheck, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useStore } from "../store";
import type { NoticeKind } from "../types";
import { fmtRelative } from "../util";

const KIND_ICON: Record<NoticeKind, React.ReactNode> = {
  success: <CheckCircle2 size={15} />, error: <XCircle size={15} />,
  warning: <AlertTriangle size={15} />, info: <Info size={15} />,
};

/* ---------- 通知パネル (ベル) ---------- */
export function NotificationPanel({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); window.removeEventListener("keydown", onKey); };
  }, [onClose]);
  const list = s.notices.filter((n) => filter === "all" || !n.read);
  return (
    <div className="notif-panel" ref={ref} role="dialog" aria-label="通知">
      <header>
        <strong>通知</strong>
        <div className="notif-tabs">
          <button className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>すべて</button>
          <button className={filter === "unread" ? "on" : ""} onClick={() => setFilter("unread")}>未読</button>
        </div>
        <button className="icon-btn" title="すべて既読" onClick={() => s.setNotices((ns) => ns.map((n) => ({ ...n, read: true })))}><CheckCheck size={16} /></button>
        <button className="icon-btn" onClick={onClose} aria-label="閉じる"><X size={16} /></button>
      </header>
      <div className="notif-list">
        {list.length === 0 && <p className="notif-empty">通知はありません</p>}
        {list.map((n) => (
          <button key={n.id} className={`notif-item ${n.kind} ${n.read ? "read" : ""}`}
            onClick={() => s.setNotices((ns) => ns.map((x) => x.id === n.id ? { ...x, read: true } : x))}>
            <span className="notif-icon">{KIND_ICON[n.kind]}</span>
            <span className="notif-body">
              <strong>{n.title}</strong>
              {n.body && <em>{n.body}</em>}
              <time>{fmtRelative(n.at)}</time>
            </span>
            {!n.read && <i className="unread-dot" />}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- Flashbar (コンテンツ上端のstickyスタック §6.1) ---------- */
export function Flashbar() {
  const s = useStore();
  if (s.flashes.length === 0) return null;
  const order: NoticeKind[] = ["error", "warning", "success", "info"];
  const sorted = [...s.flashes].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  return (
    <div className="flashbar" role="status" aria-live="polite">
      {sorted.map((f) => (
        <div key={f.id} className={`flash ${f.kind}`}>
          {KIND_ICON[f.kind]}
          <span>{f.text}</span>
          {f.undo && <button className="flash-undo" onClick={() => { f.undo?.(); s.dismissFlash(f.id); }}>元に戻す</button>}
          <button className="flash-close" aria-label="通知を閉じる" onClick={() => s.dismissFlash(f.id)}><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}

/* ---------- 文脈ヘルプパネル (右レール §6.1) ---------- */
const HELP: Record<string, { title: string; sections: { h: string; p: string }[] }> = {
  overview: { title: "Overview ガイド", sections: [
    { h: "ウィジェット", p: "ドラッグで並べ替え、サイズ切替 (Regular/Extended) と追加・削除ができます。状態はユーザーごとに保存されます。" },
    { h: "未処理バッジ", p: "左ナビのバッジは承認待ち・レビュー待ち・lint警告の件数です。" },
  ] },
  posts: { title: "一覧の操作", sections: [
    { h: "Property Filter", p: "条件チップで複合検索ができます。フィルタ・ソート・表示件数はすべてURLに同期され、共有できます。" },
    { h: "Saved Views", p: "現在の条件をビューとして保存し、星でお気に入り化できます。" },
    { h: "詳細ペイン", p: "行を選択すると右に詳細プレビューが開きます。タイトルクリックでエディタへ。" },
    { h: "一括操作", p: "チェックボックスで選択するとコマンドバーに公開・移動・エクスポートが集約されます。" },
  ] },
  editor: { title: "エディタガイド", sections: [
    { h: "カードスロット対応", p: "右railの eyebrow / excerpt / アイキャッチは読者面カード (画像→eyebrow→見出し→抜粋→メタ) に1:1対応します。" },
    { h: "本文ブロック", p: "Markdownで記述します。## 見出し / > 引用 / - リスト / ```コード / :::notice 補足 / 画像は ![]() 。左railのアウトラインから見出しへジャンプできます。" },
    { h: "保存とリビジョン", p: "自動保存 (draft revision) と明示Save。リビジョンはブロック単位のdiffで比較・ロールバックできます。" },
    { h: "プレビュー", p: "ボトムドロアに読者面コンポーネントを実物表示します (390/768/1280 切替)。" },
  ] },
  front: { title: "FrontComposer", sections: [
    { h: "セクション", p: "読者面フロントは sections[] の順序リストから生成されます。ドラッグで並べ替え、型は hero / feature-grid / feed / cta-banner。" },
    { h: "縮小順序", p: "上段ほど大きく: hero=全幅 → feature=大+小 → feed=標準カード。「もっと見る」方式でページネーションは使いません。" },
  ] },
  media: { title: "メディア運用", sections: [
    { h: "変換URL", p: "P10: /media/{id}/{name}?w=…&f=webp 形式でURL導出。16:9 / 1:1 と max-WxH で管理します。" },
    { h: "alt必須", p: "alt未設定はlint警告になります。複数選択→一括alt設定が使えます。" },
  ] },
  theme: { title: "テーマ / トークン", sections: [
    { h: "同一トークン", p: "tokens.json 相当のトークンを読者面・コンソール双方が参照します (P4/P5)。変更は即時プレビューされます。" },
    { h: "ビルド発番", p: "公開はビルド番号の発番制。ロールバックは発番戻しで行います。" },
  ] },
  users: { title: "ロール × スコープ", sections: [
    { h: "ロール", p: "Owner / Editor (公開・全セクション) / Author (自分の記事) / Translator (locale限定) / Viewer (下書き閲覧)。" },
    { h: "スコープ", p: "サイト × ロケール × カテゴリで権限を宣言します。マトリクスで編集できます。" },
  ] },
};
const DEFAULT_HELP = { title: "Kotobuki コンソール", sections: [
  { h: "シェル", p: "上部のスコープピッカー (site / locale / env)、⌘K検索、左ナビのFavorites/Recents、下部ドロア (プレビュー/ジョブログ/CLI) が全画面共通です。" },
  { h: "ショートカット", p: "⌘K: コマンドパレット / Esc: パネルを閉じる。状態はURLに同期されます。" },
] };

export function HelpPanel() {
  const s = useStore();
  const topic = HELP[s.route.screen] ?? DEFAULT_HELP;
  return (
    <aside className="help-panel" aria-label="ヘルプパネル">
      <header>
        <strong>{topic.title}</strong>
        <button className="icon-btn" onClick={() => s.setPrefs({ helpOpen: false })} aria-label="ヘルプを閉じる"><X size={16} /></button>
      </header>
      <div className="help-body">
        {topic.sections.map((sec, i) => (
          <section key={i}>
            <h3>{sec.h}</h3>
            <p>{sec.p}</p>
          </section>
        ))}
        <section className="help-spec">
          <h3>仕様トレース</h3>
          <p>レイアウト仕様書 v1.0 §6 (管理コンソール) / §5 (読者面) に準拠。シェル=AWS系骨格、コマンド=Azure系語法、下段ドロア=GCP系語法。</p>
        </section>
      </div>
    </aside>
  );
}