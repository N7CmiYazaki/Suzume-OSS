import { useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Image as ImageIcon, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { mediaSrc } from "../data";
import { useStore } from "../store";
import type { MediaItem } from "../types";
import { download, fmtDate, toCsv, uid } from "../util";
import { Empty, Field, Modal } from "../ui";

export function MediaScreen() {
  const s = useStore();
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkAltOpen, setBulkAltOpen] = useState(false);
  const [bulkAlt, setBulkAlt] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const selId = s.route.params.sel ?? null;
  const item = selId ? s.media.find((m) => m.id === selId) ?? null : null;
  const [w, setW] = useState(1200);
  const size = s.prefs.mediaSize ?? "m";
  const ratio = s.prefs.mediaRatio ?? "1x1";
  const isHttp = !!item?.dataUrl && /^https?:/.test(item.dataUrl);

  const list = useMemo(() => s.media.filter((m) =>
    !q.trim() || `${m.name} ${m.alt} ${m.credit}`.toLocaleLowerCase("ja").includes(q.trim().toLocaleLowerCase("ja"))), [s.media, q]);

  const upload = (files: FileList | null) => {
    if (!files) return;
    Array.from(files).forEach((f) => {
      const reader = new FileReader();
      reader.onload = () => {
        const m: MediaItem = { id: uid("m"), name: f.name.replace(/\.[^.]+$/, ""), alt: "", credit: "", motif: Math.floor(Math.random() * 6), hue: Math.floor(Math.random() * 8), createdAt: new Date().toISOString(), dataUrl: String(reader.result) };
        s.setMedia((ms) => [m, ...ms]);
        s.log("アップロード", "media", m.id, m.name);
        s.flash("success", `「${m.name}」をアップロードしました`);
      };
      reader.readAsDataURL(f);
    });
  };

  /* 「差し替え」: id/alt/credit/使用箇所 (アイキャッチ参照) は維持したまま画像データのみ更新する */
  const replaceImage = (files: FileList | null) => {
    const f = files?.[0];
    if (!f || !item) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      s.setMedia((ms) => ms.map((m) => m.id === item.id ? { ...m, dataUrl } : m));
      s.log("差し替え", "media", item.id, item.name);
      s.flash("success", `「${item.name}」の画像を差し替えました`);
    };
    reader.readAsDataURL(f);
  };

  const exportCsv = () => {
    download("kotobuki-media.csv", toCsv([
      ["id", "name", "alt", "credit", "url", "created"],
      ...s.media.map((m) => [m.id, m.name, m.alt, m.credit, `/media/${m.id}/${m.name}.webp`, m.createdAt]),
    ]), "text/csv");
    s.flash("success", "メディア一覧をCSVエクスポートしました");
  };

  return (
    <div className={`screen media-screen ${item ? "with-detail" : ""}`}>
      <div className="media-main">
        <div className="page-head">
          <div>
            <p className="eyebrow">Content / Media</p>
            <h1>メディア <span className="head-count">{s.media.length}</span></h1>
            <p className="page-desc">変換エンドポイント: <code>/media/{"{id}"}/{"{name}"}?w=…&amp;f=webp</code> · 16:9 / 1:1 · max-WxH運用</p>
          </div>
          <div className="page-actions">
            <button className="btn secondary" onClick={exportCsv}><Download size={14} />CSV</button>
            <button className="btn primary" onClick={() => fileRef.current?.click()}><Upload size={14} />アップロード</button>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
          </div>
        </div>

        <div className="pf-toolbar">
          <label className="pf-search"><Search size={15} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="名前・alt・クレジットで検索" aria-label="メディア検索" />
          </label>
          <div className="pf-right media-view-opts" role="group" aria-label="表示設定">
            <div className="seg" role="radiogroup" aria-label="サムネイルの大きさ">
              {([["s", "小"], ["m", "中"], ["l", "大"]] as const).map(([v, l]) => (
                <button key={v} role="radio" aria-checked={size === v} className={size === v ? "on" : ""} onClick={() => s.setPrefs({ mediaSize: v })}>{l}</button>
              ))}
            </div>
            <div className="seg" role="radiogroup" aria-label="サムネイルの縦横比">
              {([["1x1", "1:1"], ["16x9", "16:9"]] as const).map(([v, l]) => (
                <button key={v} role="radio" aria-checked={ratio === v} className={ratio === v ? "on" : ""} onClick={() => s.setPrefs({ mediaRatio: v })}>{l}</button>
              ))}
            </div>
          </div>
          {selected.length > 0 && (
            <div className="command-bar inline">
              <strong>{selected.length}件を選択</strong>
              <button className="btn mini" onClick={() => { setBulkAlt(""); setBulkAltOpen(true); }}><Check size={13} />一括alt設定</button>
              <button className="btn mini danger" onClick={() => {
                const prev = s.media;
                s.setMedia((ms) => ms.filter((m) => !selected.includes(m.id)));
                s.flash("info", `${selected.length}件を削除しました`, () => s.setMedia(prev));
                setSelected([]);
              }}><Trash2 size={13} />削除</button>
              <button className="icon-btn sm" onClick={() => setSelected([])} aria-label="選択解除"><X size={14} /></button>
            </div>
          )}
        </div>

        {list.length === 0 ? (
          <Empty icon={<ImageIcon size={22} />} title="メディアがありません" body="画像をアップロードするか、検索条件を変更してください。" />
        ) : (
          <div className="media-grid" data-size={size} data-ratio={ratio}>
            {list.map((m) => (
              <figure key={m.id} className={`media-tile ${selId === m.id ? "on" : ""} ${selected.includes(m.id) ? "checked" : ""}`}>
                <button className="media-open" onClick={() => s.setParams({ sel: selId === m.id ? "" : m.id })} aria-label={`${m.name}の詳細`}>
                  <img src={mediaSrc(m, ratio)} alt={m.alt || m.name} loading="lazy" />
                </button>
                <input type="checkbox" className="media-check" aria-label={`${m.name}を選択`} checked={selected.includes(m.id)}
                  onChange={() => setSelected((cur) => cur.includes(m.id) ? cur.filter((x) => x !== m.id) : [...cur, m.id])} />
                <figcaption>
                  <strong>{m.name}</strong>
                  {!m.alt && <em className="warn" title="alt未設定 (lint警告)">alt未設定</em>}
                </figcaption>
              </figure>
            ))}
            <button className="media-tile add" onClick={() => {
              const m: MediaItem = { id: uid("m"), name: `generated-${s.media.length + 1}`, alt: "", credit: "Kotobuki", motif: Math.floor(Math.random() * 6), hue: Math.floor(Math.random() * 8), createdAt: new Date().toISOString() };
              s.setMedia((ms) => [m, ...ms]);
              s.flash("success", "生成アートを追加しました");
            }}><Plus size={20} /><span>アートを生成</span></button>
          </div>
        )}
      </div>

      {item && <div className="pane-scrim" onClick={() => s.setParams({ sel: "" })} />}
      {item && (
        <aside className="detail-pane media-detail" aria-label="メディア詳細">
          <header>
            <strong>メディア詳細</strong>
            <button className="icon-btn" onClick={() => s.setParams({ sel: "" })} aria-label="閉じる"><X size={16} /></button>
          </header>
          <div className="detail-scroll">
            <img className="detail-media square" src={mediaSrc(item, "1x1")} alt={item.alt || item.name} />
            <Field label="名前">
              <input value={item.name} onChange={(e) => s.setMedia((ms) => ms.map((m) => m.id === item.id ? { ...m, name: e.target.value } : m))} />
            </Field>
            <Field label="alt (キャプション)" hint="必須 — lint対象">
              <textarea rows={2} value={item.alt} onChange={(e) => s.setMedia((ms) => ms.map((m) => m.id === item.id ? { ...m, alt: e.target.value } : m))} placeholder="画像の説明を入力" />
            </Field>
            <Field label="クレジット">
              <input value={item.credit} onChange={(e) => s.setMedia((ms) => ms.map((m) => m.id === item.id ? { ...m, credit: e.target.value } : m))} placeholder="撮影者・出典" />
            </Field>
            <section className="transform-box">
              <h3>変換URL {isHttp ? "(Unsplash配信パラメータ)" : "(P10)"}</h3>
              <label className="w-select">幅 <select value={w} onChange={(e) => setW(Number(e.target.value))}>{[480, 800, 1200, 1600].map((x) => <option key={x} value={x}>{x}px</option>)}</select></label>
              <code className="url-line">{isHttp ? `${item.dataUrl!.replace(/w=\d+/, `w=${w}`)}` : `/media/${item.id}/${item.name}.max-${w}x${Math.round(w * 9 / 16)}.webp?w=${w}&f=webp`}</code>
              <button className="btn secondary sm" onClick={() => {
                navigator.clipboard?.writeText(isHttp ? item.dataUrl!.replace(/w=\d+/, `w=${w}`) : `https://blog.example.co.jp/media/${item.id}/${item.name}.webp?w=${w}&f=webp`).catch(() => {});
                s.flash("success", "変換URLをコピーしました");
              }}><Copy size={13} />URLをコピー</button>
              <h3>srcset プレビュー</h3>
              <div className="srcset-preview">
                {[480, 800, 1200].map((x) => (
                  <figure key={x}><img src={isHttp ? item.dataUrl!.replace(/w=\d+/, `w=${x}`) : mediaSrc(item)} alt={`${x}pxプレビュー`} style={{ width: Math.min(x / 6, 180) }} /><figcaption>{x}w</figcaption></figure>
                ))}
              </div>
            </section>
            <p className="rail-note">作成: {fmtDate(item.createdAt, true)} · 使用箇所: {s.posts.filter((p) => p.featuredId === item.id).length}件のアイキャッチ</p>
          </div>
          <footer className="detail-actions">
            <button className="btn secondary sm" onClick={() => replaceRef.current?.click()}><Upload size={13} />差し替え</button>
            <input ref={replaceRef} type="file" accept="image/*" hidden onChange={(e) => { replaceImage(e.target.files); e.target.value = ""; }} />
            <button className="btn danger sm" onClick={() => {
              const prev = s.media;
              s.setMedia((ms) => ms.filter((m) => m.id !== item.id));
              s.setParams({ sel: "" });
              s.flash("info", `「${item.name}」を削除しました`, () => s.setMedia(prev));
            }}><Trash2 size={13} />削除</button>
          </footer>
        </aside>
      )}

      {bulkAltOpen && (
        <Modal title={`${selected.length}件のaltを一括設定`} onClose={() => setBulkAltOpen(false)}
          footer={<>
            <button className="btn secondary" onClick={() => setBulkAltOpen(false)}>キャンセル</button>
            <button className="btn primary" disabled={!bulkAlt.trim()} onClick={() => {
              s.setMedia((ms) => ms.map((m) => selected.includes(m.id) ? { ...m, alt: bulkAlt.trim() } : m));
              s.log("一括alt設定", "media", selected.join(","), bulkAlt.trim());
              setBulkAltOpen(false); setSelected([]);
              s.flash("success", `${selected.length}件のaltを設定しました`);
            }}>適用</button>
          </>}>
          <Field label="altテキスト"><input autoFocus value={bulkAlt} onChange={(e) => setBulkAlt(e.target.value)} placeholder="例: 秋の手仕事の風景" /></Field>
        </Modal>
      )}
    </div>
  );
}