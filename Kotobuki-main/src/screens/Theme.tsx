import { useState } from "react";
import { Check, Copy, History, Palette, Rocket, RotateCcw } from "lucide-react";
import { blogTokensCss, DEFAULT_BLOG_TOKENS } from "../blog";
import { BlogPreview } from "../reader/ReaderOverlay";
import { defaultPrefs, useStore } from "../store";
import { download, fmtDate } from "../util";

const ACCENTS = [
  { name: "MIRAIブルー (default)", value: "#0071e3" },
  { name: "朱", value: "#c0392b" },
  { name: "抹茶", value: "#557a2e" },
  { name: "梅紫", value: "#8a4a7d" },
  { name: "浅葱", value: "#2e8b8b" },
  { name: "金茶", value: "#a8721f" },
];
const DISPLAY_FONTS = ["Inter Tight", "Noto Sans JP", "Inter"];
const BODY_FONTS = ["Inter", "Noto Sans JP", "Inter Tight"];

export function ThemeScreen() {
  const s = useStore();
  const t = s.prefs.tokens;
  const bt = s.siteConfig.blogTokens;
  const [tab, setTab] = useState<"reader" | "console">("reader");
  const [note, setNote] = useState("");

  const patchBt = (partial: Partial<typeof bt>) =>
    s.setSiteConfig((c) => ({ ...c, blogTokens: { ...c.blogTokens, ...partial } }));

  return (
    <div className="screen theme-screen">
      <div className="page-head">
        <div>
          <p className="eyebrow">Settings / Theme &amp; Tokens</p>
          <h1>テーマ / トークン</h1>
          <p className="page-desc">読者面 (MIRAI JOURNAL styles.css の :root) とコンソール、それぞれのトークンを編集。読者面の変更はプレビューに即時注入され、CSSとして書き出せます。</p>
        </div>
        <div className="page-actions">
          <button className="btn secondary" onClick={() => {
            download("mirai-tokens.css", blogTokensCss(bt), "text/css");
            s.flash("success", "読者面トークンCSSを書き出しました (styles.css の :root に追記)");
          }}><Copy size={14} />トークンCSS書出</button>
          <button className="btn primary" onClick={() => { s.publishBuild(note.trim() || "テーマトークン更新"); setNote(""); }}><Rocket size={14} />ビルド発番して公開</button>
        </div>
      </div>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "reader"} className={tab === "reader" ? "on" : ""} onClick={() => setTab("reader")}><Palette size={14} />読者面 (MIRAI JOURNAL)</button>
        <button role="tab" aria-selected={tab === "console"} className={tab === "console" ? "on" : ""} onClick={() => setTab("console")}><Palette size={14} />コンソール (Kotobuki)</button>
      </div>

      <div className="theme-grid">
        <div className="token-form">
          {tab === "reader" ? (
            <>
              <section className="collection token-section">
                <h2>アクセント <em>--color-accent / リンク・ボタン・フォーカス</em>
                  <button className="text-btn" onClick={() => { patchBt(DEFAULT_BLOG_TOKENS); s.flash("info", "読者面トークンを初期値に戻しました"); }}><RotateCcw size={12} />リセット</button>
                </h2>
                <div className="accent-swatches">
                  {ACCENTS.map((a) => (
                    <button key={a.value} className={`swatch ${bt.accent === a.value ? "on" : ""}`} style={{ background: a.value }}
                      title={a.name} aria-label={a.name} onClick={() => patchBt({ accent: a.value })}>
                      {bt.accent === a.value && <Check size={14} />}
                    </button>
                  ))}
                  <label className="swatch custom" title="カスタムカラー">
                    <input type="color" value={bt.accent} onChange={(e) => patchBt({ accent: e.target.value })} aria-label="カスタムアクセントカラー" />
                  </label>
                  <code className="accent-hex">{bt.accent}</code>
                </div>
              </section>
              <section className="collection token-section">
                <h2>サーフェス / インク</h2>
                <div className="color-row">
                  <label className="field"><span className="field-name">帯背景 --color-surface-tint</span>
                    <span className="color-input"><input type="color" value={bt.surfaceTint} onChange={(e) => patchBt({ surfaceTint: e.target.value })} /><code>{bt.surfaceTint}</code></span>
                  </label>
                  <label className="field"><span className="field-name">本文インク --color-ink-primary</span>
                    <span className="color-input"><input type="color" value={bt.inkPrimary} onChange={(e) => patchBt({ inkPrimary: e.target.value })} /><code>{bt.inkPrimary}</code></span>
                  </label>
                </div>
              </section>
              <section className="collection token-section">
                <h2>メディア角丸 <em>--radius-media</em></h2>
                <label className="range-row">
                  <input type="range" min={0} max={24} step={2} value={bt.radiusMedia} onChange={(e) => patchBt({ radiusMedia: Number(e.target.value) })} aria-label="メディア角丸" />
                  <code>{bt.radiusMedia}px</code>
                </label>
              </section>
              <section className="collection token-section">
                <h2>書体</h2>
                <label className="field"><span className="field-name">Display --type-font-display</span>
                  <select value={bt.fontDisplay} onChange={(e) => patchBt({ fontDisplay: e.target.value })}>
                    {DISPLAY_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </label>
                <label className="field"><span className="field-name">Body --type-font-body</span>
                  <select value={bt.fontBody} onChange={(e) => patchBt({ fontBody: e.target.value })}>
                    {BODY_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </label>
              </section>
            </>
          ) : (
            <>
              <section className="collection token-section">
                <h2>アクセントカラー <em>ブランド1色・hoverは色相不変</em>
                  <button className="text-btn" onClick={() => { s.setTokens(defaultPrefs.tokens); s.flash("info", "コンソールトークンを初期値に戻しました"); }}><RotateCcw size={12} />リセット</button>
                </h2>
                <div className="accent-swatches">
                  {["#2f5aa8", "#c0392b", "#557a2e", "#8a4a7d", "#2e8b8b", "#a8721f"].map((v) => (
                    <button key={v} className={`swatch ${t.accent === v ? "on" : ""}`} style={{ background: v }}
                      aria-label={v} onClick={() => s.setTokens({ accent: v })}>
                      {t.accent === v && <Check size={14} />}
                    </button>
                  ))}
                  <label className="swatch custom" title="カスタムカラー">
                    <input type="color" value={t.accent} onChange={(e) => s.setTokens({ accent: e.target.value })} aria-label="カスタムアクセントカラー" />
                  </label>
                  <code className="accent-hex">{t.accent}</code>
                </div>
              </section>
              <section className="collection token-section">
                <h2>角丸 / 書体</h2>
                <label className="range-row">
                  <input type="range" min={0} max={16} step={2} value={t.radius} onChange={(e) => s.setTokens({ radius: Number(e.target.value) })} aria-label="角丸半径" />
                  <code>--pc-r-sm: {t.radius}px</code>
                </label>
                <label className="field"><span className="field-name">Display</span>
                  <select value={t.display} onChange={(e) => s.setTokens({ display: e.target.value })}>
                    {DISPLAY_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </label>
                <label className="field"><span className="field-name">Body</span>
                  <select value={t.body} onChange={(e) => s.setTokens({ body: e.target.value })}>
                    {BODY_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                </label>
              </section>
            </>
          )}
          <section className="collection token-section">
            <h2><History size={15} />ビルド履歴 <em>ロールバックは発番戻し</em></h2>
            <label className="field"><span className="field-name">次のビルドのメモ</span>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="例: アクセントを朱に変更" />
            </label>
            <ul className="build-history">
              {s.builds.map((b, i) => (
                <li key={b.id}>
                  <code>#{b.no}</code>
                  <span>{b.note}</span>
                  <time>{fmtDate(b.at, true)}</time>
                  {i === 0 ? <span className="chip ok">current</span> : (
                    <button className="btn mini" onClick={() => { s.rollbackBuild(b.no); }}>戻す</button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
        <div className="theme-preview">
          <div className="preview-label">即時プレビュー — 実サイト (トークン注入)</div>
          <BlogPreview compact initial={{ mode: "front" }} onExpand={() => s.openReader({ mode: "front" })} />
        </div>
      </div>
    </div>
  );
}