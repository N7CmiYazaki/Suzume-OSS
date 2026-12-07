import { useState } from "react";
import { ArrowLeftRight, BookOpen, GripVertical, Plus, Trash2 } from "lucide-react";
import { useStore } from "../store";
import type { MenuItem, RedirectItem } from "../types";
import { uid } from "../util";
import { Empty, Field, Modal, useDragReorder } from "../ui";

/* ---------- G: メニュー (局所ナビの設定データ宣言 §4 Menu) ---------- */
export function MenusScreen() {
  const s = useStore();
  const [addOpen, setAddOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [slug, setSlug] = useState("");
  const items = [...s.menus].sort((a, b) => a.order - b.order);
  const { handlers } = useDragReorder(items, (next) => {
    s.setMenus(next.map((x, i) => ({ ...x, order: i })));
    s.flash("success", "メニュー順を保存しました");
  });

  return (
    <div className="screen menus-screen">
      <div className="page-head">
        <div>
          <p className="eyebrow">Site / Menus</p>
          <h1>メニュー</h1>
          <p className="page-desc">読者面のグローバルナビ (site.nav) を設定データで宣言。ハッシュ (#latest) とページ (category.html) の両方に対応します。</p>
        </div>
        <button className="btn primary" onClick={() => { setLabel(""); setSlug(""); setAddOpen(true); }}><Plus size={15} />項目を追加</button>
      </div>

      <div className="menus-grid">
        <div className="collection menu-list">
          {items.length === 0 && <Empty icon={<BookOpen size={20} />} title="メニュー項目がありません" />}
          {items.map((m) => (
            <div key={m.id} className="menu-item" {...handlers(m.id)}>
              <GripVertical size={14} className="grip" />
              <input value={m.label} aria-label="ラベル" onChange={(e) => s.setMenus((ms) => ms.map((x) => x.id === m.id ? { ...x, label: e.target.value } : x))} />
              <input className="menu-slug" value={m.slug} aria-label="リンク先" onChange={(e) => s.setMenus((ms) => ms.map((x) => x.id === m.id ? { ...x, slug: e.target.value } : x))} />
              <button className="icon-btn sm" aria-label="削除" onClick={() => {
                const prev = s.menus;
                s.setMenus((ms) => ms.filter((x) => x.id !== m.id));
                s.flash("info", `「${m.label}」を削除しました`, () => s.setMenus(prev));
              }}><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
        <div className="menu-preview">
          <div className="preview-label">グローバルナビ実寸プレビュー (site-header)</div>
          <div className="menu-preview-site">
            <span className="menu-preview-wordmark">{s.siteConfig.name}</span>
            <nav className="menu-preview-nav" aria-label="ナビプレビュー">
              {items.map((m) => <span key={m.id}>{m.label}</span>)}
            </nav>
            <span className="menu-preview-contact">{s.siteConfig.contact.label}</span>
          </div>
          <p className="rail-note">モバイル (&lt;768px) ではハンバーガーメニューに格納されます。Blogsiteproject components.js SiteHeader 準拠。</p>
        </div>
      </div>

      {addOpen && (
        <Modal title="メニュー項目を追加" onClose={() => setAddOpen(false)}
          footer={<>
            <button className="btn secondary" onClick={() => setAddOpen(false)}>キャンセル</button>
            <button className="btn primary" disabled={!label.trim() || !slug.trim()} onClick={() => {
              const m: MenuItem = { id: uid("mn"), label: label.trim(), slug: slug.trim(), parentId: null, order: items.length };
              s.setMenus((ms) => [...ms, m]);
              s.log("メニュー追加", "menu", m.id, m.label);
              setAddOpen(false);
              s.flash("success", "メニュー項目を追加しました");
            }}>追加</button>
          </>}>
          <Field label="ラベル"><input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} placeholder="例: 暮らし" /></Field>
          <Field label="リンク先 (パス)"><input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="/ja/blog/topics/life" /></Field>
        </Modal>
      )}
    </div>
  );
}

/* ---------- リダイレクト (§4 Redirect) ---------- */
export function RedirectsScreen() {
  const s = useStore();
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ from: "", to: "", code: 301 as 301 | 302 });
  return (
    <div className="screen redirects-screen">
      <div className="page-head">
        <div>
          <p className="eyebrow">Site / Redirects</p>
          <h1>リダイレクト</h1>
          <p className="page-desc">IA変更の安全装置。from → to とステータスコードを管理します。</p>
        </div>
        <button className="btn primary" onClick={() => { setForm({ from: "", to: "", code: 301 }); setAddOpen(true); }}><Plus size={15} />ルール追加</button>
      </div>
      <div className="collection">
        <table className="data-table">
          <thead><tr><th>From</th><th>To</th><th>コード</th><th className="actions-col"><span className="sr-only">操作</span></th></tr></thead>
          <tbody>
            {s.redirects.map((r) => (
              <tr key={r.id}>
                <td><code>{r.from}</code></td>
                <td><code>{r.to}</code></td>
                <td><span className={`chip ${r.code === 301 ? "ok" : "info"}`}>{r.code}</span></td>
                <td className="actions-col">
                  <button className="icon-btn sm" aria-label="削除" onClick={() => {
                    const prev = s.redirects;
                    s.setRedirects((rs) => rs.filter((x) => x.id !== r.id));
                    s.flash("info", "リダイレクトを削除しました", () => s.setRedirects(prev));
                  }}><Trash2 size={13} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {s.redirects.length === 0 && <Empty icon={<ArrowLeftRight size={20} />} title="リダイレクトルールがありません" />}
      </div>
      {addOpen && (
        <Modal title="リダイレクトルール追加" onClose={() => setAddOpen(false)}
          footer={<>
            <button className="btn secondary" onClick={() => setAddOpen(false)}>キャンセル</button>
            <button className="btn primary" disabled={!form.from.trim() || !form.to.trim()} onClick={() => {
              const r: RedirectItem = { id: uid("r"), from: form.from.trim(), to: form.to.trim(), code: form.code };
              s.setRedirects((rs) => [...rs, r]);
              s.log("リダイレクト追加", "redirect", r.id, `${r.from} → ${r.to}`);
              setAddOpen(false);
              s.flash("success", "リダイレクトを追加しました");
            }}>追加</button>
          </>}>
          <Field label="From"><input autoFocus value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} placeholder="/blog/old-path" /></Field>
          <Field label="To"><input value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} placeholder="/ja/blog/new-path" /></Field>
          <Field label="ステータスコード">
            <select value={form.code} onChange={(e) => setForm({ ...form, code: Number(e.target.value) as 301 | 302 })}>
              <option value={301}>301 (恒久)</option><option value={302}>302 (一時)</option>
            </select>
          </Field>
        </Modal>
      )}
    </div>
  );
}