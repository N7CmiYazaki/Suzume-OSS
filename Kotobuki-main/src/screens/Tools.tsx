import { useMemo, useRef, useState } from "react";
import { Activity, AlertTriangle, Check, Download, FileUp, Gauge, Play, Search, Upload } from "lucide-react";
import { blocksToMarkdown, generateSiteData, parseSiteDataJs, serializeSiteDataJs, type RawSiteData } from "../blog";
import { useStore } from "../store";
import type { Byline, MediaItem, Post, Term } from "../types";
import { download, fmtDate, fmtRelative, lintPosts, slugify, toCsv, uid } from "../util";
import { Empty, Field } from "../ui";

/* ---------- K: Import / Export ---------- */
type Source = "mirai" | "markdown" | "wxr" | "emdash";
interface ParsedItem { title: string; slug: string; body: string; action: "new" | "update" | "skip"; reason?: string; existingId?: string; }

export function ImportScreen() {
  const s = useStore();
  const [source, setSource] = useState<Source>("mirai");
  const [raw, setRaw] = useState("");
  const [report, setReport] = useState<ParsedItem[] | null>(null);
  const [miraiRaw, setMiraiRaw] = useState<RawSiteData | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const exportSiteData = () => {
    const data = generateSiteData({ posts: s.posts, media: s.media, terms: s.terms, bylines: s.bylines, menus: s.menus, siteConfig: s.siteConfig });
    download("site-data.js", serializeSiteDataJs(data, s.builds[0]?.no), "text/javascript");
    s.log("site-data.js 書出", "export", "site-data", `記事${data.articles.length}件`);
    s.flash("success", `site-data.js を書き出しました (記事${data.articles.length}件)。Blogsiteproject の js/site-data.js と差し替えてください`);
  };

  const parse = (text: string): ParsedItem[] => {
    const items: { title: string; body: string }[] = [];
    if (source === "markdown") {
      const chunks = text.split(/^#\s+/m).filter((c) => c.trim());
      for (const c of chunks) {
        const nl = c.indexOf("\n");
        items.push({ title: (nl < 0 ? c : c.slice(0, nl)).trim(), body: nl < 0 ? "" : c.slice(nl + 1).trim() });
      }
      if (items.length === 0 && text.trim()) items.push({ title: text.trim().slice(0, 40), body: text.trim() });
    } else if (source === "wxr") {
      const re = /<item>([\s\S]*?)<\/item>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        const title = m[1].match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/)?.[1] ?? "";
        const body = m[1].match(/<content:encoded>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/content:encoded>/)?.[1] ?? "";
        items.push({ title: title.trim(), body: body.replace(/<[^>]+>/g, "").trim() });
      }
    } else {
      try {
        const arr = JSON.parse(text);
        const list = Array.isArray(arr) ? arr : arr.posts ?? [];
        for (const p of list) items.push({ title: String(p.title ?? ""), body: String(p.body ?? p.content ?? "") });
      } catch { /* 不正JSONは0件 */ }
    }
    return items.map((it) => {
      if (!it.title) return { ...it, slug: "", action: "skip" as const, reason: "タイトルが空です" };
      const slug = slugify(it.title);
      const existing = s.posts.find((p) => p.slug === slug);
      if (existing) return { ...it, slug, action: "update" as const, existingId: existing.id };
      if (!it.body) return { ...it, slug, action: "skip" as const, reason: "本文が空です" };
      return { ...it, slug, action: "new" as const };
    });
  };

  const dryRun = () => {
    if (source === "mirai") {
      const data = parseSiteDataJs(raw);
      setMiraiRaw(data);
      if (!data) { setReport([]); s.flash("error", "site-data.js を解析できませんでした。ファイル内容を確認してください"); return; }
      setReport(data.articles.map((a) => {
        const existing = s.posts.find((p) => p.slug === a.id);
        return { title: a.title, slug: a.id, body: "", action: existing ? "update" as const : "new" as const, existingId: existing?.id };
      }));
      s.flash("info", `解析成功: 記事${data.articles.length}件 / カテゴリ${Object.keys(data.categories).length} / 著者${Object.keys(data.authorProfiles).length} / メディア${Object.keys(data.media).length}`);
      return;
    }
    setMiraiRaw(null);
    setReport(parse(raw));
  };

  const applyMirai = (data: RawSiteData) => {
    const prev = { posts: s.posts, terms: s.terms, bylines: s.bylines, media: s.media, cfg: s.siteConfig };
    const terms: Term[] = Object.entries(data.categories).map(([id, name], i) => ({
      id, kind: "category", name, slug: id, parentId: null, order: i, desc: data.categoryDescriptions[id],
    }));
    const bylines: Byline[] = Object.entries(data.authorProfiles).map(([name, p], i) => ({
      id: `b-${slugify(name) || i}`, name, role: p.role, bio: p.bio, hue: i % 8, image: p.image,
    }));
    const media: MediaItem[] = Object.entries(data.media).map(([name, url], i) => ({
      id: `m-${name}`, name, alt: data.articles.find((a) => a.image === url)?.imageAlt ?? "", credit: "Unsplash",
      motif: i % 6, hue: i % 8, createdAt: new Date().toISOString(), dataUrl: url,
    }));
    const mediaIdByUrl = new Map(media.map((m) => [m.dataUrl!, m.id]));
    const authorIdByName = new Map(bylines.map((b) => [b.name, b.id]));
    const posts: Post[] = data.articles.map((a) => ({
      id: a.id, kind: "post", title: a.title, slug: a.id, eyebrow: "",
      excerpt: a.excerpt, body: blocksToMarkdown(a.content),
      featuredId: mediaIdByUrl.get(a.image) ?? null, featured: !!a.featured,
      category: data.categories[a.category] ? a.category : terms[0]?.id ?? "",
      tags: [], collections: [], locale: "ja", translationOf: null,
      bylines: [authorIdByName.get(a.author) ?? bylines[0]?.id ?? "b-team"],
      status: "live", publishedAt: `${a.date.replace(/\./g, "-")}T09:00:00`, scheduledAt: null,
      updatedAt: new Date().toISOString(), views: 0, noindex: false, canonical: "",
    }));
    s.setTerms(terms); s.setBylines(bylines); s.setMedia(media);
    s.setPosts([...prev.posts.filter((p) => p.kind === "page"), ...posts]);
    s.setSiteConfig((c) => ({
      ...c, name: data.site.name, shortName: data.site.shortName, tagline: data.site.tagline,
      copyright: data.site.copyright, nav: data.site.nav, legal: data.site.legal, contact: data.site.contact,
      featuredOrder: data.articles.filter((a) => a.featured).map((a) => a.id),
    }));
    s.log("site-data.js 取込", "import", "mirai", `記事${posts.length}件を同期`);
    s.flash("success", `MIRAI JOURNAL を取り込みました: 記事${posts.length}件・カテゴリ${terms.length}・著者${bylines.length}`, () => {
      s.setPosts(prev.posts); s.setTerms(prev.terms); s.setBylines(prev.bylines); s.setMedia(prev.media); s.setSiteConfig(prev.cfg);
    });
    setReport(null); setMiraiRaw(null); setRaw("");
  };

  const apply = () => {
    if (source === "mirai") { if (miraiRaw) applyMirai(miraiRaw); return; }
    if (!report) return;
    let created = 0, updated = 0;
    for (const it of report) {
      if (it.action === "skip") continue;
      if (it.action === "update" && it.existingId) {
        const prev = s.posts.find((p) => p.id === it.existingId)!;
        s.upsertPost({ ...prev, title: it.title, body: it.body, updatedAt: new Date().toISOString() });
        updated++;
      } else {
        const post: Post = {
          id: uid("a"), kind: "post", title: it.title, slug: it.slug, eyebrow: "",
          excerpt: it.body.slice(0, 80), body: it.body, featuredId: null, featured: false,
          category: s.terms.find((t) => t.kind === "category")?.id ?? "", tags: [], collections: [],
          locale: "ja", translationOf: null, bylines: ["b-team"], status: "draft",
          publishedAt: null, scheduledAt: null, updatedAt: new Date().toISOString(), views: 0, noindex: false, canonical: "",
        };
        s.upsertPost(post);
        created++;
      }
    }
    s.log("インポート適用", "import", source, `新規${created} / 更新${updated}`);
    s.flash("success", `インポート完了: 新規 ${created}件・更新 ${updated}件 (すべて下書き)`);
    setReport(null); setRaw("");
  };

  const exportAll = () => {
    download("kotobuki-export.json", JSON.stringify({ posts: s.posts, terms: s.terms, media: s.media.map(({ dataUrl, ...m }) => m), bylines: s.bylines, siteConfig: s.siteConfig, menus: s.menus }, null, 2), "application/json");
    s.flash("success", "全コンテンツをJSONエクスポートしました");
  };
  const exportWxr = () => {
    const items = s.posts.map((p) => `  <item>\n    <title><![CDATA[${p.title}]]></title>\n    <wp:post_name>${p.slug}</wp:post_name>\n    <content:encoded><![CDATA[${p.body}]]></content:encoded>\n  </item>`).join("\n");
    download("kotobuki-export.wxr.xml", `<?xml version="1.0"?>\n<rss version="2.0" xmlns:wp="http://wordpress.org/export/1.2/">\n<channel>\n${items}\n</channel>\n</rss>`, "application/xml");
    s.flash("success", "WXR形式でエクスポートしました");
  };

  return (
    <div className="screen import-screen">
      <div className="page-head">
        <div>
          <p className="eyebrow">Settings / Import &amp; Export</p>
          <h1>インポート / エクスポート</h1>
          <p className="page-desc">実サイト (Blogsiteproject) の <code>js/site-data.js</code> と双方向同期。書き出したファイルはそのまま差し替えで公開できます。</p>
        </div>
        <div className="page-actions">
          <button className="btn secondary" onClick={exportWxr}><Download size={14} />WXR</button>
          <button className="btn secondary" onClick={() => {
            download("kotobuki-posts.csv", toCsv([["title", "slug", "status", "body"], ...s.posts.map((p) => [p.title, p.slug, p.status, p.body])]), "text/csv");
            s.flash("success", "記事をCSVエクスポートしました");
          }}><Download size={14} />CSV</button>
          <button className="btn secondary" onClick={exportAll}><Download size={14} />JSON一式</button>
          <button className="btn primary" onClick={exportSiteData}><Download size={14} />site-data.js 書出</button>
        </div>
      </div>

      <div className="import-grid">
        <section className="collection import-form">
          <h2><Upload size={15} />インポート</h2>
          <Field label="ソース形式">
            <select value={source} onChange={(e) => { setSource(e.target.value as Source); setReport(null); setMiraiRaw(null); }}>
              <option value="mirai">MIRAI JOURNAL site-data.js (実サイト同期)</option>
              <option value="markdown">Markdown (# 見出しで記事分割)</option>
              <option value="wxr">WordPress WXR (.xml)</option>
              <option value="emdash">EmDash JSON (seed形式)</option>
            </select>
          </Field>
          <div className="import-drop">
            <textarea rows={9} value={raw} onChange={(e) => { setRaw(e.target.value); setReport(null); setMiraiRaw(null); }}
              placeholder={source === "mirai" ? "js/site-data.js の内容を貼り付け、またはファイルから読み込み" : source === "markdown" ? "# 記事タイトル\n本文…\n\n# 次の記事\n本文…" : source === "wxr" ? "<item><title>…</title><content:encoded>…</content:encoded></item>" : '[{"title":"…","body":"…"}]'} />
            <button className="btn secondary sm" onClick={() => fileRef.current?.click()}><FileUp size={13} />ファイルから読み込む</button>
            <input ref={fileRef} type="file" accept={source === "mirai" ? ".js,.txt" : ".md,.xml,.json,.txt"} hidden onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const reader = new FileReader();
              reader.onload = () => { setRaw(String(reader.result)); setReport(null); setMiraiRaw(null); };
              reader.readAsText(f);
              e.target.value = "";
            }} />
          </div>
          <div className="import-actions">
            <button className="btn secondary" disabled={!raw.trim()} onClick={dryRun}><Play size={14} />dry-run 差分レポート</button>
            <button className="btn primary" disabled={!report || report.length === 0 || report.every((r) => r.action === "skip")} onClick={apply}>
              <Check size={14} />{source === "mirai" ? "実サイトから同期 (全置換)" : "適用 (下書きとして取込)"}
            </button>
          </div>
          {source === "mirai" && <p className="modal-note">同期は記事・カテゴリ・著者・メディア・サイト設定をまとめて置き換えます (固定ページは保持・Undo可能)。公開ステータスはすべて live として取り込まれます。</p>}
        </section>

        <section className="collection import-report">
          <h2>差分レポート</h2>
          {!report ? <Empty icon={<Search size={18} />} title="レポートはまだありません" body="ソースを貼り付けて dry-run を実行してください。" /> : (
            <>
              <div className="report-summary">
                <span className="chip ok">新規 {report.filter((r) => r.action === "new").length}</span>
                <span className="chip info">更新 {report.filter((r) => r.action === "update").length}</span>
                <span className="chip warning">スキップ {report.filter((r) => r.action === "skip").length}</span>
                {miraiRaw && <span className="chip">カテゴリ {Object.keys(miraiRaw.categories).length} · 著者 {Object.keys(miraiRaw.authorProfiles).length} · メディア {Object.keys(miraiRaw.media).length}</span>}
              </div>
              <ul className="report-list">
                {report.map((r, i) => (
                  <li key={i} className={r.action}>
                    <span className={`chip ${r.action === "new" ? "ok" : r.action === "update" ? "info" : "warning"}`}>
                      {r.action === "new" ? "新規" : r.action === "update" ? "更新" : "skip"}
                    </span>
                    <span><strong>{r.title || "(無題)"}</strong><em>{r.reason ?? `/${r.slug}`}</em></span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

/* ---------- L: Activity / Audit ---------- */
export function ActivityScreen() {
  const s = useStore();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const types = [...new Set(s.activity.map((a) => a.targetType))];
  const list = s.activity.filter((a) =>
    (!type || a.targetType === type) &&
    (!q.trim() || `${a.action} ${a.detail} ${a.targetId} ${a.who}`.toLocaleLowerCase("ja").includes(q.trim().toLocaleLowerCase("ja"))));
  return (
    <div className="screen activity-screen">
      <div className="page-head">
        <div>
          <p className="eyebrow">Tools / Activity &amp; Audit</p>
          <h1>アクティビティ</h1>
          <p className="page-desc">リビジョン・公開・権限変更の時系列ログ。記事IDでもフィルタできます。</p>
        </div>
      </div>
      <div className="pf-toolbar">
        <label className="pf-search"><Search size={15} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="操作・対象ID・ユーザーで検索 (例: feature)" aria-label="ログ検索" />
        </label>
        <label className="pf-sort">
          <select value={type} onChange={(e) => setType(e.target.value)} aria-label="対象種別">
            <option value="">すべての種別</option>
            {types.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
      </div>
      <div className="collection activity-list">
        {list.length === 0 && <Empty icon={<Activity size={20} />} title="ログがありません" />}
        {list.map((a) => (
          <div key={a.id} className="activity-row">
            <span className={`act-dot t-${a.targetType}`} />
            <div>
              <strong>{a.action}</strong>
              <p>{a.detail}</p>
              <em>{a.who} · {a.targetType}:{a.targetId}</em>
            </div>
            <time title={fmtDate(a.at, true)}>{fmtRelative(a.at)}</time>
            {a.targetType === "post" && s.posts.some((p) => p.id === a.targetId) && (
              <button className="btn mini" onClick={() => s.navigate("editor", undefined, a.targetId)}>開く</button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Lint (§6.3-8) ---------- */
export function LintScreen() {
  const s = useStore();
  const issues = useMemo(() => lintPosts(s.posts, s.media), [s.posts, s.media]);
  const errors = issues.filter((i) => i.level === "error");
  const warnings = issues.filter((i) => i.level === "warning");
  return (
    <div className="screen lint-screen">
      <div className="page-head">
        <div>
          <p className="eyebrow">Tools / SEO &amp; Accessibility</p>
          <h1>SEO / a11y Lint</h1>
          <p className="page-desc">alt未設定・抜粋不足・noindex矛盾などを検出し、Overviewウィジェットにも件数を反映します。</p>
        </div>
        <div className="lint-summary">
          <span className="chip danger"><AlertTriangle size={12} />{errors.length} エラー</span>
          <span className="chip warning"><AlertTriangle size={12} />{warnings.length} 警告</span>
          <span className="chip ok"><Check size={12} />{s.posts.length - new Set(issues.map((i) => i.postId)).size} クリーン</span>
        </div>
      </div>
      <div className="collection">
        {issues.length === 0 ? <Empty icon={<Gauge size={20} />} title="すべてのチェックをパスしました" body="Lighthouse a11y / SEO ≥95 相当の状態です。" /> : (
          <table className="data-table">
            <thead><tr><th>レベル</th><th>記事</th><th>内容</th><th>コード</th><th className="actions-col"><span className="sr-only">操作</span></th></tr></thead>
            <tbody>
              {issues.map((i, idx) => (
                <tr key={idx}>
                  <td><span className={`chip ${i.level === "error" ? "danger" : "warning"}`}>{i.level === "error" ? "エラー" : "警告"}</span></td>
                  <td className="title-cell"><strong>{s.posts.find((p) => p.id === i.postId)?.title ?? i.postId}</strong></td>
                  <td>{i.message}</td>
                  <td><code>{i.code}</code></td>
                  <td className="actions-col"><button className="btn mini" onClick={() => s.navigate("editor", undefined, i.postId)}>修正</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}