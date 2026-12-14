import WinInfoBar from "@evanpatchouli/react-winui/info-bar";
import { Avatar as FluentAvatar } from "@fluentui/react-components";
import { useId, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { FluentIcon } from "./FluentIcon";
import { useStore } from "../store";

export function Avatar({ email, size = 32 }: { email: string; size?: 28 | 32 }) {
  return <FluentAvatar color="neutral" size={size} name={email} initials={email[0]?.toUpperCase()} aria-hidden />;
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

export function Modal({ title, onClose, children, footer, variant = "dialog" }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; variant?: "dialog" | "drawer";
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
    <dialog className={variant === "drawer" ? "modal detail-drawer" : "modal"} ref={ref} aria-labelledby={titleId}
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

export function StatusBadge({ tone, children }: {
  tone?: "neutral" | "success" | "warning" | "error";
  children: ReactNode;
}) {
  return <span className={tone ? "status-badge" : "status-badge attribute-badge"} data-tone={tone}>{children}</span>;
}

export const notificationIcons = { warning: "shieldWarning", success: "check", error: "x", info: "info" } as const;

export function InfoBar({ tone, title, children, action }: {
  tone: "warning" | "success" | "error" | "info";
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <WinInfoBar open closable={false} className="info-bar" severity={tone === "info" ? "informational" : tone}
      title={title} message={children} action={action} />
  );
}

export function Flashbar() {
  const store = useStore();
  return (
    <div className="flashbar" aria-live="polite" aria-relevant="additions">
      {store.flashes.map((flash) => (
        <div className={`flash flash-${flash.kind}`} key={flash.id}>
          <FluentIcon name={notificationIcons[flash.kind]} />
          <span>{flash.text}</span>
          <button className="icon-btn sm" onClick={() => store.dismissFlash(flash.id)} aria-label="閉じる">
            <FluentIcon name="x" />
          </button>
        </div>
      ))}
    </div>
  );
}
