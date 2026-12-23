import {useQueryClient} from "@tanstack/react-query"
import { Button, Input, Select } from "@fluentui/react-components";
import { useCallback, useId, useState, type FormEvent } from "react";
import { api, toUser } from "../api/client";
import { useStore } from "../store";
import { ROLE_LABEL, ROLES, type Role } from "../types";
import { FluentIcon } from "./FluentIcon";
import { Field, Modal } from "./ui";

export function InviteUserButton({ disabled = false }: { disabled?: boolean }) {
  const { canManageUsers } = useStore();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (!canManageUsers) return null;

  return (
    <>
      <Button appearance="primary" className="btn primary" disabled={disabled} onClick={() => setOpen(true)}>
        <FluentIcon name="plus" />アカウントを作成
      </Button>
      {open && <InviteUserDialog onClose={close} />}
    </>
  );
}

function InviteUserDialog({ onClose }: { onClose: () => void }) {
  const { auth, canManageUsers, users, setUsers, flash, recordActivity } = useStore();
  const cache=useQueryClient()
  const demo = auth?.mode === "demo";
  const formId = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("editor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !canManageUsers || !auth) return;
    const address = email.trim().toLowerCase();
    setBusy(true);
    setError("");
    try {
      if (demo) {
        if (users.some(user => user.email === address)) {
          setError("このメールアドレスは登録済みです。");
          return;
        }
        setUsers(current => [...current, {
          id: crypto.randomUUID(), email: address, role, permissions: [], status: "active", totpEnabled: false,
        }]);
      } else {
        const result = await api.createUser({ email: address, password, role }, auth.accessToken);
        if (!result.ok) {
          setError(result.error.message);
          return;
        }
        setUsers(current => [...current, toUser(result.data)]);
        void cache.invalidateQueries({queryKey:["users"]})
      }
      recordActivity("userCreated");
      flash("success", `${address} を登録しました。`);
      onClose();
    } catch {
      setError("ユーザーを登録できませんでした。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="アカウントを作成" onClose={onClose}
      footer={<>
        <Button className="btn secondary" onClick={onClose}>キャンセル</Button>
        <Button appearance="primary" className="btn primary" type="submit" form={formId} disabled={busy || !email.trim() || (!demo && password.length < 12)}>
          <FluentIcon name="userPlus" />{busy ? "登録中…" : "アカウントを作成"}
        </Button>
      </>}>
      <form id={formId} onSubmit={(event) => void invite(event)}>
        <Field label="メールアドレス"><Input type="email" required value={email}
          onChange={(event) => setEmail(event.target.value)} placeholder="user@example.com" /></Field>
        {!demo && <Field label="初期パスワード" hint="12文字以上"><Input type="password" minLength={12} required value={password}
          onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" /></Field>}
        <Field label="ロール"><Select value={role} onChange={(event) => setRole(event.target.value as Role)}>
          {ROLES.map((item) => <option key={item} value={item}>{ROLE_LABEL[item]}</option>)}
        </Select></Field>
        <p className="modal-note">{demo
          ? "架空のメールアドレスを入力してください。メールは送信されず、追加内容は再読み込みで消えます。"
          : "初期パスワードは招待する相手に別途共有してください。"}</p>
        {auth?.mode === "api" && <p className="modal-note">初回ログイン時に TOTP 登録が必要です。</p>}
        {error && <p className="login-error" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}
