import { useEffect, useState } from "react";
import { Check, KeyRound, Mail, MoreVertical, Pencil, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { api, apiConfigured } from "../api/client";
import { useStore } from "../store";
import { sha256Hex } from "../util";
import type { Locale, Role, UserItem } from "../types";
import { ROLE_LABEL } from "../types";
import { uid } from "../util";
import { Avatar, Field, Menu, Modal } from "../ui";

const ROLES: Role[] = ["super_admin", "admin", "editor", "viewer"];
const ROLE_DESC: Record<Role, string> = {
  super_admin: "全管理機能 (§10.1)",
  admin: "通常の管理機能",
  editor: "記事作成・編集",
  viewer: "閲覧のみ",
};

export function UsersScreen() {
  const s = useStore();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [matrixId, setMatrixId] = useState<string | null>(null);
  const [invite, setInvite] = useState({ name: "", email: "", role: "editor" as Role, password: "" });
  const [resetId, setResetId] = useState<string | null>(null);
  const [resetPw, setResetPw] = useState("");
  const [busy, setBusy] = useState(false);
  const resetUser = s.users.find((x) => x.id === resetId) ?? null;
  const [disableId, setDisableId] = useState<string | null>(null);
  const disableTarget = s.users.find((x) => x.id === disableId) ?? null;
  const matrixUser = s.users.find((u) => u.id === matrixId) ?? null;
  const cats = s.terms.filter((t) => t.kind === "category" && !t.parentId);

  const patchUser = (id: string, partial: Partial<UserItem>) =>
    s.setUsers((us) => us.map((u) => u.id === id ? { ...u, ...partial } : u));

  /* 著者専用アカウント (パスワードなし=ダミー) は既定で一覧に出さない */
  const [showAuthors, setShowAuthors] = useState(false);
  const visibleUsers = s.users.filter((u) => showAuthors || u.hasPassword !== false);

  /* APIモード (アカウント形式): サーバーのユーザー一覧が正。著者プロフィールも
     アカウントに統合されているため、バイライン画面は廃止しここで管理する */
  const apiActive = apiConfigured() && s.auth?.mode === "api";
  const [profileId, setProfileId] = useState<string | null>(null);
  const [profile, setProfile] = useState({ displayName: "", authorTitle: "", bio: "", image: "", imageAlt: "" });
  const profileUser = s.users.find((x) => x.id === profileId) ?? null;

  useEffect(() => {
    if (!apiActive || !s.canAdmin) return;
    let cancelled = false;
    void api.listUsers(s.auth?.accessToken ?? "").then((res) => {
      if (cancelled || !res.ok) return;
      s.setUsers(res.data.map((u, i) => ({
        id: u.id, name: u.display_name || u.email, email: u.email, role: u.role,
        locales: (u.locales?.length ? u.locales : ["ja"]) as Locale[], categories: u.categories ?? [],
        status: u.status === "disabled" ? "disabled" : u.status === "active" ? "active" : "invited",
        hue: i % 8,
        displayName: u.display_name ?? "", authorTitle: u.author_title ?? "", bio: u.bio ?? "",
        image: u.image_url ?? "", imageAlt: u.image_alt ?? "", hasPassword: u.has_password,
      })));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiActive]);

  const pickProfileImage = (f: File | null) => {
    if (!f) return;
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, 256 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      setProfile((fm) => ({ ...fm, image: canvas.toDataURL(f.type === "image/png" ? "image/png" : "image/jpeg", 0.85) }));
    };
    img.src = url;
  };

  const openProfile = (u: UserItem) => {
    setProfile({
      displayName: u.displayName ?? (u.name !== u.email ? u.name : ""), authorTitle: u.authorTitle ?? "",
      bio: u.bio ?? "", image: u.image ?? "", imageAlt: u.imageAlt ?? "",
    });
    setProfileId(u.id);
  };

  return (
    <div className="screen users-screen">
      <div className="page-head">
        <div>
          <p className="eyebrow">Settings / Users &amp; Roles</p>
          <h1>ユーザーとロール</h1>
          <p className="page-desc">ロール × スコープ (サイト × ロケール × カテゴリ) をポリシーJSONとして宣言し、シェルとAPIが同一ソースを読み取ります。著者プロフィール (旧バイライン) もアカウントに統合され、ここで管理します。</p>
        </div>
        <div className="row-btns">
          <button className="btn ghost sm" onClick={() => setShowAuthors((v) => !v)}>{showAuthors ? "著者専用を隠す" : "著者専用を表示"}</button>
          <button className="btn primary" disabled={!s.canAdmin} onClick={() => { setInvite({ name: "", email: "", role: "editor", password: "" }); setInviteOpen(true); }}><UserPlus size={15} />新規ユーザー登録</button>
        </div>
      </div>

      <div className="role-legend">
        {ROLES.map((r) => (
          <span key={r} className="role-chip" title={ROLE_DESC[r]}><ShieldCheck size={12} /><strong>{r}</strong><em>{ROLE_DESC[r]}</em></span>
        ))}
      </div>

      <div className="collection">
        <table className="data-table">
          <thead>
            <tr><th>ユーザー</th><th>ロール</th><th>ロケール</th><th>カテゴリスコープ</th><th>状態</th><th className="actions-col"><span className="sr-only">操作</span></th></tr>
          </thead>
          <tbody>
            {visibleUsers.map((u) => (
              <tr key={u.id}>
                <td>
                  <span className="user-cell">
                    <Avatar name={u.name} hue={u.hue} size={28} />
                    <span><strong>{u.name}</strong><em>{u.email}</em></span>
                  </span>
                </td>
                <td>
                  <select className="role-select" value={u.role} aria-label={`${u.name}のロール`}
                    onChange={async (e) => {
                      const role = e.target.value as Role;
                      if (apiActive) {
                        const res = await api.updateUser(u.id, { role }, s.auth?.accessToken ?? "");
                        if (!res.ok) { s.flash("error", `ロール変更に失敗しました: ${res.error.message}`); return; }
                      }
                      patchUser(u.id, { role }); s.log("権限変更", "user", u.id, `${u.name} → ${role}`); s.flash("success", `${u.name} のロールを ${role} に変更しました`);
                    }}>
                    {ROLES.map((r) => <option key={r} value={r}>{r} — {ROLE_LABEL[r]}</option>)}
                  </select>
                </td>
                <td>{u.locales.map((l) => <span key={l} className="chip info">{l}</span>)}</td>
                <td>{u.categories.length === 0 ? <span className="chip ok">全カテゴリ</span> : u.categories.map((c) => <span key={c} className="chip">{s.termName(c)}</span>)}</td>
                <td><span className={`chip ${u.status === "active" ? "ok" : "warning"}`}>{u.status === "active" ? "アクティブ" : u.status === "disabled" ? "無効" : "招待済み"}</span>{u.hasPassword === false && <span className="chip">著者専用</span>}</td>
                <td className="actions-col">
                  <Menu
                    trigger={<button className="icon-btn sm" aria-label={`${u.name}の操作メニュー`}><MoreVertical size={16} /></button>}
                    items={[
                      { label: "著者プロフィール編集", icon: <Pencil size={14} />, onClick: () => openProfile(u) },
                      { label: "スコープ編集", icon: <ShieldCheck size={14} />, onClick: () => setMatrixId(u.id) },
                      ...(!apiActive ? [{ label: "パスワード再発行", icon: <KeyRound size={14} />, disabled: !s.canAdmin, onClick: () => { setResetId(u.id); setResetPw(""); } }] : []),
                      apiActive
                        ? { label: u.status === "disabled" ? "無効化済み" : "無効化する", icon: <Trash2 size={14} />, danger: true, disabled: u.status === "disabled" || u.email === s.auth?.email, onClick: () => setDisableId(u.id) }
                        : { label: "削除する", icon: <Trash2 size={14} />, danger: true, onClick: () => { const prev = s.users; s.setUsers((us) => us.filter((x) => x.id !== u.id)); s.flash("info", `${u.name} を削除しました`, () => s.setUsers(prev)); } },
                    ]}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {inviteOpen && (
        <Modal title="メンバーを招待" onClose={() => setInviteOpen(false)}
          footer={<>
            <button className="btn secondary" onClick={() => setInviteOpen(false)}>キャンセル</button>
            <button className="btn primary" disabled={busy || !invite.name.trim() || !invite.email.includes("@") || invite.password.length < 12} onClick={async () => {
              setBusy(true);
              // 本番: BFF が PBKDF2 ハッシュで登録し、表示名は著者プロフィールとして保存される
              if (apiActive) {
                const res = await api.createUser({ email: invite.email.trim(), password: invite.password, role: invite.role, display_name: invite.name.trim() }, s.auth?.accessToken ?? "");
                setBusy(false);
                if (!res.ok) { s.flash("error", `登録に失敗しました: ${res.error.message}`); return; }
                const nu: UserItem = { id: res.data.id, name: res.data.display_name || invite.name.trim(), email: invite.email.trim(), role: invite.role, locales: ["ja"], categories: [], status: "active", hue: Math.floor(Math.random() * 8), displayName: res.data.display_name ?? "", authorTitle: res.data.author_title ?? "", bio: res.data.bio ?? "", image: res.data.image_url ?? "", imageAlt: res.data.image_alt ?? "", hasPassword: true };
                s.setUsers((us) => [...us, nu]);
                s.log("ユーザー登録", "user", nu.id, `${nu.name} (${nu.role})`);
                setInviteOpen(false);
                s.flash("success", `${nu.name} を登録しました。初回ログイン時に2FA登録とパスワード変更が必要です`);
                return;
              }
              // ローカル (API未接続): SHA-256ハッシュで保持し、即時ログイン可能
              const hash = await sha256Hex(invite.password);
              const nu: UserItem = { id: uid("u"), name: invite.name.trim(), email: invite.email.trim(), role: invite.role, locales: ["ja"], categories: [], status: "active", hue: Math.floor(Math.random() * 8), passwordHash: hash };
              s.setUsers((us) => [...us, nu]);
              s.log("ユーザー登録", "user", nu.id, `${nu.name} (${nu.role})`);
              setBusy(false);
              setInviteOpen(false);
              s.flash("success", `${nu.name} を登録しました。メールアドレスと初期パスワードでログインできます`);
            }}><Mail size={14} />{busy ? "登録中…" : "登録する"}</button>
          </>}>
          <Field label="名前 (表示名)" hint="ブログの著者名として表示されます"><input autoFocus value={invite.name} onChange={(e) => setInvite({ ...invite, name: e.target.value })} /></Field>
          <Field label="メールアドレス"><input type="email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} placeholder="name@mirai-journal.jp" /></Field>
          <Field label="初期パスワード" hint="12文字以上 (§11.3)">
            <input type="password" value={invite.password} onChange={(e) => setInvite({ ...invite, password: e.target.value })} placeholder="12文字以上の初期パスワード" autoComplete="new-password" />
          </Field>
          <Field label="ロール">
            <select value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value as Role })}>
              {ROLES.filter((r) => r !== "super_admin").map((r) => <option key={r} value={r}>{r} — {ROLE_DESC[r]}</option>)}
            </select>
          </Field>
        </Modal>
      )}

      {disableTarget && (
        <Modal title="ユーザーを無効化" onClose={() => setDisableId(null)}
          footer={<>
            <button className="btn secondary" onClick={() => setDisableId(null)}>キャンセル</button>
            <button className="btn danger" disabled={busy} onClick={async () => {
              setBusy(true);
              const res = await api.disableUser(disableTarget.id, s.auth?.accessToken ?? "");
              setBusy(false);
              if (!res.ok) { s.flash("error", `無効化に失敗しました: ${res.error.message}`); return; }
              patchUser(disableTarget.id, { status: "disabled" });
              s.log("ユーザー無効化", "user", disableTarget.id, disableTarget.name);
              setDisableId(null);
              s.flash("success", `${disableTarget.name} を無効化しました`);
            }}><Trash2 size={14} />{busy ? "処理中…" : "無効化する"}</button>
          </>}>
          <p>「{disableTarget.name}」({disableTarget.email}) を無効化します。本当に無効化しますか？</p>
          <p className="modal-note">無効化するとこのアカウントはログインできなくなり、既存セッションも失効します。著者プロフィールはブログに残ります。自分自身のアカウントは無効化できません。</p>
        </Modal>
      )}

      {profileUser && (
        <Modal title={`${profileUser.name} — 著者プロフィール`} onClose={() => setProfileId(null)}
          footer={<>
            <button className="btn secondary" onClick={() => setProfileId(null)}>キャンセル</button>
            <button className="btn primary" disabled={busy} onClick={async () => {
              setBusy(true);
              if (apiActive) {
                const res = await api.updateUser(profileUser.id, {
                  display_name: profile.displayName.trim(), author_title: profile.authorTitle.trim(),
                  bio: profile.bio.trim(), image_url: profile.image.trim(), image_alt: profile.imageAlt.trim(),
                }, s.auth?.accessToken ?? "");
                setBusy(false);
                if (!res.ok) { s.flash("error", `保存に失敗しました: ${res.error.message}`); return; }
                patchUser(profileUser.id, {
                  name: res.data.display_name || profileUser.email, displayName: res.data.display_name,
                  authorTitle: res.data.author_title, bio: res.data.bio, image: res.data.image_url, imageAlt: res.data.image_alt,
                });
              } else {
                patchUser(profileUser.id, {
                  name: profile.displayName.trim() || profileUser.name, displayName: profile.displayName.trim(),
                  authorTitle: profile.authorTitle.trim(), bio: profile.bio.trim(), image: profile.image.trim(), imageAlt: profile.imageAlt.trim(),
                });
                setBusy(false);
              }
              s.log("著者プロフィール保存", "user", profileUser.id, profile.displayName);
              setProfileId(null);
              s.flash("success", "著者プロフィールを保存しました");
            }}><Check size={14} />{busy ? "保存中…" : "保存"}</button>
          </>}>
          <Field label="表示名" hint="記事の著者名・メンバーページの名前になります"><input autoFocus value={profile.displayName} onChange={(e) => setProfile({ ...profile, displayName: e.target.value })} /></Field>
          <Field label="肩書き"><input value={profile.authorTitle} onChange={(e) => setProfile({ ...profile, authorTitle: e.target.value })} placeholder="例: ライター" /></Field>
          <Field label="自己紹介"><textarea rows={3} value={profile.bio} onChange={(e) => setProfile({ ...profile, bio: e.target.value })} /></Field>
          <Field label="プロフィール画像URL" hint="メンバーページのアバターに使用"><input value={profile.image.startsWith("data:") ? "" : profile.image} onChange={(e) => setProfile({ ...profile, image: e.target.value })} placeholder="https://images.unsplash.com/…" /></Field>
          <div className="icon-upload-row">
            {profile.image && <img src={profile.image} alt="プロフィール画像プレビュー" />}
            <label className="btn mini">ローカル画像を選ぶ<input type="file" accept="image/*" hidden onChange={(e) => { pickProfileImage(e.target.files?.[0] ?? null); e.target.value = ""; }} /></label>
            {profile.image.startsWith("data:") && <span className="login-hint inline">ローカル画像を設定中 (最大256pxに縮小して保存)</span>}
          </div>
          <Field label="画像の代替テキスト"><input value={profile.imageAlt} onChange={(e) => setProfile({ ...profile, imageAlt: e.target.value })} /></Field>
          <p className="modal-note">表示名を変更すると、記事の著者表記も新しい表示名に書き換わります。</p>
        </Modal>
      )}

      {resetUser && (
        <Modal title={`${resetUser.name} — パスワード再発行`} onClose={() => setResetId(null)}
          footer={<>
            <button className="btn secondary" onClick={() => setResetId(null)}>キャンセル</button>
            <button className="btn primary" disabled={resetPw.length < 12} onClick={async () => {
              const hash = await sha256Hex(resetPw);
              patchUser(resetUser.id, { passwordHash: hash });
              s.log("パスワード再発行", "user", resetUser.id, resetUser.name);
              setResetId(null);
              s.flash("success", `${resetUser.name} のパスワードを再発行しました`);
            }}><KeyRound size={14} />再発行</button>
          </>}>
          <Field label="新しいパスワード" hint="12文字以上">
            <input type="password" autoFocus value={resetPw} onChange={(e) => setResetPw(e.target.value)} autoComplete="new-password" />
          </Field>
          <p className="modal-note">再発行後、対象ユーザーは新しいパスワードでログインできます。本番 (API接続時) は本人がパスワード変更APIを利用し、全セッションが失効します (§4.6)。</p>
        </Modal>
      )}

      {matrixUser && (
        <Modal title={`${matrixUser.name} — ロール × スコープマトリクス`} wide onClose={() => setMatrixId(null)}
          footer={<>
            <button className="btn secondary" onClick={() => setMatrixId(null)}>閉じる</button>
            <button className="btn primary" onClick={() => { s.log("スコープ編集", "user", matrixUser.id, `locales=${matrixUser.locales.join("/")} cats=${matrixUser.categories.join("/") || "all"}`); setMatrixId(null); s.flash("success", "スコープポリシーを保存しました"); }}><Check size={14} />保存</button>
          </>}>
          <div className="matrix">
            <table>
              <thead>
                <tr>
                  <th>ロケール \ カテゴリ</th>
                  <th>全カテゴリ</th>
                  {cats.map((c) => <th key={c.id}>{c.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {(["ja", "en"] as Locale[]).map((loc) => {
                  const locOn = matrixUser.locales.includes(loc);
                  return (
                    <tr key={loc}>
                      <th>
                        <label className="matrix-loc">
                          <input type="checkbox" checked={locOn} onChange={() => patchUser(matrixUser.id, { locales: locOn ? matrixUser.locales.filter((l) => l !== loc) : [...matrixUser.locales, loc] })} />
                          {loc}
                        </label>
                      </th>
                      <td>
                        <input type="checkbox" aria-label={`${loc} 全カテゴリ`} disabled={!locOn}
                          checked={locOn && matrixUser.categories.length === 0}
                          onChange={() => patchUser(matrixUser.id, { categories: [] })} />
                      </td>
                      {cats.map((c) => (
                        <td key={c.id}>
                          <input type="checkbox" aria-label={`${loc} ${c.name}`} disabled={!locOn}
                            checked={locOn && (matrixUser.categories.length === 0 || matrixUser.categories.includes(c.id))}
                            onChange={(e) => {
                              const current = matrixUser.categories.length === 0 ? cats.map((x) => x.id) : matrixUser.categories;
                              const next = e.target.checked ? [...new Set([...current, c.id])] : current.filter((x) => x !== c.id);
                              patchUser(matrixUser.id, { categories: next.length === cats.length ? [] : next });
                            }} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="modal-note">チェックを外すとそのスコープの記事はシェルにもAPIにも表示されません (§4ロール / §7-3)。現在のロール: <strong>{matrixUser.role}</strong> — {ROLE_DESC[matrixUser.role]}</p>
        </Modal>
      )}
    </div>
  );
}