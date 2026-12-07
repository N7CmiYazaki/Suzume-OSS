import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive, ArrowLeft, ArrowRight, CalendarClock, Check, ChevronDown, ChevronLeft,
  Code2, Eye, FileText, History, Image, List, ListOrdered, MoreHorizontal,
  PanelLeft, Quote, RefreshCw, Send, Sparkles, Trash2, Type, Upload, X,
} from "lucide-react";
import { api } from "../api/client";
import { mediaSrc } from "../data";
import { useStore } from "../store";
import type { Locale, MediaItem, Post, PostStatus } from "../types";
import { STATUS_LABEL } from "../types";
import { diffLines, fmtDate, lintPosts, outlineOf, readingTime, slugify, uid } from "../util";
import { Avatar, DeleteConfirmModal, Field, Menu, Modal, StatusChip, Toggle } from "../ui";

export function Editor() {
  const s = useStore();
  const existing = s.route.postId && s.route.postId !== "new" ? s.posts.find((p) => p.id === s.route.postId) ?? null : null;
  const [draft, setDraft] = useState<Post>(() => existing ?? {
    id: uid("a"), kind: s.route.screen === "editor" && s.route.params.kind === "page" ? "page" : "post",
    title: "", slug: "", eyebrow: "", excerpt: "", body: "", featuredId: null,
    category: s.terms.find((t) => t.kind === "category")?.id ?? "", tags: [], collections: [],
    locale: s.prefs.locale, translationOf: null, bylines: ["b-team"], status: "draft", featured: false,
    publishedAt: null, scheduledAt: null, updatedAt: new Date().toISOString(), views: 0, noindex: false, canonical: "",
  });
  const [savedId, setSavedId] = useState<string | null>(existing?.id ?? null);
  const [slugTouched, setSlugTouched] = useState(!!existing?.slug);
  const [outlineOpen, setOutlineOpen] = useState(true);
  const [metaOpen, setMetaOpen] = useState(() => window.innerWidth >= 1280);
  const [delOpen, setDelOpen] = useState(false);
  const [revOpen, setRevOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaMode, setMediaMode] = useState<"featured" | "insert">("featured");
  const [schedOpen, setSchedOpen] = useState(false);
  const [schedAt, setSchedAt] = useState(existing?.scheduledAt?.slice(0, 16) ?? "2026-11-20T07:00");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [lastSaved, setLastSaved] = useState<string | null>(existing?.updatedAt ?? null);
  const [tagInput, setTagInput] = useState("");
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const autoTimer = useRef<number | null>(null);

  const patch = (partial: Partial<Post>) => setDraft((d) => ({ ...d, ...partial }));
  const outline = useMemo(() => outlineOf(draft.body), [draft.body]);
  const issues = useMemo(() => lintPosts([{ ...draft, id: savedId ?? draft.id }], s.media), [draft, savedId, s.media]);
  const revisions = s.revisions.filter((r) => r.postId === (savedId ?? draft.id));

  const buildPost = useCallback((): Post => ({
    ...draft,
    id: savedId ?? draft.id,
    slug: draft.slug.trim() || slugify(draft.title),
    updatedAt: new Date().toISOString(),
  }), [draft, savedId]);

  const save = useCallback(async (silent = false, note = "保存") => {
    if (!draft.title.trim()) { if (!silent) s.flash("error", "タイトルを入力してください"); return null; }
    const post = buildPost();
    // 仕様書 §6: 本文は Rust API でサニタイズ (デモモードはローカルレンダリング)
    if (s.auth?.mode === "api") {
      const rendered = await api.render({ content: post.body });
      if (rendered.ok) post.sanitizedHtml = rendered.data.html;
    }
    s.upsertPost(post, savedId ? undefined : "記事作成");
    s.saveRevision(post.id, post.title, post.body, silent ? "自動保存" : note, silent);
    setSavedId(post.id);
    setLastSaved(post.updatedAt);
    setSaveState("saved");
    if (!silent) s.flash("success", "下書きを保存しました");
    if (!savedId) {
      window.history.replaceState(null, "", `#/console/${s.prefs.locale}/posts/${post.id}/edit`);
    }
    return post;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, savedId, buildPost, s.auth?.mode]);

  /* 自動保存 (draft revision §6.4) */
  useEffect(() => {
    if (!savedId || !draft.title.trim()) return;
    setSaveState("saving");
    if (autoTimer.current) clearTimeout(autoTimer.current);
    autoTimer.current = window.setTimeout(() => { void save(true); }, 1400);
    return () => { if (autoTimer.current) clearTimeout(autoTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.title, draft.body, draft.excerpt, draft.eyebrow]);

  /* ⌘S */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); void save(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  const publish = async (status: PostStatus) => {
    const post = await save(true, status === "live" ? "公開" : STATUS_LABEL[status]);
    if (!post) return;
    const next = { ...post, status, publishedAt: status === "live" ? new Date().toISOString() : post.publishedAt };
    s.upsertPost(next);
    setDraft(next);
    s.changeStatus([post.id], status);
  };

  const insert = (text: string) => {
    const el = bodyRef.current;
    if (!el) { patch({ body: draft.body + text }); return; }
    const start = el.selectionStart, end = el.selectionEnd;
    const next = draft.body.slice(0, start) + text + draft.body.slice(end);
    patch({ body: next });
    requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = start + text.length; });
  };

  const mediaFileRef = useRef<HTMLInputElement>(null);
  /* ローカル画像をメディアに追加し、そのままアイキャッチ設定 / 本文挿入する。
     長辺1600pxへ縮小してから data URL 化する (原寸だと D1 と site-data.js が肥大化するため) */
  const uploadLocalImage = (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = document.createElement("img");
      img.onload = () => {
        const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const m: MediaItem = {
          id: uid("m"), name: f.name.replace(/\.[^.]+$/, ""), alt: "", credit: "",
          motif: Math.floor(Math.random() * 6), hue: Math.floor(Math.random() * 8),
          createdAt: new Date().toISOString(),
          dataUrl: canvas.toDataURL(f.type === "image/png" ? "image/png" : "image/jpeg", 0.85),
        };
        s.setMedia((ms) => [m, ...ms]);
        if (mediaMode === "featured") patch({ featuredId: m.id });
        else insert(`\n![${m.name}](/media/${m.id}/${m.name}.webp)\n`);
        setMediaOpen(false);
        s.log("アップロード", "media", m.id, m.name);
        s.flash("success", `「${m.name}」をアップロードしました`);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(f);
  };

  const readOnly = !s.canEdit;
  const categories = s.terms.filter((t) => t.kind === "category");
  const collections = s.terms.filter((t) => t.kind === "collection");
  const featured = s.media.find((m) => m.id === draft.featuredId);
  const rt = readingTime(draft.body);

  return (
    <div className="screen editor-screen">
      {/* command bar (§6.4) */}
      <div className="editor-commandbar">
        <button className="icon-btn" onClick={() => s.navigate("posts")} aria-label="一覧に戻る"><ArrowLeft size={17} /></button>
        <StatusChip status={draft.status} />
        {draft.status === "live" && <span className="live-hint" title="公開中の記事の変更は下書きリビジョンにのみ反映されます">変更は下書きに反映</span>}
        <span className="cb-sep" />
        <button className="btn ghost sm" onClick={async () => { const p = await save(true); if (p) { s.setDrawerPostId(p.id); s.setPrefs({ drawerOpen: true, drawerTab: "preview" }); } }}><Eye size={14} />プレビュー</button>
        <button className="btn ghost sm" onClick={() => setRevOpen(true)} disabled={!savedId}><History size={14} />リビジョン{revisions.length > 0 && <b>{revisions.length}</b>}</button>
        <Menu
          trigger={<button className="icon-btn" aria-label="その他の操作"><MoreHorizontal size={16} /></button>}
          items={[
            { label: "複製を作成", icon: <FileText size={13} />, disabled: !savedId, onClick: () => { const copy = { ...buildPost(), id: uid("a"), title: `${draft.title} (コピー)`, slug: `${draft.slug}-copy`, status: "draft" as const, featured: false, publishedAt: null, views: 0 }; s.upsertPost(copy, "複製"); s.navigate("editor", undefined, copy.id); } },
            { label: "アーカイブ", icon: <Archive size={13} />, disabled: !savedId, onClick: () => { save(true); s.changeStatus([draft.id], "archived"); patch({ status: "archived" }); } },
            { label: "削除", icon: <Trash2 size={13} />, danger: true, disabled: !savedId, onClick: () => setDelOpen(true) },
          ]} />
        <span className={`pipeline-chip ${s.auth?.mode === "api" ? "api" : "demo"}`} title={s.auth?.mode === "api" ? "本文は Heroku Rust API (ammonia) でサニタイズ済み" : "API未接続: ローカルレンダリング"}>
          {s.auth?.mode === "api" ? "Rust API sanitized" : "local render (offline)"}
        </span>
        <span className="cb-spacer" />
        <button className="btn ghost sm meta-toggle" onClick={() => setMetaOpen((v) => !v)} aria-pressed={metaOpen}>
          <Type size={14} />設定パネル
        </button>
        <span className={`save-state ${saveState}`}>
          {saveState === "saving" ? "自動保存中…" : lastSaved ? `保存済み ${fmtDate(lastSaved, true)}` : "未保存"}
        </span>
        <button className="btn secondary sm" disabled={readOnly} onClick={() => void save(false)}>下書き保存</button>
        <div className="sched-wrap">
          <button className="btn secondary sm" onClick={() => setSchedOpen((v) => !v)}><CalendarClock size={14} />予約<ChevronDown size={12} /></button>
          {schedOpen && (
            <div className="sched-pop">
              <label className="field"><span className="field-name">公開日時</span>
                <input type="datetime-local" value={schedAt} onChange={(e) => setSchedAt(e.target.value)} /></label>
              <button className="btn primary sm" onClick={async () => {
                const post = await save(true, "予約");
                if (!post) return;
                const next = { ...post, status: "scheduled" as const, scheduledAt: new Date(schedAt).toISOString() };
                s.upsertPost(next); setDraft(next); setSchedOpen(false);
                s.log("予約設定", "post", post.id, `${fmtDate(next.scheduledAt, true)} に公開予約`);
                s.flash("success", `${fmtDate(next.scheduledAt, true)} に公開を予約しました`);
              }}>予約を確定</button>
            </div>
          )}
        </div>
        <Menu
          align="right"
          trigger={<button className="btn primary sm"><Send size={14} />公開<ChevronDown size={12} /></button>}
          items={[
            { label: "今すぐ公開", icon: <Check size={13} />, onClick: () => publish("live") },
            { label: "レビューに回す", icon: <ArrowRight size={13} />, onClick: () => publish("in_review") },
            { label: "承認済みにする", icon: <Check size={13} />, onClick: () => publish("approved") },
          ]} />
      </div>

      <div className={`editor-grid ${outlineOpen ? "" : "no-outline"} ${metaOpen ? "meta-open" : ""}`}>
        {/* 左rail: アウトライン */}
        <aside className="outline-rail">
          <header>
            <strong>アウトライン</strong>
            <button className="icon-btn sm" onClick={() => setOutlineOpen(false)} aria-label="アウトラインを畳む"><ChevronLeft size={14} /></button>
          </header>
          {outline.length === 0 && <p className="rail-hint">## 見出し を書くとここに階層が表示されます</p>}
          <ul>
            {outline.map((h, i) => (
              <li key={i} style={{ paddingLeft: (h.level - 1) * 12 }}>
                <button onClick={() => {
                  const el = bodyRef.current;
                  if (!el) return;
                  const idx = draft.body.indexOf(`${"#".repeat(h.level)} ${h.text}`);
                  el.focus(); el.selectionStart = el.selectionEnd = idx;
                  el.scrollTop = Math.max(0, (idx / Math.max(draft.body.length, 1)) * el.scrollHeight - 80);
                }}>{h.text}</button>
              </li>
            ))}
          </ul>
          <div className="rail-stats">
            <span>{draft.body.replace(/\s/g, "").length} 文字</span>
            <span>約{rt}分</span>
            <span>{outline.length} 見出し</span>
          </div>
        </aside>
        {!outlineOpen && (
          <button className="outline-reopen" onClick={() => setOutlineOpen(true)} aria-label="アウトラインを開く"><PanelLeft size={15} /></button>
        )}

        {/* 中央キャンバス (最大760px) */}
        <div className="editor-canvas">
          <input className="title-input" value={draft.title} placeholder="記事タイトル" readOnly={readOnly}
            onChange={(e) => { patch({ title: e.target.value, slug: slugTouched ? draft.slug : slugify(e.target.value) }); }} />
          <div className="slug-row">
            <span>slug</span>
            <input value={draft.slug} onChange={(e) => { setSlugTouched(true); patch({ slug: e.target.value }); }} placeholder="auto-generated-slug" aria-label="スラッグ" />
            <button className="icon-btn sm" title="タイトルから再生成" onClick={() => { setSlugTouched(false); patch({ slug: slugify(draft.title) }); }}><RefreshCw size={13} /></button>
            <em>/{draft.locale}/blog/{s.terms.find((t) => t.id === draft.category)?.slug ?? "post"}/{draft.slug || "…"}/</em>
          </div>
          <div className="block-toolbar" role="toolbar" aria-label="ブロック挿入">
            <button title="見出し H2" onClick={() => insert("\n## 見出し\n")}><Type size={14} />H2</button>
            <button title="見出し H3" onClick={() => insert("\n### 小見出し\n")}><Type size={13} />H3</button>
            <button title="引用" onClick={() => insert("\n> 引用文\n")}><Quote size={14} /></button>
            <button title="箇条書き" onClick={() => insert("\n- 項目\n- 項目\n")}><List size={14} /></button>
            <button title="番号付きリスト" onClick={() => insert("\n1. 項目\n2. 項目\n")}><ListOrdered size={14} /></button>
            <button title="コードブロック" onClick={() => insert("\n```\ncode\n```\n")}><Code2 size={14} /></button>
            <button title="画像 (メディアから挿入)" onClick={() => { setMediaMode("insert"); setMediaOpen(true); }}><Image size={14} /></button>
            <button title="補足ボックス" onClick={() => insert("\n:::notice\n補足テキスト\n:::\n")}><Sparkles size={14} /></button>
            <span className="toolbar-hint">Markdown · ブロックは読者面カードスロットに対応</span>
          </div>
          <textarea ref={bodyRef} className="body-input" value={draft.body} readOnly={readOnly}
            onChange={(e) => patch({ body: e.target.value })}
            placeholder={"ここから書きはじめましょう…\n\n## 見出し\n本文段落\n\n> 引用\n\n:::notice\n補足ボックス\n:::"} />
        </div>

        {/* 右rail: カードスロットと1:1対応 (§6.4) */}
        <aside className="meta-rail">
          <button className="btn ghost sm meta-close" onClick={() => setMetaOpen(false)}><X size={14} />設定を閉じる</button>
          <section>
            <h3>公開設定</h3>
            <Field label="ロケール">
              <select value={draft.locale} onChange={(e) => patch({ locale: e.target.value as Locale })}>
                <option value="ja">ja — 日本語</option><option value="en">en — English</option>
              </select>
            </Field>
            <Field label="翻訳元 (translation_of)">
              <select value={draft.translationOf ?? ""} onChange={(e) => patch({ translationOf: e.target.value || null })}>
                <option value="">なし (オリジナル)</option>
                {s.posts.filter((p) => p.locale !== draft.locale && p.kind === "post").map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </Field>
            <div className="toggle-row">
              <span>特集 (featured)<em>トップのヒーロー / 今週の特集に配置</em></span>
              <Toggle checked={draft.featured} onChange={(v) => patch({ featured: v })} label="特集に配置" />
            </div>
          </section>
          <section>
            <h3>分類 <em>→ eyebrow / カテゴリチップ</em></h3>
            <Field label="Eyebrow" hint="カード上部の小見出し">
              <input value={draft.eyebrow} onChange={(e) => patch({ eyebrow: e.target.value })} placeholder="例: 暮らしのヒント" />
            </Field>
            <Field label="カテゴリ">
              <select value={draft.category} onChange={(e) => patch({ category: e.target.value })}>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.parentId ? "— " : ""}{c.name}</option>)}
              </select>
            </Field>
            <Field label="タグ" hint="Enterで追加">
              <div className="tag-editor">
                {draft.tags.map((t) => (
                  <span key={t} className="tag-chip">#{t}<button onClick={() => patch({ tags: draft.tags.filter((x) => x !== t) })} aria-label={`${t}を削除`}><X size={11} /></button></span>
                ))}
                <input value={tagInput} onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && tagInput.trim()) {
                      e.preventDefault();
                      if (!draft.tags.includes(tagInput.trim())) patch({ tags: [...draft.tags, tagInput.trim()] });
                      setTagInput("");
                    }
                  }} placeholder="タグを追加" />
              </div>
            </Field>
            <Field label="コレクション (特集)">
              <div className="check-list">
                {collections.map((c) => (
                  <label key={c.id}><input type="checkbox" checked={draft.collections.includes(c.id)}
                    onChange={() => patch({ collections: draft.collections.includes(c.id) ? draft.collections.filter((x) => x !== c.id) : [...draft.collections, c.id] })} />{c.name}</label>
                ))}
              </div>
            </Field>
          </section>
          <section>
            <h3>アイキャッチ <em>→ 16:9 メディア</em></h3>
            <button className={`featured-picker ${featured ? "has" : ""}`} onClick={() => { setMediaMode("featured"); setMediaOpen(true); }}>
              {featured ? <img src={mediaSrc(featured)} alt={featured.alt || "アイキャッチ"} /> : <span><Image size={18} />画像を選択 (16:9)</span>}
            </button>
            {featured && (
              <div className="featured-meta">
                <span>{featured.name} {!featured.alt && <em className="warn">alt未設定</em>}</span>
                <button className="text-btn" onClick={() => patch({ featuredId: null })}>解除</button>
              </div>
            )}
          </section>
          <section>
            <h3>抜粋 <em>→ カード抜粋 / OG</em></h3>
            <textarea rows={3} value={draft.excerpt} onChange={(e) => patch({ excerpt: e.target.value })} placeholder="1〜2行で記事を紹介 (カードに表示されます)" />
            <span className={`char-count ${draft.excerpt.length > 120 ? "warn" : ""}`}>{draft.excerpt.length}/120</span>
          </section>
          <section>
            <h3>バイライン <em>→ メタ欄 (順序)</em></h3>
            <ul className="byline-order">
              {draft.bylines.map((id, i) => {
                const b = s.bylines.find((x) => x.id === id);
                return (
                  <li key={id}>
                    <Avatar name={b?.name ?? "?"} hue={b?.hue ?? 0} size={24} />
                    <span>{b?.name}</span>
                    <span className="row-btns">
                      <button className="icon-btn sm" disabled={i === 0} aria-label="上へ" onClick={() => { const next = [...draft.bylines]; [next[i - 1], next[i]] = [next[i], next[i - 1]]; patch({ bylines: next }); }}><ChevronDown size={12} className="flip" /></button>
                      <button className="icon-btn sm" disabled={i === draft.bylines.length - 1} aria-label="下へ" onClick={() => { const next = [...draft.bylines]; [next[i + 1], next[i]] = [next[i], next[i + 1]]; patch({ bylines: next }); }}><ChevronDown size={12} /></button>
                      <button className="icon-btn sm" aria-label="外す" onClick={() => patch({ bylines: draft.bylines.filter((x) => x !== id) })}><X size={12} /></button>
                    </span>
                  </li>
                );
              })}
            </ul>
            <select value="" onChange={(e) => { if (e.target.value && !draft.bylines.includes(e.target.value)) patch({ bylines: [...draft.bylines, e.target.value] }); }} aria-label="バイライン追加">
              <option value="">+ バイラインを追加</option>
              {s.bylines.filter((b) => !draft.bylines.includes(b.id)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </section>
          <section>
            <h3>SEO</h3>
            <Field label="canonical URL">
              <input value={draft.canonical} onChange={(e) => patch({ canonical: e.target.value })} placeholder="https://… (空欄=自動)" />
            </Field>
            <div className="toggle-row">
              <span>noindex<em>検索エンジンに掲載しない</em></span>
              <Toggle checked={draft.noindex} onChange={(v) => patch({ noindex: v })} label="noindex" />
            </div>
            <p className="rail-note">OG: 16:9 1200×630 · hreflang はロケールミラーから自動生成</p>
          </section>
          <section>
            <h3>アクティビティ / Lint</h3>
            <p className="rail-note">{saveState === "saving" ? "自動保存中…" : lastSaved ? `最終保存 ${fmtDate(lastSaved, true)}` : "まだ保存されていません"}</p>
            {issues.length === 0 ? <p className="lint-ok"><Check size={13} /> 警告はありません</p> : (
              <ul className="lint-list">
                {issues.map((i, idx) => <li key={idx} className={i.level}>{i.message}</li>)}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {metaOpen && <div className="pane-scrim" onClick={() => setMetaOpen(false)} />}
      {delOpen && <DeleteConfirmModal name={draft.title || "無題の記事"} onCancel={() => setDelOpen(false)} onConfirm={() => { s.deletePost(draft.id); s.navigate("posts"); }} />}
      {revOpen && <RevisionsModal postId={savedId ?? draft.id} currentTitle={draft.title} currentBody={draft.body}
        onRollback={(title, body) => { patch({ title, body }); setRevOpen(false); s.flash("success", "リビジョンをロールバックしました。保存で確定します"); }}
        onClose={() => setRevOpen(false)} />}
      {mediaOpen && (
        <Modal title={mediaMode === "featured" ? "アイキャッチを選択 (16:9)" : "本文に画像を挿入"} wide onClose={() => setMediaOpen(false)}>
          <div className="row-btns" style={{ marginBottom: 10 }}>
            <button className="btn secondary sm" onClick={() => mediaFileRef.current?.click()}><Upload size={14} />ローカルからアップロード</button>
            <input ref={mediaFileRef} type="file" accept="image/*" hidden onChange={(e) => { uploadLocalImage(e.target.files); e.target.value = ""; }} />
          </div>
          <div className="media-picker">
            {s.media.map((m) => (
              <button key={m.id} className={mediaMode === "featured" && draft.featuredId === m.id ? "on" : ""} onClick={() => {
                if (mediaMode === "featured") patch({ featuredId: m.id });
                else insert(`\n![${m.alt || m.name}](/media/${m.id}/${m.name}.webp)\n`);
                setMediaOpen(false);
              }}>
                <img src={mediaSrc(m, "1x1")} alt={m.alt || m.name} />
                <span>{m.name}</span>
              </button>
            ))}
          </div>
          <p className="modal-note">{mediaMode === "featured" ? "カード先頭の16:9メディアスロットに設定されます。" : "変換エンドポイント形式 (/media/{id}/{name}.webp) で本文に挿入され、wideブロックとして本文カラム外へ拡大表示されます。"}</p>
        </Modal>
      )}
    </div>
  );
}

function RevisionsModal({ postId, currentTitle, currentBody, onRollback, onClose }: {
  postId: string; currentTitle: string; currentBody: string;
  onRollback: (title: string, body: string) => void; onClose: () => void;
}) {
  const s = useStore();
  const revisions = s.revisions.filter((r) => r.postId === postId);
  const [selId, setSelId] = useState(revisions[0]?.id ?? null);
  const sel = revisions.find((r) => r.id === selId) ?? null;
  const diff = sel ? diffLines(sel.body, currentBody) : [];
  return (
    <Modal title="リビジョン比較 (現在とのdiff)" wide onClose={onClose}>
      {revisions.length === 0 ? <p className="modal-note">リビジョンはまだありません。保存すると履歴が作成されます。</p> : (
        <div className="rev-grid">
          <ul className="rev-list">
            {revisions.map((r) => (
              <li key={r.id}>
                <button className={selId === r.id ? "on" : ""} onClick={() => setSelId(r.id)}>
                  <strong>{r.auto ? "自動保存" : r.label}</strong>
                  <em>{fmtDate(r.at, true)} · {r.who}</em>
                </button>
              </li>
            ))}
          </ul>
          <div className="rev-diff">
            {sel && (
              <>
                <div className="rev-diff-head">
                  <span>{fmtDate(sel.at, true)} → 現在の編集内容</span>
                  <button className="btn secondary sm" onClick={() => onRollback(sel.title, sel.body)}><History size={13} />この版にロールバック</button>
                </div>
                {sel.title !== currentTitle && <p className="rev-title-diff">タイトル: 「{sel.title}」 → 「{currentTitle}」</p>}
                <pre className="diff-view">
                  {diff.map((d, i) => <span key={i} className={`diff-${d.kind}`}>{d.kind === "add" ? "+ " : d.kind === "del" ? "− " : "  "}{d.text || " "}</span>)}
                </pre>
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}