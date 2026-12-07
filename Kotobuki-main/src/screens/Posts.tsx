import { useEffect, useMemo, useState } from "react";
import {
  Archive, ArrowDown, ArrowUp, Check, ChevronLeft, Columns3, Download, Eye,
  FileText, Filter, MoreHorizontal, Plus, Search, Settings2, Star, Trash2, X,
} from "lucide-react";
import { mediaResolver, mediaSrc } from "../data";
import { useStore } from "../store";
import type { Post, PostQuery } from "../types";
import { STATUS_LABEL } from "../types";
import { download, fmtDate, fmtNum, renderMarkdown, toCsv } from "../util";
import { Avatar, CollectionPreferences, DeleteConfirmModal, Empty, Menu, Modal, StatusChip } from "../ui";
import { defaultPrefs } from "../store";

const SORTS = [
  { value: "updated:desc", label: "更新日 (新しい順)" },
  { value: "updated:asc", label: "更新日 (古い順)" },
  { value: "date:desc", label: "公開日 (新しい順)" },
  { value: "date:asc", label: "公開日 (古い順)" },
  { value: "views:desc", label: "閲覧数 (多い順)" },
  { value: "title:asc", label: "タイトル (昇順)" },
];

const COLUMN_DEFS = [
  { id: "status", label: "ステータス" }, { id: "category", label: "カテゴリ" }, { id: "byline", label: "著者" },
  { id: "updated", label: "更新日" }, { id: "views", label: "閲覧数" },
];

export function PostsScreen({ kind }: { kind: "post" | "page" }) {
  const s = useStore();
  const p = s.route.params;
  const query: PostQuery = {
    status: p.status ?? "", cat: p.cat ?? "", q: p.q ?? "",
    sort: p.sort ?? "updated:desc", tag: p.tag ?? "", limit: Number(p.limit ?? s.prefs.pageSize ?? 10),
  };
  const selId = p.sel ?? null;
  const [selected, setSelected] = useState<string[]>([]);
  const [viewsOpen, setViewsOpen] = useState(true);
  const [saveOpen, setSaveOpen] = useState(false);
  const [delTarget, setDelTarget] = useState<Post | null>(null);
  const [viewName, setViewName] = useState("");
  const [prefsOpen, setPrefsOpen] = useState(false);

  useEffect(() => { setSelected([]); }, [kind]);

  const categories = s.terms.filter((t) => t.kind === "category").sort((a, b) => a.order - b.order);
  const tags = s.terms.filter((t) => t.kind === "tag");
  const base = s.posts.filter((x) => x.kind === kind);

  const filtered = useMemo(() => {
    const norm = query.q.trim().toLocaleLowerCase("ja");
    const childIds = query.cat ? s.terms.filter((t) => t.parentId === query.cat).map((t) => t.id) : [];
    const list = base.filter((a) => {
      if (query.status ? a.status !== query.status : a.status === "archived") return false;
      if (query.cat && a.category !== query.cat && !childIds.includes(a.category)) return false;
      if (query.tag && !a.tags.includes(query.tag)) return false;
      if (norm && ![a.title, a.excerpt, a.slug, s.bylineNames(a.bylines), ...a.tags].some((v) => v.toLocaleLowerCase("ja").includes(norm))) return false;
      return true;
    });
    const [key, dir] = query.sort.split(":");
    const mul = dir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      if (key === "views") return (a.views - b.views) * mul;
      if (key === "title") return a.title.localeCompare(b.title, "ja") * mul;
      if (key === "date") return (a.publishedAt ?? a.updatedAt).localeCompare(b.publishedAt ?? b.updatedAt) * mul;
      return a.updatedAt.localeCompare(b.updatedAt) * mul;
    });
  }, [base, query, s]);

  const rows = filtered.slice(0, query.limit);
  const selPost = selId ? s.posts.find((x) => x.id === selId) ?? null : null;
  const allChecked = rows.length > 0 && rows.every((r) => selected.includes(r.id));
  const cols = s.prefs.columns.filter((c) => COLUMN_DEFS.some((d) => d.id === c) && (c !== "category" || kind === "post"));
  const pageSize = s.prefs.pageSize ?? 10;
  const wrap = !!s.prefs.wrapLines;

  const setQ = (partial: Partial<Record<string, string>>) => s.setParams(partial as Record<string, string>);
  const toggleSort = (key: string) => {
    const [cur, dir] = query.sort.split(":");
    setQ({ sort: `${key}:${cur === key && dir === "desc" ? "asc" : "desc"}` });
  };
  const SortHead = ({ k, children }: { k: string; children: React.ReactNode }) => (
    <button className={`th-sort ${query.sort.startsWith(k) ? "on" : ""}`} onClick={() => toggleSort(k)}>
      {children}{query.sort.startsWith(k) ? (query.sort.endsWith("asc") ? <ArrowUp size={11} /> : <ArrowDown size={11} />) : null}
    </button>
  );

  const exportCsv = (list: Post[]) => {
    download(`kotobuki-${kind}s.csv`, toCsv([
      ["id", "title", "slug", "status", "category", "bylines", "locale", "updated", "views"],
      ...list.map((a) => [a.id, a.title, a.slug, STATUS_LABEL[a.status], s.termName(a.category), s.bylineNames(a.bylines), a.locale, a.updatedAt, String(a.views)]),
    ]), "text/csv");
    s.flash("success", `${list.length}件をCSVエクスポートしました`);
  };

  const activeFilters = [
    query.status && { key: "status", label: "ステータス", value: query.status, options: Object.entries(STATUS_LABEL).map(([v, l]) => ({ value: v, label: l })) },
    query.cat && { key: "cat", label: "カテゴリ", value: query.cat, options: categories.map((c) => ({ value: c.id, label: c.parentId ? `— ${c.name}` : c.name })) },
    query.tag && { key: "tag", label: "タグ", value: query.tag, options: tags.map((t) => ({ value: t.name, label: t.name })) },
  ].filter(Boolean) as { key: string; label: string; value: string; options: { value: string; label: string }[] }[];

  return (
    <div className={`screen posts-screen ${viewsOpen ? "with-views" : ""} ${selPost ? "with-detail" : ""}`}>
      {/* 左: Saved Views (§6.2-B) */}
      <aside className={`views-pane ${viewsOpen ? "open" : ""}`}>
        <header>
          <strong><Star size={13} /> Saved Views</strong>
          <button className="icon-btn sm" onClick={() => setViewsOpen(false)} aria-label="ビューパネルを閉じる"><ChevronLeft size={15} /></button>
        </header>
        <button className="btn secondary sm save-view" onClick={() => { setViewName(""); setSaveOpen(true); }}><Plus size={13} />現在の条件を保存</button>
        <ul>
          {s.savedViews.map((v) => (
            <li key={v.id} className={JSON.stringify(v.query) === JSON.stringify({ ...query, limit: v.query.limit }) ? "active" : ""}>
              <button className={`view-star ${v.favorite ? "on" : ""}`} aria-label="お気に入り切替"
                onClick={() => s.setSavedViews((vs) => vs.map((x) => x.id === v.id ? { ...x, favorite: !x.favorite } : x))}>
                <Star size={13} fill={v.favorite ? "currentColor" : "none"} />
              </button>
              <button className="view-apply" onClick={() => {
                s.setParams({ status: v.query.status, cat: v.query.cat, q: v.query.q, sort: v.query.sort, tag: v.query.tag, limit: String(v.query.limit), sel: "" });
                s.flash("info", `ビュー「${v.name}」を適用しました`);
              }}>
                <strong>{v.name}</strong>
                <em>{[v.query.status && STATUS_LABEL[v.query.status as keyof typeof STATUS_LABEL], v.query.cat && s.termName(v.query.cat), v.query.tag && `#${v.query.tag}`, v.query.q && `「${v.query.q}」`].filter(Boolean).join(" · ") || "すべての記事"}</em>
              </button>
              <button className="icon-btn sm view-del" aria-label="ビューを削除"
                onClick={() => { const prev = s.savedViews; s.setSavedViews((vs) => vs.filter((x) => x.id !== v.id)); s.flash("info", `ビュー「${v.name}」を削除しました`, () => s.setSavedViews(prev)); }}>
                <Trash2 size={13} />
              </button>
            </li>
          ))}
        </ul>
        <p className="views-hint">フィルタ・ソート・件数はURLに同期され、そのまま共有できます。</p>
      </aside>

      {/* 中: テーブル */}
      <div className="posts-main">
        <div className="page-head">
          <div>
            <p className="eyebrow">Content / {kind === "post" ? "Posts" : "Pages"}</p>
            <h1>{kind === "post" ? "記事" : "ページ"} <span className="head-count">{filtered.length}</span></h1>
          </div>
          <div className="page-actions">
            {!viewsOpen && <button className="btn ghost sm" onClick={() => setViewsOpen(true)}><Star size={14} />ビュー</button>}
            <button className="btn primary" disabled={!s.canEdit} onClick={() => s.navigate("editor", kind === "page" ? { kind: "page" } : undefined, "new")}><Plus size={15} />{kind === "post" ? "新しい記事" : "新しいページ"}</button>
          </div>
        </div>

        <div className="collection">
          {/* Property Filter + Collection preferences */}
          <div className="pf-toolbar">
            <label className="pf-search">
              <Search size={15} />
              <input value={query.q} onChange={(e) => setQ({ q: e.target.value })} placeholder={`${kind === "post" ? "記事" : "ページ"}を検索 (タイトル・抜粋・著者・タグ)`} aria-label="全文検索" />
              {query.q && <button className="icon-btn sm" onClick={() => setQ({ q: "" })} aria-label="検索をクリア"><X size={13} /></button>}
            </label>
            <Menu
              trigger={<button className="btn secondary sm"><Filter size={14} />フィルタ追加</button>}
              items={[
                { label: "ステータス", onClick: () => setQ({ status: "live" }) },
                { label: "カテゴリ", onClick: () => setQ({ cat: categories[0]?.id ?? "" }) },
                { label: "タグ", onClick: () => setQ({ tag: tags[0]?.name ?? "" }) },
              ]} />
            <div className="pf-right">
              <label className="pf-sort">
                <select value={query.sort} onChange={(e) => setQ({ sort: e.target.value })} aria-label="ソート">
                  {SORTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>
              <button className="icon-btn" title="表示設定 (件数・列・密度・折返し)" aria-label="表示設定" onClick={() => setPrefsOpen(true)}><Settings2 size={16} /></button>
            </div>
          </div>
          {activeFilters.length > 0 && (
            <div className="pf-chips" aria-label="適用中のフィルタ">
              {activeFilters.map((f) => (
                <span key={f.key} className="pf-chip">
                  <em>{f.label}:</em>
                  <select value={f.value} onChange={(e) => setQ({ [f.key]: e.target.value })} aria-label={`${f.label}フィルタ`}>
                    {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  <button onClick={() => setQ({ [f.key]: "" })} aria-label={`${f.label}フィルタを解除`}><X size={12} /></button>
                </span>
              ))}
              <button className="pf-clear" onClick={() => s.setParams({ status: "", cat: "", tag: "", q: "" })}>すべてクリア</button>
            </div>
          )}

          {/* 選択時コマンドバー (Azure系語法) */}
          {selected.length > 0 && (
            <div className="command-bar" role="toolbar" aria-label="選択項目の操作">
              <strong>{selected.length}件を選択</strong>
              <button className="btn mini" onClick={() => { s.changeStatus(selected, "live"); setSelected([]); }}><Check size={13} />公開</button>
              <button className="btn mini" onClick={() => { s.changeStatus(selected, "in_review"); setSelected([]); }}><Star size={13} />レビューへ</button>
              <button className="btn mini" onClick={() => exportCsv(rows.filter((r) => selected.includes(r.id)))}><Download size={13} />エクスポート</button>
              <button className="btn mini danger" onClick={() => { s.changeStatus(selected, "archived"); setSelected([]); }}><Archive size={13} />アーカイブ</button>
              <button className="icon-btn sm" onClick={() => setSelected([])} aria-label="選択解除"><X size={14} /></button>
            </div>
          )}

          <div className="table-wrap">
            <table className={`data-table ${wrap ? "wrap" : ""} ${s.prefs.stripedRows ? "striped" : ""}`}>
              <thead>
                <tr>
                  <th className="check-col"><input type="checkbox" aria-label="すべて選択" checked={allChecked}
                    onChange={(e) => setSelected(e.target.checked ? rows.map((r) => r.id) : [])} /></th>
                  <th><SortHead k="title">タイトル</SortHead></th>
                  {cols.map((c) => c === "status" ? <th key={c}><SortHead k="updated">ステータス</SortHead></th>
                    : c === "category" ? <th key={c}>カテゴリ</th>
                    : c === "byline" ? <th key={c}>著者</th>
                    : c === "updated" ? <th key={c}><SortHead k="updated">更新日</SortHead></th>
                    : <th key={c} className="num"><SortHead k="views">閲覧数</SortHead></th>)}
                  <th className="actions-col"><span className="sr-only">操作</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id} className={`${selected.includes(a.id) ? "selected" : ""} ${selId === a.id ? "focused" : ""}`}
                    onClick={() => setQ({ sel: selId === a.id ? "" : a.id })}>
                    <td className="check-col" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label={`${a.title}を選択`} checked={selected.includes(a.id)}
                        onChange={() => setSelected((cur) => cur.includes(a.id) ? cur.filter((x) => x !== a.id) : [...cur, a.id])} />
                    </td>
                    <td className="title-cell">
                      <button className="title-link" onClick={(e) => { e.stopPropagation(); s.navigate("editor", undefined, a.id); }}>{a.title}</button>
                      <span className="slug">/{a.slug} <em className={`locale-tag ${a.locale}`}>{a.locale}</em></span>
                    </td>
                    {cols.map((c) => {
                      if (c === "status") return <td key={c}><StatusChip status={a.status} small /></td>;
                      if (c === "category") return <td key={c}><span className="cat-label">{s.termName(a.category)}</span></td>;
                      if (c === "byline") {
                        const by = s.bylines.find((b) => b.id === a.bylines[0]);
                        return <td key={c}><span className="byline-cell"><Avatar name={by?.name ?? "?"} hue={by?.hue ?? 0} size={22} />{s.bylineNames(a.bylines)}</span></td>;
                      }
                      if (c === "updated") return <td key={c} className="date-cell">{fmtDate(a.updatedAt)}</td>;
                      return <td key={c} className="num date-cell">{a.views ? fmtNum(a.views) : "—"}</td>;
                    })}
                    <td className="actions-col" onClick={(e) => e.stopPropagation()}>
                      <Menu
                        trigger={<button className="icon-btn sm" aria-label={`${a.title}の操作`}><MoreHorizontal size={15} /></button>}
                        items={[
                          { label: "編集", icon: <FileText size={13} />, onClick: () => s.navigate("editor", undefined, a.id) },
                          { label: "読者面でプレビュー", icon: <Eye size={13} />, onClick: () => s.openReader({ mode: "article", postId: a.id }) },
                          { label: "複製", icon: <Columns3 size={13} />, onClick: () => { const copy = { ...a, id: `a-${Math.random().toString(36).slice(2, 8)}`, title: `${a.title} (コピー)`, slug: `${a.slug}-copy`, status: "draft" as const, featured: false, publishedAt: null, views: 0, updatedAt: new Date().toISOString() }; s.upsertPost(copy, "複製"); s.flash("success", "複製を下書きとして作成しました"); } },
                          { label: a.status === "live" ? "アーカイブ" : "公開", icon: a.status === "live" ? <Archive size={13} /> : <Check size={13} />, onClick: () => s.changeStatus([a.id], a.status === "live" ? "archived" : "live") },
                          { label: "削除", icon: <Trash2 size={13} />, danger: true, onClick: () => setDelTarget(a) },
                        ]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && (
              <Empty icon={<Search size={20} />} title="一致する記事がありません"
                body="検索条件を変更するか、フィルタをクリアしてください。"
                action={<button className="btn secondary sm" onClick={() => s.setParams({ status: "", cat: "", tag: "", q: "" })}>フィルタをクリア</button>} />
            )}
          </div>
          <div className="table-foot">
            <span>{filtered.length}件中 {rows.length}件を表示</span>
            {filtered.length > rows.length && (
              <button className="btn secondary sm" onClick={() => setQ({ limit: String(query.limit + 10) })}>もっと読み込む (+10)</button>
            )}
            <label className="page-size">表示件数
              <select value={query.limit} onChange={(e) => setQ({ limit: e.target.value })}>
                {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>
        </div>
      </div>

      {/* 右: 詳細split (選択時のみ 440px) */}
      {selPost && <div className="pane-scrim" onClick={() => setQ({ sel: "" })} />}
      {selPost && <DetailPane post={selPost} onClose={() => setQ({ sel: "" })} />}

      {saveOpen && (
        <Modal title="現在の条件をビューとして保存" onClose={() => setSaveOpen(false)}
          footer={<>
            <button className="btn secondary" onClick={() => setSaveOpen(false)}>キャンセル</button>
            <button className="btn primary" disabled={!viewName.trim()} onClick={() => {
              s.setSavedViews((vs) => [...vs, { id: `sv-${Math.random().toString(36).slice(2, 7)}`, name: viewName.trim(), query, favorite: false }]);
              setSaveOpen(false); s.flash("success", `ビュー「${viewName.trim()}」を保存しました`);
            }}>保存</button>
          </>}>
          <label className="field"><span className="field-name">ビュー名</span>
            <input autoFocus value={viewName} onChange={(e) => setViewName(e.target.value)} placeholder="例: 秋特集のレビュー待ち" /></label>
          <p className="modal-note">保存される条件: {activeFilters.map((f) => `${f.label}=${f.options.find((o) => o.value === f.value)?.label}`).join(" / ") || "なし"} · {SORTS.find((x) => x.value === query.sort)?.label}</p>
        </Modal>
      )}
      {prefsOpen && (
        <CollectionPreferences
          columnDefs={COLUMN_DEFS.filter((d) => d.id !== "category" || kind === "post")}
          value={{ pageSize, wrapLines: wrap, striped: !!s.prefs.stripedRows, density: s.prefs.density, columns: cols }}
          pageSizes={[10, 25, 50, 100]}
          onConfirm={(v) => { s.setPrefs({ pageSize: v.pageSize, wrapLines: v.wrapLines, stripedRows: v.striped, density: v.density, columns: v.columns }); s.setParams({ limit: "" }); s.flash("success", "表示設定を保存しました"); }}
          onReset={() => { s.setPrefs({ pageSize: 10, wrapLines: false, stripedRows: false, density: defaultPrefs.density, columns: defaultPrefs.columns }); s.setParams({ limit: "" }); }}
          onClose={() => setPrefsOpen(false)} />
      )}
      {delTarget && <DeleteConfirmModal name={delTarget.title || "無題の記事"} onCancel={() => setDelTarget(null)} onConfirm={() => { s.deletePost(delTarget.id); setDelTarget(null); }} />}
    </div>
  );
}

function DetailPane({ post, onClose }: { post: Post; onClose: () => void }) {
  const s = useStore();
  const media = s.media.find((m) => m.id === post.featuredId);
  return (
    <aside className="detail-pane" aria-label="記事詳細">
      <header>
        <strong>詳細プレビュー</strong>
        <button className="icon-btn" onClick={onClose} aria-label="詳細を閉じる"><X size={16} /></button>
      </header>
      <div className="detail-scroll">
        {media && <img className="detail-media" src={mediaSrc(media)} alt={media.alt || post.title} />}
        <div className="detail-title">
          <StatusChip status={post.status} />
          <h2>{post.title}</h2>
          <span className="slug">/{post.slug}</span>
        </div>
        <dl className="detail-meta">
          <div><dt>カテゴリ</dt><dd>{s.termName(post.category)}</dd></div>
          <div><dt>著者</dt><dd>{s.bylineNames(post.bylines)}</dd></div>
          <div><dt>ロケール</dt><dd>{post.locale}{post.translationOf && " (翻訳)"}</dd></div>
          <div><dt>タグ</dt><dd>{post.tags.map((t) => `#${t}`).join(" ") || "—"}</dd></div>
          <div><dt>公開日</dt><dd>{fmtDate(post.publishedAt, true)}</dd></div>
          {post.scheduledAt && <div><dt>予約</dt><dd>{fmtDate(post.scheduledAt, true)}</dd></div>}
          <div><dt>更新日</dt><dd>{fmtDate(post.updatedAt, true)}</dd></div>
          <div><dt>閲覧数</dt><dd>{fmtNum(post.views)}</dd></div>
        </dl>
        {post.excerpt && <p className="detail-excerpt">{post.excerpt}</p>}
        <div className="detail-body pc-prose" dangerouslySetInnerHTML={{ __html: post.sanitizedHtml ?? renderMarkdown(post.body, mediaResolver(s.media)) }} />
      </div>
      <footer className="detail-actions">
        <button className="btn primary sm" onClick={() => s.navigate("editor", undefined, post.id)}><FileText size={13} />編集</button>
        <button className="btn secondary sm" onClick={() => s.openReader({ mode: "article", postId: post.id })}><Eye size={13} />読者面</button>
        {post.status !== "live" && <button className="btn secondary sm" onClick={() => s.changeStatus([post.id], "live")}><Check size={13} />公開</button>}
      </footer>
    </aside>
  );
}