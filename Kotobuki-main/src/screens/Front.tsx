import { useState } from "react";
import { Eye, GripVertical, LayoutTemplate, Rocket, Star } from "lucide-react";
import { BlogPreview } from "../reader/ReaderOverlay";
import { useStore } from "../store";
import type { Post } from "../types";
import { Field, useDragReorder } from "../ui";

/* Newsblog のトップは「ヒーロー(特集1件) + 今週の特集(2件) + 新着フィード」で
   構成される (Blogsiteproject script.js)。featured フラグと順序をここで管理する。
   星の付け外しは store.toggleFeatured が BFF へ保存し、並び順は siteConfig の
   差分同期で保存される。どちらもブログへ即時反映される。 */
export function FrontScreen() {
  const s = useStore();
  const cfg = s.siteConfig;
  const [tab, setTab] = useState<"featured" | "identity">("featured");

  const livePosts = s.posts.filter((p) => p.kind === "post" && p.status === "live");
  const rank = (p: Post) => {
    const i = cfg.featuredOrder.indexOf(p.id);
    return i >= 0 ? i : 900;
  };
  const featured = livePosts.filter((p) => p.featured).sort((a, b) => rank(a) - rank(b));
  const others = livePosts.filter((p) => !p.featured).sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));

  const { handlers } = useDragReorder(featured, (next) => {
    s.setSiteConfig((c) => ({ ...c, featuredOrder: next.map((p) => p.id) }));
    s.flash("success", "特集の並び順を保存しました");
  });

  const toggleFeatured = (p: Post) => s.toggleFeatured(p);

  const patchCfg = (partial: Partial<typeof cfg>) => s.setSiteConfig((c) => ({ ...c, ...partial }));

  return (
    <div className="screen front-screen">
      <div className="page-head">
        <div>
          <p className="eyebrow">Site / FrontComposer</p>
          <h1>トップページ組立</h1>
          <p className="page-desc">Newsblog のトップ = ヒーロー(特集先頭) + 今週の特集(次2件) + 新着フィード。featured の順序がそのまま掲載順になります。変更は自動で保存され、ブログへ即時反映されます。</p>
        </div>
        <div className="page-actions">
          <button className="btn secondary" onClick={() => s.openReader({ mode: "front" })}><Eye size={14} />全画面</button>
          <button className="btn primary" onClick={() => { s.log("トップ組替", "page", "front", `特集${featured.length}件`); s.publishBuild("トップページ組替の記録"); }}><Rocket size={14} />ビルド記録を作成</button>
        </div>
      </div>

      <div className="front-grid">
        <div className="front-left">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={tab === "featured"} className={tab === "featured" ? "on" : ""} onClick={() => setTab("featured")}><Star size={14} />ヒーロー / 特集</button>
            <button role="tab" aria-selected={tab === "identity"} className={tab === "identity" ? "on" : ""} onClick={() => setTab("identity")}><LayoutTemplate size={14} />サイト設定</button>
          </div>

          {tab === "featured" ? (
            <>
              <div className="section-list" aria-label="特集順序リスト">
                {featured.map((p, i) => (
                  <section key={p.id} className={`section-item ${i === 0 ? "hero-item" : ""}`} {...handlers(p.id)}>
                    <header>
                      <span className="grip" title="ドラッグで並べ替え"><GripVertical size={15} /></span>
                      <b className="sec-order">{i + 1}</b>
                      <span className="sec-role">{i === 0 ? "ヒーロー" : i <= 2 ? "今週の特集" : "予備"}</span>
                      <button className="sec-title" onClick={() => s.navigate("editor", undefined, p.id)}>
                        <strong>{p.title}</strong>
                        <em>{s.termName(p.category)} · {s.bylineNames(p.bylines)} · {p.slug}</em>
                      </button>
                      <button className="icon-btn sm" title="特集から外す" onClick={() => toggleFeatured(p)}><Star size={15} fill="currentColor" /></button>
                    </header>
                  </section>
                ))}
                {featured.length === 0 && <p className="section-list-hint">特集がありません。下の記事一覧から星マークで追加してください。</p>}
                <p className="section-list-hint">1件目=ヒーロー、2〜3件目=「今週の特集」に掲載。新着フィードは公開日順で自動生成されます。</p>
              </div>
              <div className="collection featured-pool">
                <h2>記事プール <em>星で特集に追加</em></h2>
                <ul>
                  {others.map((p) => (
                    <li key={p.id}>
                      <button className="pool-title" onClick={() => s.navigate("editor", undefined, p.id)}>
                        <strong>{p.title}</strong><em>{s.termName(p.category)} · {p.slug}</em>
                      </button>
                      <button className="icon-btn sm" title="特集に追加" onClick={() => toggleFeatured(p)}><Star size={15} /></button>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <div className="collection identity-form">
              <Field label="サイト名" hint="wordmark / title に使用">
                <input value={cfg.name} onChange={(e) => patchCfg({ name: e.target.value })} />
              </Field>
              <Field label="タグライン" hint="フッター/about に表示">
                <textarea rows={3} value={cfg.tagline} onChange={(e) => patchCfg({ tagline: e.target.value })} />
              </Field>
              <Field label="著作権表記">
                <input value={cfg.copyright} onChange={(e) => patchCfg({ copyright: e.target.value })} />
              </Field>
              <p className="rail-note">グローバルナビは「メニュー」画面で編集します。法務ページ (privacy / terms) は「ページ」画面で管理します。</p>
            </div>
          )}
        </div>
        <div className="front-preview">
          <div className="preview-label"><Eye size={13} /> Live Preview — 実サイト (変更は自動反映)</div>
          <BlogPreview compact initial={{ mode: "front" }} onExpand={() => s.openReader({ mode: "front" })} />
        </div>
      </div>
    </div>
  );
}