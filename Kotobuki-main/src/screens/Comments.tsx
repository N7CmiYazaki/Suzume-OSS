import { useState } from "react";
import { Check, MessageSquare, ShieldAlert, Trash2, X } from "lucide-react";
import { useStore } from "../store";
import { fmtRelative } from "../util";
import { Empty } from "../ui";

type Tab = "pending" | "approved" | "spam";
const TABS: { id: Tab; label: string }[] = [
  { id: "pending", label: "承認待ち" },
  { id: "approved", label: "承認済み" },
  { id: "spam", label: "迷惑" },
];

export function CommentsScreen() {
  const s = useStore();
  const tab = (s.route.params.tab as Tab) ?? "pending";
  const [selected, setSelected] = useState<string[]>([]);
  const list = s.comments.filter((c) => c.status === tab).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const setStatus = (ids: string[], status: Tab) => {
    const prev = s.comments;
    s.setComments((cs) => cs.map((c) => ids.includes(c.id) ? { ...c, status } : c));
    s.log(`コメント→${TABS.find((t) => t.id === status)?.label}`, "comment", ids.join(","), `${ids.length}件`);
    s.flash("success", `${ids.length}件を「${TABS.find((t) => t.id === status)?.label}」に移動しました`, () => s.setComments(prev));
    setSelected([]);
  };

  return (
    <div className="screen comments-screen">
      <div className="page-head">
        <div>
          <p className="eyebrow">Engage / Comments</p>
          <h1>コメント</h1>
          <p className="page-desc">承認ワークフロー。行内クイック承認、またはチェック選択でコマンドバーに集約できます。</p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""}
            onClick={() => { s.setParams({ tab: t.id }); setSelected([]); }}>
            {t.id === "spam" ? <ShieldAlert size={14} /> : <MessageSquare size={14} />}
            {t.label}<b>{s.comments.filter((c) => c.status === t.id).length}</b>
          </button>
        ))}
      </div>

      {selected.length > 0 && (
        <div className="command-bar" role="toolbar">
          <strong>{selected.length}件を選択</strong>
          {tab !== "approved" && <button className="btn mini" onClick={() => setStatus(selected, "approved")}><Check size={13} />承認</button>}
          {tab !== "spam" && <button className="btn mini danger" onClick={() => setStatus(selected, "spam")}><ShieldAlert size={13} />迷惑にする</button>}
          <button className="btn mini danger" onClick={() => {
            const prev = s.comments;
            s.setComments((cs) => cs.filter((c) => !selected.includes(c.id)));
            s.flash("info", `${selected.length}件を削除しました`, () => s.setComments(prev));
            setSelected([]);
          }}><Trash2 size={13} />削除</button>
          <button className="icon-btn sm" onClick={() => setSelected([])} aria-label="選択解除"><X size={14} /></button>
        </div>
      )}

      <div className="collection comment-list">
        {list.length === 0 && <Empty icon={<MessageSquare size={20} />} title={`${TABS.find((t) => t.id === tab)?.label}のコメントはありません`} />}
        {list.map((c) => {
          const post = s.posts.find((p) => p.id === c.postId);
          return (
            <article key={c.id} className={`comment-row ${selected.includes(c.id) ? "selected" : ""}`}>
              <input type="checkbox" aria-label={`${c.author}のコメントを選択`} checked={selected.includes(c.id)}
                onChange={() => setSelected((cur) => cur.includes(c.id) ? cur.filter((x) => x !== c.id) : [...cur, c.id])} />
              <div className="comment-body">
                <header>
                  <strong>{c.author}</strong>
                  <time>{fmtRelative(c.createdAt)}</time>
                  {post && <button className="comment-post" onClick={() => s.navigate("editor", undefined, post.id)}>「{post.title}」</button>}
                </header>
                <p>{c.text}</p>
              </div>
              <div className="row-btns">
                {tab !== "approved" && <button className="btn mini ok" onClick={() => setStatus([c.id], "approved")}><Check size={12} />承認</button>}
                {tab !== "spam" && <button className="btn mini" onClick={() => setStatus([c.id], "spam")}><ShieldAlert size={12} />迷惑</button>}
                {tab === "spam" && <button className="btn mini" onClick={() => setStatus([c.id], "pending")}>承認待ちへ</button>}
                <button className="icon-btn sm" aria-label="削除" onClick={() => {
                  const prev = s.comments;
                  s.setComments((cs) => cs.filter((x) => x.id !== c.id));
                  s.flash("info", "コメントを削除しました", () => s.setComments(prev));
                }}><Trash2 size={13} /></button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}