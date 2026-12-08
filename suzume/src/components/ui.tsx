import { useId, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { FluentIcon } from "./FluentIcon";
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
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("input, select")?.focus();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected && !opener.matches(":disabled")) {
        opener.focus();
      } else {
        document.getElementById("main-content")?.focus();
      }
    };
  }, []);
  return (
    <dialog className="modal" ref={ref} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}>
      <header className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="閉じる"><FluentIcon name="x" /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
    </dialog>
  );
}

export function StatusBadge({ tone = "neutral", children }: {
  tone?: "neutral" | "success" | "warning";
  children: ReactNode;
}) {
  return <span className="status-badge" data-tone={tone}>{children}</span>;
}

export function InfoBar({ tone, title, children, action }: {
  tone: "warning" | "success" | "error" | "info";
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  const icons = { warning: "shieldWarning", success: "check", error: "x", info: "info" } as const;
  return (
    <div className={`info-bar info-bar-${tone}`}>
      <div className="info-message" role={tone === "error" ? "alert" : "status"}>
        <FluentIcon name={icons[tone]} />
        <div><strong>{title}</strong><p>{children}</p></div>
      </div>
      {action}
    </div>
  );
}

export function Flashbar() {
  const store = useStore();
  const icons = { success: "check", error: "x", warning: "shieldWarning", info: "info" } as const;
  return (
    <div className="flashbar" aria-live="polite" aria-relevant="additions">
      {store.flashes.map((flash) => (
        <div className={`flash flash-${flash.kind}`} key={flash.id}>
          <FluentIcon name={icons[flash.kind]} />
          <span>{flash.text}</span>
          <button className="icon-btn sm" onClick={() => store.dismissFlash(flash.id)} aria-label="閉じる">
            <FluentIcon name="x" />
          </button>
        </div>
      ))}
    </div>
  );
}
