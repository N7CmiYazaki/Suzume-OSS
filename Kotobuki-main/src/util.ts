import type { MediaItem, Post } from "./types";

export const NOW = new Date("2026-11-15T10:00:00");

export function uid(prefix = "id"): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export function fmtNum(v: number): string { return new Intl.NumberFormat("ja-JP").format(v); }

export function fmtDate(iso: string | null, withTime = false): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const base = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  return withTime ? `${base} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : base;
}

export function fmtRelative(iso: string): string {
  const diff = NOW.getTime() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "たった今";
  if (m < 60) return `${m}分前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}時間前`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}日前`;
  return fmtDate(iso);
}

export function readingTime(body: string): number {
  const chars = body.replace(/\s|[#>*`\-\[\]()!:]/g, "").length;
  return Math.max(1, Math.round(chars / 600));
}

export function slugify(title: string): string {
  const s = title.trim().toLocaleLowerCase("ja").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  return s || `article-${Date.now().toString(36)}`;
}

/* ---------- Markdown → HTML (エスケープ後に限定構文を変換) ---------- */
function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function inline(s: string, resolve?: (src: string) => string | null): string {
  return esc(s)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, alt: string, src: string) => {
      const resolved = resolve?.(src) ?? src;
      return `<img alt="${alt}" src="${resolved}" loading="lazy"/>`;
    })
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" rel="noopener">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

export function renderMarkdown(md: string, resolve?: (src: string) => string | null): string {
  const inl = (t: string) => inline(t, resolve);
  const lines = md.split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.startsWith(":::notice")) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith(":::")) { buf.push(lines[i]); i++; }
      i++;
      out.push(`<div class="pc-notice">${buf.map(inl).join("<br/>")}</div>`);
      continue;
    }
    if (line.startsWith("```")) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) { buf.push(lines[i]); i++; }
      i++;
      out.push(`<pre class="pc-code"><code>${esc(buf.join("\n"))}</code></pre>`);
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)/);
    if (h) {
      const lv = Math.min(h[1].length + 1, 5);
      out.push(`<h${lv} id="h-${slugify(h[2])}">${inl(h[2])}</h${lv}>`);
      i++; continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) { out.push("<hr/>"); i++; continue; }
    if (line.startsWith("> ")) {
      const buf: string[] = [];
      while (i < lines.length && lines[i].startsWith("> ")) { buf.push(lines[i].slice(2)); i++; }
      out.push(`<blockquote>${buf.map(inl).join("<br/>")}</blockquote>`);
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) { buf.push(lines[i].replace(/^[-*]\s+/, "")); i++; }
      out.push(`<ul>${buf.map((b) => `<li>${inl(b)}</li>`).join("")}</ul>`);
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) { buf.push(lines[i].replace(/^\d+\.\s+/, "")); i++; }
      out.push(`<ol>${buf.map((b) => `<li>${inl(b)}</li>`).join("")}</ol>`);
      continue;
    }
    /* 画像のみの段落 = wideブロック (本文カラム外へはみ出す図版 §5.1) */
    const imgOnly = line.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (imgOnly) {
      const src = resolve?.(imgOnly[2]) ?? imgOnly[2];
      out.push(`<figure class="pc-wide"><img alt="${esc(imgOnly[1])}" src="${src}" loading="lazy"/>${imgOnly[1] ? `<figcaption>${esc(imgOnly[1])}</figcaption>` : ""}</figure>`);
      i++; continue;
    }
    const buf: string[] = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#|>|[-*]\s|\d+\.\s|```|:::|!\[)/.test(lines[i])) { buf.push(lines[i]); i++; }
    out.push(`<p>${buf.map(inl).join("<br/>")}</p>`);
  }
  return out.join("\n");
}

export function outlineOf(md: string): { level: number; text: string; id: string }[] {
  return md.split("\n")
    .map((l) => l.match(/^(#{1,4})\s+(.*)/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ level: m[1].length, text: m[2], id: `h-${slugify(m[2])}` }));
}

/* ---------- 行diff (LCS) — リビジョン比較 §6.4 ---------- */
export type DiffLine = { kind: "same" | "add" | "del"; text: string };
export function diffLines(a: string, b: string): DiffLine[] {
  const A = a.split("\n"), B = b.split("\n");
  const n = A.length, m = B.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let x = n - 1; x >= 0; x--) for (let y = m - 1; y >= 0; y--)
    dp[x][y] = A[x] === B[y] ? dp[x + 1][y + 1] + 1 : Math.max(dp[x + 1][y], dp[x][y + 1]);
  const out: DiffLine[] = [];
  let x = 0, y = 0;
  while (x < n && y < m) {
    if (A[x] === B[y]) { out.push({ kind: "same", text: A[x] }); x++; y++; }
    else if (dp[x + 1][y] >= dp[x][y + 1]) { out.push({ kind: "del", text: A[x] }); x++; }
    else { out.push({ kind: "add", text: B[y] }); y++; }
  }
  while (x < n) out.push({ kind: "del", text: A[x++] });
  while (y < m) out.push({ kind: "add", text: B[y++] });
  return out;
}

/* ---------- SEO / a11y lint §6.3-8 ---------- */
export interface LintIssue { postId: string; level: "warning" | "error"; code: string; message: string; }
export function lintPosts(posts: Post[], media: MediaItem[]): LintIssue[] {
  const issues: LintIssue[] = [];
  for (const p of posts) {
    if (p.status === "archived") continue;
    if (p.featuredId) {
      const m = media.find((x) => x.id === p.featuredId);
      if (m && !m.alt) issues.push({ postId: p.id, level: "warning", code: "alt", message: `アイキャッチ「${m.name}」の alt が未設定です` });
      if (!m) issues.push({ postId: p.id, level: "error", code: "media", message: "アイキャッチ画像が見つかりません" });
    } else if (p.kind === "post") {
      issues.push({ postId: p.id, level: "warning", code: "featured", message: "アイキャッチ画像が未設定です" });
    }
    if (!p.excerpt.trim()) issues.push({ postId: p.id, level: "warning", code: "excerpt", message: "抜粋が未入力です (カード・OGに使用)" });
    if (p.title.length > 60) issues.push({ postId: p.id, level: "warning", code: "title", message: "タイトルが60字を超えています (検索結果で省略されます)" });
    if (p.status === "live" && p.noindex) issues.push({ postId: p.id, level: "error", code: "noindex", message: "公開中なのに noindex が有効です" });
  }
  return issues;
}

/* ---------- ダウンロード ---------- */
export function download(filename: string, content: string, mime = "text/plain"): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function toCsv(rows: string[][]): string {
  return rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
}

export function highlight(text: string, q: string): { hit: boolean; parts: { t: string; hit: boolean }[] } {
  if (!q.trim()) return { hit: false, parts: [{ t: text, hit: false }] };
  const idx = text.toLocaleLowerCase("ja").indexOf(q.trim().toLocaleLowerCase("ja"));
  if (idx < 0) return { hit: false, parts: [{ t: text, hit: false }] };
  return {
    hit: true,
    parts: [
      { t: text.slice(0, idx), hit: false },
      { t: text.slice(idx, idx + q.trim().length), hit: true },
      { t: text.slice(idx + q.trim().length), hit: false },
    ],
  };
}
/* ローカル認証用のハッシュ (デモモード)。本番はHeroku側でArgon2id (§4.2) */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
