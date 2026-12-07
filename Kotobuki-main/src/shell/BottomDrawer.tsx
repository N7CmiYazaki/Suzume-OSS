import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, FileText, Maximize2, Minimize2, Terminal, Zap } from "lucide-react";
import { BlogPreview } from "../reader/ReaderOverlay";
import { useStore } from "../store";
import { fmtDate, lintPosts } from "../util";
import { STATUS_LABEL } from "../types";

/* GCP式ボトムドロア (§6.0/§6.1): 画面遷移せずプレビュー/ジョブログ/CLIを併走 */
export function BottomDrawer() {
  const s = useStore();
  const [max, setMax] = useState(false);
  const dragRef = useRef<{ y: number; h: number } | null>(null);
  const h = max ? window.innerHeight - 120 : s.prefs.drawerH;

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      const next = Math.min(window.innerHeight - 160, Math.max(220, dragRef.current.h + (dragRef.current.y - e.clientY)));
      s.setPrefs({ drawerH: next });
    };
    const onUp = () => { dragRef.current = null; document.body.style.cursor = ""; };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!s.prefs.drawerOpen) {
    return (
      <div className="drawer-collapsed">
        <button onClick={() => s.setPrefs({ drawerOpen: true })}>
          <ChevronUp size={14} />
          <span>ボトムドロア</span>
          <em>プレビュー · 公開ジョブログ · 一括CLI</em>
        </button>
        <span className="drawer-collapsed-jobs">{s.jobs.filter((j) => j.status === "running" || j.status === "queued").length > 0 ? `実行中 ${s.jobs.filter((j) => j.status !== "done").length}件` : ""}</span>
      </div>
    );
  }

  const post = s.drawerPostId ? s.posts.find((p) => p.id === s.drawerPostId) : null;

  return (
    <section className="bottom-drawer" style={{ height: h }} aria-label="ボトムドロア">
      <div className="drawer-resize" onMouseDown={(e) => { dragRef.current = { y: e.clientY, h }; document.body.style.cursor = "row-resize"; }} />
      <header className="drawer-head">
        <div className="drawer-tabs" role="tablist">
          <button role="tab" aria-selected={s.prefs.drawerTab === "preview"} className={s.prefs.drawerTab === "preview" ? "on" : ""}
            onClick={() => s.setPrefs({ drawerTab: "preview" })}><FileText size={14} />ライブプレビュー{post && <em>「{post.title.slice(0, 14)}…」</em>}</button>
          <button role="tab" aria-selected={s.prefs.drawerTab === "jobs"} className={s.prefs.drawerTab === "jobs" ? "on" : ""}
            onClick={() => s.setPrefs({ drawerTab: "jobs" })}><Zap size={14} />公開ジョブログ{s.jobs.length > 0 && <b>{s.jobs.length}</b>}</button>
          <button role="tab" aria-selected={s.prefs.drawerTab === "cli"} className={s.prefs.drawerTab === "cli" ? "on" : ""}
            onClick={() => s.setPrefs({ drawerTab: "cli" })}><Terminal size={14} />一括CLI</button>
        </div>
        <div className="drawer-actions">
          <button className="icon-btn" onClick={() => setMax((v) => !v)} aria-label={max ? "元のサイズ" : "最大化"}>
            {max ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <button className="icon-btn" onClick={() => { s.setPrefs({ drawerOpen: false }); setMax(false); }} aria-label="ドロアを畳む"><ChevronDown size={16} /></button>
        </div>
      </header>
      <div className="drawer-content">
        {s.prefs.drawerTab === "preview" && (
          <BlogPreview compact initial={post ? { mode: "article", postId: post.id } : { mode: "front" }}
            onExpand={() => s.openReader(post ? { mode: "article", postId: post.id } : { mode: "front" })} />
        )}
        {s.prefs.drawerTab === "jobs" && <JobLog />}
        {s.prefs.drawerTab === "cli" && <Cli />}
      </div>
    </section>
  );
}

function JobLog() {
  const s = useStore();
  if (s.jobs.length === 0) return <p className="drawer-empty">ジョブはまだありません。記事を公開するか、ビルドを発番するとここにログが流れます。</p>;
  return (
    <div className="job-log">
      {s.jobs.map((j) => (
        <div key={j.id} className={`job ${j.status}`}>
          <header>
            <span className={`job-status ${j.status}`}>{j.status === "done" ? "完了" : j.status === "running" ? "実行中" : j.status === "error" ? "失敗" : "待機"}</span>
            <strong>{j.kind === "publish" ? "公開" : "ビルド"} — {j.target}</strong>
            <time>{fmtDate(j.at, true)}</time>
          </header>
          <ul>{j.log.map((l, i) => <li key={i}>{l}</li>)}</ul>
        </div>
      ))}
    </div>
  );
}

/* 一括CLI — 人とAIが同一権限モデルで操作する端子 (P8) */
function Cli() {
  const s = useStore();
  const [lines, setLines] = useState<string[]>([
    "Kotobuki CLI v0.3 — `help` でコマンド一覧",
    "scope: site=kotobuki-journal locale=ja role=Owner",
  ]);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [lines]);

  const run = (raw: string) => {
    const cmd = raw.trim();
    if (!cmd) return;
    const out: string[] = [`kotobuki> ${cmd}`];
    const [head, ...args] = cmd.split(/\s+/);
    switch (head) {
      case "help":
        out.push("posts list [--status live|draft|...]   記事一覧", "publish <id>                          記事を公開", "review <id>                           レビューに回す", "build <note>                          ビルド発番+配信", "lint                                  SEO/a11yチェック", "open <screen>                         画面を開く", "theme dark|light                      テーマ切替", "whoami                                現在のスコープ");
        break;
      case "posts": {
        const st = args.includes("--status") ? args[args.indexOf("--status") + 1] : null;
        const list = s.posts.filter((p) => !st || p.status === st);
        out.push(...list.map((p) => `${p.id}  ${STATUS_LABEL[p.status]}  ${p.title}`), `${list.length} posts`);
        break;
      }
      case "publish": {
        const p = s.posts.find((x) => x.id === args[0]);
        if (p) { s.changeStatus([p.id], "live"); out.push(`published: ${p.title} (ジョブログ参照)`); }
        else out.push(`error: post not found: ${args[0] ?? ""}`);
        break;
      }
      case "review": {
        const p = s.posts.find((x) => x.id === args[0]);
        if (p) { s.changeStatus([p.id], "in_review"); out.push(`moved to review: ${p.title}`); }
        else out.push(`error: post not found: ${args[0] ?? ""}`);
        break;
      }
      case "build":
        s.publishBuild(args.join(" ") || "CLIからの配信");
        out.push("build queued — ジョブログを確認してください");
        break;
      case "lint": {
        const issues = lintPosts(s.posts, s.media);
        out.push(...issues.map((i) => `[${i.level}] ${i.postId}: ${i.message}`), `${issues.length} issues`);
        break;
      }
      case "open": {
        const screen = args[0] as Parameters<typeof s.navigate>[0];
        if (screen) { s.navigate(screen); out.push(`opened /console/${s.prefs.locale}/${screen}`); }
        break;
      }
      case "theme":
        s.setPrefs({ theme: args[0] === "dark" ? "dark" : "light" });
        out.push(`theme: ${args[0]}`);
        break;
      case "whoami":
        out.push(`user=編集部 role=Owner site=${s.prefs.site} locale=${s.prefs.locale} env=${s.prefs.env}`);
        break;
      case "clear":
        setLines([]); setInput(""); return;
      default:
        out.push(`unknown command: ${head} — help を参照`);
    }
    setLines((l) => [...l, ...out].slice(-160));
    setInput("");
  };

  return (
    <div className="cli" onClick={() => document.getElementById("cli-input")?.focus()}>
      <div className="cli-lines">
        {lines.map((l, i) => <pre key={i} className={l.startsWith("kotobuki>") ? "cmd" : l.startsWith("error") ? "err" : ""}>{l}</pre>)}
        <div ref={endRef} />
      </div>
      <div className="cli-input-row">
        <span>kotobuki&gt;</span>
        <input id="cli-input" value={input} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") run(input); }}
          placeholder="コマンドを入力 (help)" spellCheck={false} autoComplete="off" />
      </div>
    </div>
  );
}