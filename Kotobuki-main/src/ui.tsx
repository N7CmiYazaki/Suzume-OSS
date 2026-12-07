import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, ChevronDown, X } from "lucide-react";
import type { PostStatus } from "./types";
import { STATUS_LABEL } from "./types";

/* ---------- ステータスチップ (色以外にアイコン/テキストで二重符号化 §6.5) ---------- */
const STATUS_ICON: Record<PostStatus, string> = {
  draft: "◌", in_review: "◎", approved: "✓", scheduled: "◷", live: "●", archived: "▣",
};
export function StatusChip({ status, small }: { status: PostStatus; small?: boolean }) {
  return (
    <span className={`status-chip st-${status} ${small ? "sm" : ""}`} title={status === "live" ? "公開中。編集は下書きに反映されます" : STATUS_LABEL[status]}>
      <i aria-hidden>{STATUS_ICON[status]}</i>{STATUS_LABEL[status]}
    </span>
  );
}

export function Avatar({ name, hue = 0, size = 28 }: { name: string; hue?: number; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4, background: `var(--pc-hue-${(hue % 8) + 1})` }} aria-hidden>
      {name.slice(0, 1)}
    </span>
  );
}

export function Kbd({ children }: { children: ReactNode }) { return <kbd className="kbd">{children}</kbd>; }

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label}
      className={`toggle ${checked ? "on" : ""}`} onClick={() => onChange(!checked)}>
      <span className="toggle-thumb">{checked && <Check size={10} />}</span>
    </button>
  );
}

/* ---------- Collection preferences (Cloudscape語法: 件数・折返し・縞模様・密度・列の表示/並び順) ---------- */
export interface CollectionPrefsValue {
  pageSize: number; wrapLines: boolean; striped: boolean; density: "regular" | "compact"; columns: string[];
}
export function CollectionPreferences({ columnDefs, value, pageSizes, onConfirm, onReset, onClose }: {
  columnDefs: { id: string; label: string }[]; value: CollectionPrefsValue; pageSizes: number[];
  onConfirm: (v: CollectionPrefsValue) => void; onReset: () => void; onClose: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const shown = draft.columns.filter((c) => columnDefs.some((d) => d.id === c));
  const hidden = columnDefs.filter((d) => !shown.includes(d.id)).map((d) => d.id);
  const label = (id: string) => columnDefs.find((d) => d.id === id)?.label ?? id;
  const move = (id: string, delta: number) => setDraft((d) => {
    const cols = [...shown]; const i = cols.indexOf(id); const j = i + delta;
    if (j < 0 || j >= cols.length) return d;
    [cols[i], cols[j]] = [cols[j], cols[i]];
    return { ...d, columns: cols };
  });
  const toggle = (id: string) => setDraft((d) => ({ ...d, columns: shown.includes(id) ? shown.filter((c) => c !== id) : [...shown, id] }));
  return (
    <Modal title="表示設定 (Collection preferences)" onClose={onClose}
      footer={<>
        <button className="btn ghost" style={{ marginRight: "auto" }} onClick={() => { onReset(); onClose(); }}>既定に戻す</button>
        <button className="btn secondary" onClick={onClose}>キャンセル</button>
        <button className="btn primary" onClick={() => { onConfirm({ ...draft, columns: shown }); onClose(); }}>確定</button>
      </>}>
      <div className="cp-grid">
        <section>
          <h3 className="cp-h">ページサイズ</h3>
          {pageSizes.map((n) => (
            <label key={n} className="cp-radio"><input type="radio" name="cp-size" checked={draft.pageSize === n} onChange={() => setDraft({ ...draft, pageSize: n })} />{n} 件</label>
          ))}
          <h3 className="cp-h">行の密度</h3>
          <label className="cp-radio"><input type="radio" name="cp-density" checked={draft.density === "regular"} onChange={() => setDraft({ ...draft, density: "regular" })} />標準 (行高 48px)</label>
          <label className="cp-radio"><input type="radio" name="cp-density" checked={draft.density === "compact"} onChange={() => setDraft({ ...draft, density: "compact" })} />コンパクト (36px)</label>
          <h3 className="cp-h">オプション</h3>
          <div className="toggle-row"><span>行を折り返す<em>長い値を省略せず複数行で表示</em></span><Toggle checked={draft.wrapLines} onChange={(v) => setDraft({ ...draft, wrapLines: v })} label="行を折り返す" /></div>
          <div className="toggle-row"><span>縞模様の行<em>奇数行に背景色を付ける</em></span><Toggle checked={draft.striped} onChange={(v) => setDraft({ ...draft, striped: v })} label="縞模様の行" /></div>
        </section>
        <section>
          <h3 className="cp-h">表示する列と並び順</h3>
          <ul className="cp-cols">
            <li className="fixed"><input type="checkbox" checked disabled aria-label="タイトル (固定)" /><span>タイトル</span><em>固定</em></li>
            {shown.map((id, i) => (
              <li key={id}>
                <input type="checkbox" checked aria-label={`${label(id)}を表示`} onChange={() => toggle(id)} />
                <span>{label(id)}</span>
                <button className="icon-btn sm" disabled={i === 0} onClick={() => move(id, -1)} aria-label={`${label(id)}を上へ`}><ArrowUp size={13} /></button>
                <button className="icon-btn sm" disabled={i === shown.length - 1} onClick={() => move(id, 1)} aria-label={`${label(id)}を下へ`}><ArrowDown size={13} /></button>
              </li>
            ))}
            {hidden.map((id) => (
              <li key={id} className="off"><input type="checkbox" checked={false} aria-label={`${label(id)}を表示`} onChange={() => toggle(id)} /><span>{label(id)}</span></li>
            ))}
          </ul>
        </section>
      </div>
    </Modal>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-name">{label}{hint && <em>{hint}</em>}</span>
      {children}
    </label>
  );
}

/* ---------- モーダル ---------- */
export function Modal({ title, onClose, children, footer, wide }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onCloseRef.current(); };
    window.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLElement>("input, textarea, select")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="閉じる"><X size={17} /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

/* ---------- 削除の二重確認 (§記事削除は2回確認) ---------- */
export function DeleteConfirmModal({ name, onCancel, onConfirm }: {
  name: string; onCancel: () => void; onConfirm: () => void;
}) {
  const [step, setStep] = useState(1);
  return (
    <Modal title="記事の削除" onClose={onCancel}
      footer={<>
        <button className="btn secondary" onClick={onCancel}>キャンセル</button>
        {step === 1
          ? <button className="btn danger" onClick={() => setStep(2)}>削除する</button>
          : <button className="btn danger" onClick={onConfirm}>完全に削除する</button>}
      </>}>
      {step === 1
        ? <p className="modal-note">「{name}」を削除します。本当に削除しますか？</p>
        : <p className="modal-note">最終確認です。この操作は取り消せません。本当に削除しますか？</p>}
    </Modal>
  );
}

/* ---------- 空状態 ---------- */
export function Empty({ icon, title, body, action }: { icon: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <span className="empty-icon">{icon}</span>
      <strong>{title}</strong>
      {body && <p>{body}</p>}
      {action}
    </div>
  );
}

/* ---------- ドロップダウンメニュー ---------- */
export function Menu({ trigger, items, align = "right" }: {
  trigger: ReactNode;
  items: { label: string; icon?: ReactNode; danger?: boolean; disabled?: boolean; onClick: () => void }[];
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  /* ポップは position:fixed でビューポート基準に配置する。
     .collection (overflow:hidden) やテーブルの内側で生成しても枠で切られない。
     下に収まらない場合は上に開き、左右はビューポート内にクランプする */
  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const anchor = ref.current;
    const pop = popRef.current;
    if (!anchor || !pop) return;
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth;
    const h = pop.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = align === "right" ? r.right - w : r.left;
    left = Math.min(Math.max(8, left), Math.max(8, vw - w - 8));
    let top = r.bottom + 6;
    if (top + h > vh - 8 && r.top - 6 - h >= 8) top = r.top - 6 - h;
    if (top + h > vh - 8) top = Math.max(8, vh - 8 - h);
    setPos({ top, left });
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      <span onClick={() => setOpen((v) => !v)}>{trigger}</span>
      {open && (
        <div className={`menu-pop ${align}`} role="menu" ref={popRef}
          style={pos ? { top: pos.top, left: pos.left } : { top: -9999, left: -9999, visibility: "hidden" }}>
          {items.map((it, i) => (
            <button key={i} role="menuitem" disabled={it.disabled} className={it.danger ? "danger" : ""}
              onClick={() => { setOpen(false); it.onClick(); }}>
              {it.icon}{it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- ドラッグ並替 (HTML5 DnD) ---------- */
export function useDragReorder<T extends { id: string }>(items: T[], onReorder: (next: T[]) => void) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const handlers = (id: string) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => { setDragId(id); e.dataTransfer.effectAllowed = "move"; },
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); if (id !== dragId) setOverId(id); },
    onDragLeave: () => setOverId((v) => (v === id ? null : v)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      if (!dragId || dragId === id) { setDragId(null); setOverId(null); return; }
      const next = [...items];
      const from = next.findIndex((x) => x.id === dragId);
      const to = next.findIndex((x) => x.id === id);
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      onReorder(next);
      setDragId(null); setOverId(null);
    },
    onDragEnd: () => { setDragId(null); setOverId(null); },
    "data-drag": dragId === id ? "dragging" : overId === id ? "over" : undefined,
  });
  return { handlers, dragId };
}

/* ---------- スコープピッカー等の小型セレクト ---------- */
export function Picker({ value, options, onChange, label, icon }: {
  value: string; options: { value: string; label: string }[];
  onChange: (v: string) => void; label: string; icon?: ReactNode;
}) {
  return (
    <label className="picker" title={label}>
      {icon}
      <span className="picker-label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown size={13} aria-hidden />
    </label>
  );
}