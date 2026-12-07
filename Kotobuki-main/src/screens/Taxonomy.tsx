import { useState } from "react";
import { ChevronRight, FolderTree, GripVertical, Merge, Plus, Tag, Trash2 } from "lucide-react";
import { useStore } from "../store";
import type { Term } from "../types";
import { slugify, uid } from "../util";
import { Empty, Field, Modal, useDragReorder } from "../ui";

type Tab = "categories" | "tags" | "collections";

export function TaxonomyScreen() {
  const s = useStore();
  const tab = (s.route.params.tab as Tab) ?? "categories";
  const [mergeSrc, setMergeSrc] = useState<Term | null>(null);
  const [mergeDst, setMergeDst] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [addName, setAddName] = useState("");
  const [addParent, setAddParent] = useState("");

  const kind = tab === "categories" ? "category" : tab === "tags" ? "tag" : "collection";
  const all = s.terms.filter((t) => t.kind === kind).sort((a, b) => a.order - b.order);
  const roots = all.filter((t) => !t.parentId);
  const usage = (t: Term): number => {
    const childIds = all.filter((x) => x.parentId === t.id).map((x) => x.id);
    return s.posts.filter((p) =>
      kind === "category" ? p.category === t.id || childIds.includes(p.category)
        : kind === "tag" ? p.tags.includes(t.name)
          : p.collections.includes(t.id)).length;
  };

  const { handlers } = useDragReorder(roots, (next) => {
    s.setTerms((ts) => ts.map((t) => {
      const idx = next.findIndex((x) => x.id === t.id);
      return idx >= 0 ? { ...t, order: idx } : t;
    }));
    s.flash("success", "並び順を保存しました");
  });

  const rename = (t: Term, name: string) =>
    s.setTerms((ts) => ts.map((x) => x.id === t.id ? { ...x, name, slug: slugify(name) } : x));

  const remove = (t: Term) => {
    const prev = s.terms;
    const prevPosts = s.posts;
    s.setTerms((ts) => ts.filter((x) => x.id !== t.id && x.parentId !== t.id));
    s.setPosts((ps) => ps.map((p) => ({
      ...p,
      category: p.category === t.id ? (t.parentId ?? "") : p.category,
      tags: p.tags.filter((x) => x !== t.name),
      collections: p.collections.filter((x) => x !== t.id),
    })));
    s.log("ターム削除", "term", t.id, t.name);
    s.flash("info", `「${t.name}」を削除しました`, () => { s.setTerms(prev); s.setPosts(prevPosts); });
  };

  const merge = () => {
    if (!mergeSrc || !mergeDst || mergeSrc.id === mergeDst) return;
    const dst = s.terms.find((t) => t.id === mergeDst)!;
    const prevTerms = s.terms, prevPosts = s.posts;
    s.setPosts((ps) => ps.map((p) => ({
      ...p,
      category: p.category === mergeSrc.id ? dst.id : p.category,
      tags: p.tags.map((x) => x === mergeSrc.name ? dst.name : x).filter((x, i, arr) => arr.indexOf(x) === i),
      collections: p.collections.map((x) => x === mergeSrc.id ? dst.id : x).filter((x, i, arr) => arr.indexOf(x) === i),
    })));
    s.setTerms((ts) => ts.filter((t) => t.id !== mergeSrc.id));
    s.log("タームマージ", "term", mergeSrc.id, `${mergeSrc.name} → ${dst.name}`);
    s.flash("success", `「${mergeSrc.name}」を「${dst.name}」にマージしました`, () => { s.setTerms(prevTerms); s.setPosts(prevPosts); });
    setMergeSrc(null); setMergeDst("");
  };

  const TermRow = ({ t, child }: { t: Term; child?: boolean }) => (
    <>
      <div className={`term-row ${child ? "child" : ""}`} {...(!child && tab === "categories" ? handlers(t.id) : {})}>
        {!child && tab === "categories" && <GripVertical size={13} className="grip" />}
        {child && <ChevronRight size={12} className="child-mark" />}
        <input className="term-name" value={t.name} onChange={(e) => rename(t, e.target.value)} aria-label={`${t.name}を改名`} />
        <code className="term-slug">/{t.slug}</code>
        <span className="term-usage">{usage(t)}件</span>
        <span className="row-btns">
          {tab === "categories" && !child && (
            <button className="btn mini" disabled={all.filter((x) => x.parentId === t.id).length >= 8}
              onClick={() => { setAddParent(t.id); setAddName(""); setAddOpen(true); }}><Plus size={11} />子</button>
          )}
          <button className="icon-btn sm" title="マージ" onClick={() => { setMergeSrc(t); setMergeDst(""); }}><Merge size={13} /></button>
          <button className="icon-btn sm" title="削除" onClick={() => remove(t)}><Trash2 size={13} /></button>
        </span>
      </div>
      {tab === "categories" && !child && (
        <div className="term-desc-row">
          <input value={t.desc ?? ""} placeholder="カテゴリ説明 (カテゴリーページに表示)"
            aria-label={`${t.name}の説明`}
            onChange={(e) => s.setTerms((ts) => ts.map((x) => x.id === t.id ? { ...x, desc: e.target.value } : x))} />
        </div>
      )}
    </>
  );

  return (
    <div className="screen taxonomy-screen">
      <div className="page-head">
        <div>
          <p className="eyebrow">Content / Taxonomy</p>
          <h1>タクソノミー</h1>
          <p className="page-desc">カテゴリ階層は2段まで。ドラッグで並べ替え、使用数を確認しながらマージできます。</p>
        </div>
        <button className="btn primary" onClick={() => { setAddParent(""); setAddName(""); setAddOpen(true); }}><Plus size={15} />{kind === "category" ? "カテゴリ" : kind === "tag" ? "タグ" : "コレクション"}を追加</button>
      </div>

      <div className="tabs" role="tablist">
        {([["categories", "カテゴリ", FolderTree], ["tags", "タグ", Tag], ["collections", "コレクション", Merge]] as const).map(([id, label, Icon]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => s.setParams({ tab: id })}>
            <Icon size={14} />{label}<b>{s.terms.filter((t) => t.kind === (id === "categories" ? "category" : id === "tags" ? "tag" : "collection")).length}</b>
          </button>
        ))}
      </div>

      <div className="collection term-table">
        <div className="term-head">
          <span>名前 / スラッグ</span><span className="term-usage">使用数</span><span>操作</span>
        </div>
        {roots.length === 0 && <Empty icon={<FolderTree size={20} />} title="タームがありません" body="右上のボタンから追加してください。" />}
        {tab === "categories"
          ? roots.map((t) => (
            <div key={t.id} className="term-group">
              <TermRow t={t} />
              {all.filter((x) => x.parentId === t.id).map((c) => <TermRow key={c.id} t={c} child />)}
            </div>
          ))
          : all.map((t) => <TermRow key={t.id} t={t} />)}
      </div>

      {addOpen && (
        <Modal title={`${kind === "category" ? "カテゴリ" : kind === "tag" ? "タグ" : "コレクション"}を追加`} onClose={() => setAddOpen(false)}
          footer={<>
            <button className="btn secondary" onClick={() => setAddOpen(false)}>キャンセル</button>
            <button className="btn primary" disabled={!addName.trim()} onClick={() => {
              const t: Term = { id: uid("t"), kind, name: addName.trim(), slug: slugify(addName), parentId: addParent || null, order: all.length };
              s.setTerms((ts) => [...ts, t]);
              s.log("ターム作成", "term", t.id, t.name);
              setAddOpen(false);
              s.flash("success", `「${t.name}」を追加しました`);
            }}>追加</button>
          </>}>
          <Field label="名前"><input autoFocus value={addName} onChange={(e) => setAddName(e.target.value)} placeholder="例: 住まい" /></Field>
          {kind === "category" && (
            <Field label="親カテゴリ (2階層まで)">
              <select value={addParent} onChange={(e) => setAddParent(e.target.value)}>
                <option value="">なし (トップレベル)</option>
                {roots.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </Field>
          )}
        </Modal>
      )}

      {mergeSrc && (
        <Modal title={`「${mergeSrc.name}」をマージ`} onClose={() => setMergeSrc(null)}
          footer={<>
            <button className="btn secondary" onClick={() => setMergeSrc(null)}>キャンセル</button>
            <button className="btn primary" disabled={!mergeDst || mergeDst === mergeSrc.id} onClick={merge}><Merge size={14} />マージ実行</button>
          </>}>
          <p className="modal-note">「{mergeSrc.name}」を使用している {usage(mergeSrc)}件の記事は、マージ先タームに付け替えられます。この操作は元に戻せます。</p>
          <Field label="マージ先">
            <select value={mergeDst} onChange={(e) => setMergeDst(e.target.value)}>
              <option value="">選択してください</option>
              {all.filter((t) => t.id !== mergeSrc.id).map((t) => <option key={t.id} value={t.id}>{t.name} ({usage(t)}件)</option>)}
            </select>
          </Field>
        </Modal>
      )}
    </div>
  );
}

