import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { SolarIcon } from "./SolarIcon";
import { useStore } from "../store";

export function Avatar({ email, size = 30 }: { email: string; size?: number }) {
  return <span className="avatar" style={{ width: size, height: size }} aria-hidden>{email[0]?.toUpperCase() ?? "?"}</span>;
}

export function Field({ label, hint, children }: {
  label: string; hint?: string; children: ReactNode;
}) {
  return (
    <label className="field">
      <span className="field-name">{label}{hint && <em>{hint}</em>}</span>
      {children}
    </label>
  );
}

export function Modal({ title, onClose, children, footer }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    ref.current?.querySelector<HTMLElement>("input, select")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div className="modal" ref={ref} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="閉じる"><SolarIcon name="x" size={17} /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function Flashbar() {
  const store = useStore();
  if (store.flashes.length === 0) return null;
  return (
    <div className="flashbar" aria-live="polite">
      {store.flashes.map((flash) => (
        <div className={`flash flash-${flash.kind}`} key={flash.id}>
          <span>{flash.text}</span>
          <button className="icon-btn sm" onClick={() => store.dismissFlash(flash.id)} aria-label="閉じる">
            <SolarIcon name="x" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
