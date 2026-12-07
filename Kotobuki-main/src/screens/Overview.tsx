import {
  AlertTriangle, ArrowRight, BookOpen, Check, Clock3, FileText, GripVertical, Languages,
  Maximize2, MessageSquare, Minimize2, MoreVertical, Plus, RotateCcw, Rocket, Sparkles, Star, Trash2, X,
} from "lucide-react";
import { useStore } from "../store";
import type { Widget, WidgetKey } from "../types";
import { fmtDate, fmtNum, fmtRelative, lintPosts, uid } from "../util";
import { Empty, Menu, useDragReorder } from "../ui";
import { seedWidgets } from "../data";

const WIDGET_META: Record<WidgetKey, { title: string; icon: React.ReactNode }> = {
  drafts: { title: "最近の下書き", icon: <FileText size={15} /> },
  review: { title: "レビュー待ちキュー", icon: <Star size={15} /> },
  schedule: { title: "今週の公開 / 予約", icon: <Clock3 size={15} /> },
  popular: { title: "人気記事 Top10", icon: <BookOpen size={15} /> },
  comments: { title: "コメント承認", icon: <MessageSquare size={15} /> },
  translation: { title: "翻訳ギャップ", icon: <Languages size={15} /> },
  build: { title: "ビルド / 配信ステータス", icon: <Rocket size={15} /> },
  lint: { title: "SEO / a11y Lint", icon: <AlertTriangle size={15} /> },
};

export function Overview() {
  const s = useStore();
  const { handlers } = useDragReorder(s.widgets, (next) => s.setWidgets(next));
  const unused = (Object.keys(WIDGET_META) as WidgetKey[]).filter((k) => !s.widgets.some((w) => w.key === k));

  const addWidget = (key: WidgetKey) => {
    s.setWidgets((w) => [...w, { id: uid("w"), key, size: "regular" }]);
    s.flash("success", `ウィジェット「${WIDGET_META[key].title}」を追加しました`);
  };

  return (
    <div className="screen overview-screen">
      <div className="page-head">
        <div>
          <p className="eyebrow">Console Home · {s.prefs.site} / {s.prefs.locale}</p>
          <h1>Overview</h1>
          <p className="page-desc">おかえりなさい、編集部さん。今日も、心地よいコンテンツを届けましょう。</p>
        </div>
        <div className="page-actions">
          <Menu
            trigger={<button className="btn secondary"><Plus size={15} />ウィジェット追加</button>}
            items={unused.length === 0
              ? [{ label: "すべて配置済みです", disabled: true, onClick: () => {} }]
              : unused.map((k) => ({ label: WIDGET_META[k].title, icon: WIDGET_META[k].icon, onClick: () => addWidget(k) }))} />
          <button className="btn secondary" onClick={() => { s.setWidgets(seedWidgets); s.flash("info", "ダッシュボードを既定のレイアウトに戻しました"); }}><RotateCcw size={14} />既定に戻す</button>
          <button className="btn primary" disabled={!s.canEdit} onClick={() => s.navigate("editor", undefined, "new")}><Plus size={15} />新しい記事</button>
        </div>
      </div>

      {s.widgets.length === 0 ? (
        <Empty icon={<Sparkles size={22} />} title="ウィジェットがありません"
          body="「ウィジェット追加」からダッシュボードを組み立てられます。"
          action={<button className="btn primary" onClick={() => addWidget("drafts")}>下書きウィジェットを追加</button>} />
      ) : (
        <div className="widget-grid">
          {s.widgets.map((w) => (
            <section key={w.id} className={`widget ${w.size}`} {...handlers(w.id)}>
              <header className="widget-head">
                <span className="widget-grip" title="ドラッグで並べ替え"><GripVertical size={14} /></span>
                {WIDGET_META[w.key].icon}
                <h2>{WIDGET_META[w.key].title}</h2>
                <Menu
                  trigger={<button className="icon-btn sm" aria-label="ウィジェット設定"><MoreVertical size={14} /></button>}
                  items={[
                    { label: w.size === "regular" ? "Extendedに拡大" : "Regularに縮小", icon: w.size === "regular" ? <Maximize2 size={14} /> : <Minimize2 size={14} />, onClick: () => s.setWidgets((ws) => ws.map((x) => x.id === w.id ? { ...x, size: x.size === "regular" ? "extended" : "regular" } : x)) },
                    { label: "削除", icon: <Trash2 size={14} />, danger: true, onClick: () => { s.setWidgets((ws) => ws.filter((x) => x.id !== w.id)); s.flash("info", "ウィジェットを削除しました", () => s.setWidgets((ws) => [...ws, w])); } },
                  ]} />
              </header>
              <WidgetBody widget={w} />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function WidgetBody({ widget }: { widget: Widget }) {
  const s = useStore();
  const jaPosts = s.posts.filter((p) => p.locale === "ja" && p.kind === "post");

  switch (widget.key) {
    case "drafts": {
      const list = jaPosts.filter((p) => p.status === "draft").sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);
      return list.length === 0 ? <p className="widget-empty">下書きはありません</p> : (
        <ul className="widget-list">
          {list.map((p) => (
            <li key={p.id}>
              <button onClick={() => s.navigate("editor", undefined, p.id)}>
                <strong>{p.title}</strong><em>{fmtRelative(p.updatedAt)}に更新</em>
              </button>
              <ArrowRight size={13} />
            </li>
          ))}
        </ul>
      );
    }
    case "review": {
      const list = s.posts.filter((p) => p.status === "in_review");
      return list.length === 0 ? <p className="widget-empty">レビュー待ちはありません</p> : (
        <ul className="widget-list">
          {list.map((p) => (
            <li key={p.id}>
              <button onClick={() => s.navigate("editor", undefined, p.id)}>
                <strong>{p.title}</strong><em>{s.bylineNames(p.bylines)} · {fmtRelative(p.updatedAt)}</em>
              </button>
              <button className="btn mini" onClick={() => s.changeStatus([p.id], "approved")}><Check size={12} />承認</button>
            </li>
          ))}
        </ul>
      );
    }
    case "schedule": {
      const upcoming = s.posts.filter((p) => p.status === "scheduled").sort((a, b) => (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? ""));
      const recent = s.posts.filter((p) => p.status === "live" && p.publishedAt).sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "")).slice(0, 3);
      return (
        <div className="widget-split">
          <div>
            <h3>予約</h3>
            {upcoming.length === 0 ? <p className="widget-empty">予約なし</p> : upcoming.map((p) => (
              <button key={p.id} className="widget-row" onClick={() => s.navigate("editor", undefined, p.id)}>
                <time>{fmtDate(p.scheduledAt, true)}</time><strong>{p.title}</strong>
              </button>
            ))}
          </div>
          <div>
            <h3>最近の公開</h3>
            {recent.map((p) => (
              <button key={p.id} className="widget-row" onClick={() => s.navigate("editor", undefined, p.id)}>
                <time>{fmtDate(p.publishedAt)}</time><strong>{p.title}</strong>
              </button>
            ))}
          </div>
        </div>
      );
    }
    case "popular": {
      const list = [...s.posts].filter((p) => p.views > 0).sort((a, b) => b.views - a.views).slice(0, 10);
      const max = list[0]?.views ?? 1;
      return (
        <ol className="popular-list">
          {list.map((p, i) => (
            <li key={p.id}>
              <button onClick={() => s.navigate("editor", undefined, p.id)}>
                <b className="rank" style={{ color: `var(--pc-hue-${(i % 8) + 1})` }}>{i + 1}</b>
                <span className="pop-title">{p.title}<em>{s.termName(p.category)} · {p.locale}</em></span>
                <span className="pop-bar"><i style={{ width: `${(p.views / max) * 100}%`, background: `var(--pc-hue-${(i % 8) + 1})` }} /></span>
                <span className="pop-views">{fmtNum(p.views)}</span>
              </button>
            </li>
          ))}
        </ol>
      );
    }
    case "comments": {
      const list = s.comments.filter((c) => c.status === "pending").slice(0, 4);
      return list.length === 0 ? <p className="widget-empty">承認待ちはありません</p> : (
        <ul className="widget-list comments">
          {list.map((c) => (
            <li key={c.id}>
              <span><strong>{c.author}</strong><em>{c.text}</em></span>
              <span className="row-btns">
                <button className="btn mini ok" onClick={() => { s.setComments((cs) => cs.map((x) => x.id === c.id ? { ...x, status: "approved" } : x)); s.flash("success", "コメントを承認しました"); }}><Check size={12} /></button>
                <button className="btn mini danger" onClick={() => { s.setComments((cs) => cs.map((x) => x.id === c.id ? { ...x, status: "spam" } : x)); s.flash("info", "迷惑コメントに移動しました"); }}><X size={12} /></button>
              </span>
            </li>
          ))}
        </ul>
      );
    }
    case "translation": {
      const gaps = jaPosts.filter((p) => p.status === "live" && !s.posts.some((t) => t.translationOf === p.id && t.locale === "en"));
      return gaps.length === 0 ? <p className="widget-empty">翻訳ギャップはありません</p> : (
        <ul className="widget-list">
          {gaps.map((p) => (
            <li key={p.id}>
              <button onClick={() => s.navigate("editor", undefined, p.id)}>
                <strong>{p.title}</strong><em>ja → en 未翻訳</em>
              </button>
              <button className="btn mini" onClick={() => {
                const copy = { ...p, id: uid("a"), locale: "en" as const, translationOf: p.id, status: "draft" as const, featured: false, title: `${p.title} (EN)`, publishedAt: null, views: 0, updatedAt: new Date().toISOString() };
                s.upsertPost(copy, "翻訳下書き作成");
                s.flash("success", "en の翻訳下書きを作成しました");
                s.navigate("editor", undefined, copy.id);
              }}><Languages size={12} />翻訳</button>
            </li>
          ))}
        </ul>
      );
    }
    case "build": {
      const b = s.builds[0];
      return (
        <div className="build-widget">
          <div className="build-no"><Rocket size={16} /><strong>#{b?.no ?? "—"}</strong><span className="chip ok">配信済み</span></div>
          <p>{b ? `${fmtDate(b.at, true)} · ${b.note}` : "ビルド履歴なし"}</p>
          <div className="build-meta">
            <span>pc-chrome / pc-tokens 同一バンドル</span>
            <span>エッジキャッシュ: 正常</span>
          </div>
          <button className="btn secondary sm" onClick={() => s.publishBuild("Overviewからの手動配信")}><Sparkles size={13} />ビルドを発番して配信</button>
        </div>
      );
    }
    case "lint": {
      const issues = lintPosts(s.posts, s.media);
      const errors = issues.filter((i) => i.level === "error").length;
      return (
        <div className="lint-widget">
          <div className="lint-counts">
            <span className="chip danger">{errors} エラー</span>
            <span className="chip warning">{issues.length - errors} 警告</span>
          </div>
          <ul className="widget-list">
            {issues.slice(0, 3).map((i, idx) => (
              <li key={idx}>
                <button onClick={() => s.navigate("editor", undefined, i.postId)}>
                  <strong>{s.posts.find((p) => p.id === i.postId)?.title ?? i.postId}</strong><em>{i.message}</em>
                </button>
              </li>
            ))}
          </ul>
          <button className="text-btn" onClick={() => s.navigate("lint")}>すべて確認<ArrowRight size={13} /></button>
        </div>
      );
    }
  }
}