import { useEffect, useState } from "react";
import { ArrowLeft, Check, Copy, Eye, EyeOff, KeyRound, Lock, ShieldCheck, Smartphone, UserRound } from "lucide-react";
import QRCode from "react-qr-code";
import { api, apiConfigured } from "../api/client";
import { findAccount, INITIAL_PASSWORD } from "../data";
import { sha256Hex } from "../util";
import { useStore } from "../store";
import type { Role } from "../types";

type Step = "password" | "totp" | "enroll" | "recovery" | "codes";

const MAX_ATTEMPTS = 5;
const LOCK_SECONDS = 60;

export function LoginScreen() {
  const s = useStore();
  const [step, setStep] = useState<Step>("password");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [otpauth, setOtpauth] = useState("");
  const [secret, setSecret] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [pendingAuth, setPendingAuth] = useState<{ access_token?: string; refresh_token?: string; email?: string; role?: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [lockUntil, setLockUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [forgot, setForgot] = useState(false);

  const locked = now < lockUntil;
  useEffect(() => {
    if (!locked) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [locked]);

  const fail = (message: string) => { setError(message); setBusy(false); };

  const finishAuth = (data: { access_token?: string; refresh_token?: string; email?: string; role?: string }, fallbackEmail: string) => {
    if (data.access_token) {
      const token = data.access_token;
      s.setAuth({ mode: "api", email: fallbackEmail, role: "editor", accessToken: token, refreshToken: data.refresh_token });
      void api.me(token).then((me) => {
        if (me.ok) s.setAuth({ mode: "api", email: me.data.email, role: me.data.role, accessToken: token, refreshToken: data.refresh_token });
      });
    } else {
      // BFFモード: トークンはCookie/KV側。ロールはBFFが返す
      s.setAuth({ mode: "api", email: data.email ?? fallbackEmail, role: (data.role ?? "editor") as Role });
    }
  };

  /* パスワード認証: API接続時はHerokuへ、未接続時はローカル検証。
     ロールはアカウントに紐づき、ログイン時に選択しない。 */
  const submitPassword = async () => {
    setError(""); setForgot(false);
    if (locked) return;
    if (!identifier.trim() || !password) {
      return fail("メールアドレス (またはユーザー名) とパスワードを入力してください。");
    }
    setBusy(true);

    if (apiConfigured()) {
      const res = await api.login({ email: identifier.trim(), password });
      if (!res.ok) return fail(res.error.message);
      setChallengeId(res.data.challenge_id);
      setBusy(false);
      setStep(res.data.enrollment_required ? "enroll" : "totp");
      if (res.data.enrollment_required) {
        const enroll = await api.enroll2fa(res.data.challenge_id);
        if (!enroll.ok) return fail(enroll.error.message);
        setOtpauth(enroll.data.otpauth_uri);
        setSecret(enroll.data.secret_base32);
      }
      return;
    }

    // ローカル検証 (§5.3 準拠: アカウント存在を推測させない共通エラー + 試行制限)
    await new Promise((r) => setTimeout(r, 450));
    const account = findAccount(identifier, s.users);
    const inputHash = await sha256Hex(password);
    const passwordOk = account
      ? (account.passwordHash ? account.passwordHash === inputHash : password === INITIAL_PASSWORD)
      : false;
    if (!account || !passwordOk) {
      const next = attempts + 1;
      setAttempts(next);
      if (next >= MAX_ATTEMPTS) {
        setLockUntil(Date.now() + LOCK_SECONDS * 1000);
        setNow(Date.now());
        setBusy(false);
        return fail(`ログイン試行回数が上限に達しました。${LOCK_SECONDS}秒後に再度お試しください。`);
      }
      return fail("メールアドレス (またはユーザー名) かパスワードが正しくありません。");
    }
    setAttempts(0);
    s.setAuth({ mode: "demo", email: account.email, role: account.role });
    setBusy(false);
  };

  const submitTotp = async () => {
    setError(""); setBusy(true);
    const res = await api.verify2fa({ challenge_id: challengeId, code });
    if (!res.ok) return fail(res.error.message);
    finishAuth(res.data, identifier);
    setBusy(false);
  };

  const submitConfirm = async () => {
    setError(""); setBusy(true);
    const res = await api.confirm2fa(challengeId, code);
    if (!res.ok) return fail(res.error.message);
    setRecoveryCodes(res.data.recovery_codes ?? []);
    /* リカバリーコードをユーザーが保管するまで認証を確定しない
       (確定すると画面が切り替わり、コードが二度と表示できなくなるため) */
    setPendingAuth(res.data);
    setBusy(false);
    setStep("codes");
  };

  const submitRecovery = async () => {
    setError(""); setBusy(true);
    const res = await api.recovery({ challenge_id: challengeId, code });
    if (!res.ok) return fail(res.error.message);
    finishAuth(res.data, identifier);
    setBusy(false);
  };

  const copyCodes = () => {
    navigator.clipboard?.writeText(recoveryCodes.join("\n")).catch(() => {});
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };

  const lockRemain = Math.max(0, Math.ceil((lockUntil - now) / 1000));

  return (
    <div className="login-screen">
      <div className="login-card">
        <header className="login-brand">
          <span className="brand-seal lg" aria-hidden>寿</span>
          <div>
            <h1>Kotobuki<span>.</span></h1>
            <p>MIRAI JOURNAL 管理コンソール</p>
          </div>
        </header>

        {step === "password" && (
          <form onSubmit={(e) => { e.preventDefault(); void submitPassword(); }}>
            <h2><Lock size={16} />ログイン</h2>
            <label className="field">
              <span className="field-name">メールアドレス または ユーザー名</span>
              <span className="input-affix">
                <UserRound size={15} aria-hidden />
                <input value={identifier} onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="mail@example.com" autoComplete="username" autoFocus />
              </span>
            </label>
            <label className="field">
              <span className="field-name">パスワード</span>
              <span className="input-affix">
                <Lock size={15} aria-hidden />
                <input type={showPassword ? "text" : "password"} value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="パスワードを入力" autoComplete="current-password" />
                <button type="button" className="affix-btn" onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "パスワードを非表示" : "パスワードを表示"}>
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </span>
            </label>
            {error && <p className="login-error" role="alert">{error}</p>}
            {forgot && (
              <p className="login-note slim">
                <ShieldCheck size={14} />
                <span>パスワードの再設定は管理者 (super_admin) にご依頼ください。Heroku API 接続時は「ユーザーとロール」から再発行できます。</span>
              </p>
            )}
            <button className="btn primary login-submit" disabled={busy || locked}>
              {busy ? "認証中…" : locked ? `ロック中 (${lockRemain}秒)` : "ログイン"}
            </button>
            <div className="login-links">
              <button type="button" className="text-btn" onClick={() => setForgot((v) => !v)}>パスワードをお忘れですか?</button>
              {apiConfigured() && <span className="login-hint inline">次: 二段階認証 (TOTP)</span>}
            </div>

          </form>
        )}

        {step === "totp" && (
          <form onSubmit={(e) => { e.preventDefault(); void submitTotp(); }}>
            <h2><Smartphone size={16} />二段階認証</h2>
            <p className="login-hint">認証アプリの6桁コードを入力してください。</p>
            <input className="totp-input" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric" autoFocus placeholder="000000" aria-label="TOTPコード" />
            {error && <p className="login-error" role="alert">{error}</p>}
            <button className="btn primary login-submit" disabled={busy || code.length !== 6}>{busy ? "検証中…" : "ログイン"}</button>
            <button type="button" className="text-btn" onClick={() => { setStep("recovery"); setCode(""); setError(""); }}>
              <KeyRound size={13} />リカバリーコードを使用
            </button>
          </form>
        )}

        {step === "enroll" && (
          <form onSubmit={(e) => { e.preventDefault(); void submitConfirm(); }}>
            <h2><Smartphone size={16} />2FA初期登録</h2>
            <p className="login-hint">認証アプリで QR コードを読み取ってください。初回コード検証で有効化されます (§4.4)。</p>
            <div className="otp-box">
              <div className="qr-box"><QRCode value={otpauth} size={176} /></div>
              <span className="field-name">シークレット (手動登録用 — アプリのキー欄にはこちらだけを入力)</span>
              <code>{secret}</code>
            </div>
            <input className="totp-input" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric" autoFocus placeholder="000000" aria-label="初回TOTPコード" />
            {error && <p className="login-error" role="alert">{error}</p>}
            <button className="btn primary login-submit" disabled={busy || code.length !== 6}>{busy ? "検証中…" : "登録を確定"}</button>
          </form>
        )}

        {step === "recovery" && (
          <form onSubmit={(e) => { e.preventDefault(); void submitRecovery(); }}>
            <h2><KeyRound size={16} />リカバリーコード</h2>
            <p className="login-hint">登録時に一度だけ表示されたコードを入力 (1回限り有効 §4.5)。</p>
            <input className="totp-input wide" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())}
              autoFocus placeholder="XXXX-XXXX" aria-label="リカバリーコード" />
            {error && <p className="login-error" role="alert">{error}</p>}
            <button className="btn primary login-submit" disabled={busy || code.length < 4}>{busy ? "検証中…" : "ログイン"}</button>
            <button type="button" className="text-btn" onClick={() => { setStep("totp"); setCode(""); setError(""); }}>
              <ArrowLeft size={13} />TOTPに戻る
            </button>
          </form>
        )}

        {step === "codes" && (
          <div>
            <h2><Check size={16} />リカバリーコード</h2>
            <p className="login-hint warn-text">このコードは一度だけ表示されます。安全な場所に保管してください。</p>
            <div className="recovery-grid">
              {recoveryCodes.map((c) => <code key={c}>{c}</code>)}
            </div>
            <button className="btn secondary login-submit" onClick={copyCodes}>
              <Copy size={14} />{copied ? "コピーしました" : "すべてコピー"}
            </button>
            <button className="btn primary login-submit" onClick={() => { if (pendingAuth) finishAuth(pendingAuth, identifier); }}>
              保存しました。コンソールへ進む
            </button>
          </div>
        )}

        <footer className="login-foot">
          {apiConfigured()
            ? "Workers BFF (api.mgtc.jp) · PBKDF2 · TOTP (RFC 6238) · セッション 7日"
            : "Kotobuki Console · ローカル認証 (API未接続) · 5回失敗で60秒ロック"}
        </footer>
      </div>
    </div>
  );
}