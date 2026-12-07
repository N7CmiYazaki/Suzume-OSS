import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link2, Maximize2, Monitor, Smartphone, Tablet, X } from "lucide-react";
import type { ReaderTarget } from "../store";
import { useStore } from "../store";

/* ============================================================
   実サイト (MIRAI JOURNAL / Blogsiteproject) ライブプレビュー
   public/blog の実ファイルを同一オリジンiframeで描画し、
   window.__KOTOBUKI_SITE_DATA__ 経由でCMS管理データを注入する。
   ============================================================ */

export function targetToPath(t: ReaderTarget, slugOf: (id: string) => string): string {
  if (t.mode === "article" && t.postId) return `article.html?slug=${encodeURIComponent(slugOf(t.postId))}`;
  if (t.mode === "hub" && t.termId) return `category.html?category=${encodeURIComponent(t.termId)}`;
  if (t.mode === "search") return `index.html?q=${encodeURIComponent(t.q ?? "")}`;
  return "index.html";
}

const BP = { mobile: 390, tablet: 768, desktop: 1280 } as const;
type BpKey = keyof typeof BP | "fit";

export function BlogPreview({ initial, compact, onExpand, onClose }: {
  initial: ReaderTarget; compact?: boolean; onExpand?: () => void; onClose?: () => void;
}) {
  const s = useStore();
  const slugOf = (id: string) => s.posts.find((p) => p.id === id)?.slug ?? id;
  const [srcPath, setSrcPath] = useState(() => targetToPath(initial, slugOf));
  const [shownPath, setShownPath] = useState(srcPath);
  const [frameKey, setFrameKey] = useState(0);
  const [bp, setBp] = useState<BpKey>(compact ? "desktop" : "fit");
  const [avail, setAvail] = useState({ w: 1280, h: 800 });
  const [copied, setCopied] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const lastVersion = useRef(s.dataVersion);
  const shownRef = useRef(shownPath);
  shownRef.current = shownPath;

  /* 対象変更 (エディタのプレビュー対象切替など) */
  useEffect(() => {
    const next = targetToPath(initial, slugOf);
    setSrcPath(next); setShownPath(next); setFrameKey((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.mode, initial.postId, initial.termId, initial.q]);

  /* CMSデータ更新 → 表示中ページをリロードして反映 */
  useEffect(() => {
    if (s.dataVersion === lastVersion.current) return;
    lastVersion.current = s.dataVersion;
    setSrcPath(shownRef.current);
    setFrameKey((k) => k + 1);
  }, [s.dataVersion]);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = Math.round(el.clientWidth), h = Math.round(el.clientHeight);
      setAvail((prev) => (Math.abs(prev.w - w) > 1 || Math.abs(prev.h - h) > 1 ? { w, h } : prev));
    });
    ro.observe(el);
    setAvail({ w: Math.round(el.clientWidth), h: Math.round(el.clientHeight) });
    return () => ro.disconnect();
  }, []);

  const applyTokens = () => {
    const doc = frameRef.current?.contentDocument;
    if (!doc) return;
    const t = s.siteConfig.blogTokens;
    const rs = doc.documentElement.style;
    rs.setProperty("--color-accent", t.accent);
    rs.setProperty("--color-focus-ring", t.accent);
    rs.setProperty("--color-surface-tint", t.surfaceTint);
    rs.setProperty("--color-ink-primary", t.inkPrimary);
    rs.setProperty("--radius-media", `${t.radiusMedia}px`);
    rs.setProperty("--type-font-display", `"${t.fontDisplay}", "Noto Sans JP", sans-serif`);
    rs.setProperty("--type-font-body", `"${t.fontBody}", "Noto Sans JP", system-ui, sans-serif`);
  };

  useEffect(() => { applyTokens(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [s.siteConfig.blogTokens]);

  const onLoad = () => {
    applyTokens();
    try {
      const loc = frameRef.current?.contentWindow?.location;
      if (loc && loc.pathname.includes("/blog/")) {
        const p = loc.pathname.split("/blog/")[1] + loc.search;
        setShownPath(p || "index.html");
      }
    } catch { /* cross-origin */ }
  };

  const width = bp === "fit" ? avail.w : BP[bp];
  const scale = bp === "fit" ? 1 : Math.min(1, avail.w / width);
  const frameH = bp === "fit" ? "100%" : Math.max(400, Math.round(avail.h / scale));

  return (
    <div className={`reader-preview ${compact ? "compact" : "full"}`}>
      <div className="rp-chrome">
        <span className="rp-dots" aria-hidden><i /><i /><i /></span>
        <span className="rp-site-chip">MIRAI JOURNAL</span>
        <span className="rp-url" title={shownPath}>/blog/{shownPath}</span>
        <div className="rp-bp" role="group" aria-label="ブレークポイント切替">
          <button className={bp === "mobile" ? "on" : ""} onClick={() => setBp("mobile")} title="390px"><Smartphone size={14} /></button>
          <button className={bp === "tablet" ? "on" : ""} onClick={() => setBp("tablet")} title="768px"><Tablet size={14} /></button>
          <button className={bp === "desktop" ? "on" : ""} onClick={() => setBp("desktop")} title="1280px"><Monitor size={14} /></button>
          {bp !== "fit" && <button onClick={() => setBp("fit")} title="幅に合わせる">Fit</button>}
        </div>
        <button className="icon-btn" aria-label="プレビューリンクをコピー" title="プレビューURLをコピー"
          onClick={() => {
            navigator.clipboard?.writeText(`${location.origin}/blog/${shownPath}`).catch(() => {});
            setCopied(true); setTimeout(() => setCopied(false), 1800);
          }}>
          {copied ? <span className="rp-copied">コピー済</span> : <Link2 size={14} />}
        </button>
        {onExpand && <button className="icon-btn" onClick={onExpand} aria-label="全画面で開く"><Maximize2 size={14} /></button>}
        {onClose && <button className="icon-btn" onClick={onClose} aria-label="プレビューを閉じる"><X size={15} /></button>}
      </div>
      <div className="rp-stage" ref={wrapRef}>
        <div className="rp-frame" style={{ width, height: frameH, zoom: scale, margin: bp === "fit" ? 0 : "0 auto" }}>
          <iframe
            key={`${srcPath}-${frameKey}`}
            ref={frameRef}
            src={`/blog/${srcPath}`}
            onLoad={onLoad}
            title="MIRAI JOURNAL ライブプレビュー"
            style={{ width: "100%", height: "100%", border: 0, display: "block", background: "#fff" }}
          />
        </div>
      </div>
    </div>
  );
}

/* フルスクリーンリーダー */
export function ReaderOverlay() {
  const s = useStore();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") s.closeReader(); };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!s.reader) return null;
  return (
    <div className="reader-overlay" role="dialog" aria-modal="true" aria-label="読者面プレビュー">
      <BlogPreview initial={s.reader} onClose={s.closeReader} />
    </div>
  );
}