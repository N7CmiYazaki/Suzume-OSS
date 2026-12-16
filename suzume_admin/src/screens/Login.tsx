import { useState } from "react";
import { Eye, EyeOff, Lock, ShieldCheck, Smartphone, UserRound } from "lucide-react";
import QRCode from "react-qr-code";
import { api, apiConfigured } from "../api/client";
import { useStore } from "../store";
import type { AuthState } from "../types";
import { sha256Hex } from "../util";

type Step = "password" | "totp" | "enroll";

export function LoginScreen() {
  const store = useStore();
  const [step, setStep] = useState<Step>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [otpauth, setOtpauth] = useState("");
  const [secret, setSecret] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [lockUntil, setLockUntil] = useState(0);

  const fail = (message: string) => {
    setError(message);
    setBusy(false);
  };

  const finishApiAuth = async (tokens: { access_token: string; refresh_token: string }) => {
    const me = await api.me(tokens.access_token);
    if (!me.ok) {
      setStep("password");
      setPassword("");
      setCode("");
      setOtpauth("");
      setSecret("");
      return fail(me.error.message);
    }
    store.setAuth({
      mode: "api",
      email: me.data.email,
      role: me.data.role,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
    });
  };

  const submitPassword = async () => {
    setError("");
    if (!email.trim() || !password) return fail("メールアドレスとパスワードを入力してください。");
    if (Date.now() < lockUntil) return fail("試行上限のため一時的にロックされています。60秒後に再試行してください。");
    setBusy(true);

    if (apiConfigured()) {
      const result = await api.login(email.trim(), password);
      if (!result.ok) return fail(result.error.message);
      setChallengeId(result.data.challenge_id);
      setBusy(false);
      setStep(result.data.enrollment_required ? "enroll" : "totp");
      if (result.data.enrollment_required) {
        const enrollment = await api.enroll(result.data.challenge_id);
        if (!enrollment.ok) return fail(enrollment.error.message);
        setOtpauth(enrollment.data.otpauth_uri);
        setSecret(enrollment.data.secret_base32);
      }
      return;
    }

    await new Promise((resolve) => window.setTimeout(resolve, 350));
    const account = store.users.find((user) =>
      user.email.toLowerCase() === email.trim().toLowerCase() && user.status === "active"
    );
    const passwordHash = await sha256Hex(password);
    if (!account || account.passwordHash !== passwordHash) {
      const next = attempts + 1;
      setAttempts(next);
      setBusy(false);
      if (next >= 5) setLockUntil(Date.now() + 60_000);
      return fail("メールアドレスかパスワードが正しくありません。");
    }
    setAttempts(0);
    store.setAuth({ mode: "demo", email: account.email, role: account.role } satisfies AuthState);
  };

  const submitTotp = async () => {
    setBusy(true);
    const result = await api.verify(challengeId, code);
    if (!result.ok) return fail(result.error.message);
    await finishApiAuth(result.data);
  };

  const submitEnrollment = async () => {
    setBusy(true);
    const result = await api.confirm(challengeId, code);
    if (!result.ok) return fail(result.error.message);
    await finishApiAuth(result.data);
  };

  return (
    <div className="login-screen">
      <div className="login-card">
        <header className="login-brand">
          <span className="brand-mark large" aria-hidden>雀</span>
          <div><h1>Suzume<span>.</span></h1><p>Admin foundation</p></div>
        </header>

        {step === "password" && (
          <form onSubmit={(event) => { event.preventDefault(); void submitPassword(); }}>
            <h2><Lock size={16} />ログイン</h2>
            <label className="field">
              <span className="field-name">メールアドレス</span>
              <span className="input-affix">
                <UserRound size={15} />
                <input value={email} onChange={(event) => setEmail(event.target.value)}
                  placeholder="admin@example.com" autoComplete="username" autoFocus />
              </span>
            </label>
            <label className="field">
              <span className="field-name">パスワード</span>
              <span className="input-affix">
                <Lock size={15} />
                <input type={showPassword ? "text" : "password"} value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="パスワード" autoComplete="current-password" />
                <button type="button" className="affix-btn" onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "パスワードを隠す" : "パスワードを表示"}>
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </span>
            </label>
            {error && <p className="login-error" role="alert">{error}</p>}
            <button className="btn primary login-submit" disabled={busy || Date.now() < lockUntil}>
              {busy ? "認証中…" : "ログイン"}
            </button>
          </form>
        )}

        {step === "totp" && (
          <form onSubmit={(event) => { event.preventDefault(); void submitTotp(); }}>
            <h2><Smartphone size={16} />二段階認証</h2>
            <p className="login-hint">認証アプリの6桁コードを入力してください。端末を紛失した場合は管理者にご連絡ください。</p>
            <input className="totp-input" inputMode="numeric" autoFocus value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000" aria-label="TOTPコード" />
            {error && <p className="login-error" role="alert">{error}</p>}
            <button className="btn primary login-submit" disabled={busy || code.length !== 6}>
              {busy ? "検証中…" : "ログイン"}
            </button>
          </form>
        )}

        {step === "enroll" && (
          <form onSubmit={(event) => { event.preventDefault(); void submitEnrollment(); }}>
            <h2><Smartphone size={16} />TOTP初期登録</h2>
            <p className="login-hint">認証アプリでQRコードを読み取り、初回コードを入力します。</p>
            <div className="otp-box"><div className="qr-box"><QRCode value={otpauth} size={168} /></div><code>{secret}</code></div>
            <input className="totp-input" inputMode="numeric" autoFocus value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000" aria-label="初回TOTPコード" />
            {error && <p className="login-error" role="alert">{error}</p>}
            <button className="btn primary login-submit" disabled={busy || code.length !== 6}>
              {busy ? "登録中…" : "登録を確定"}
            </button>
          </form>
        )}

        <footer className="login-foot">
          <ShieldCheck size={13} />
          {apiConfigured()
            ? "Argon2id · TOTP (RFC 6238) · JWT / Refresh rotation"
            : "デモ: admin@example.com / dev-only-password-123"}
        </footer>
      </div>
    </div>
  );
}
