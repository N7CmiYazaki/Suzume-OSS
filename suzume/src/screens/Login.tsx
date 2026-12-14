import { Sparrow } from "../components/Design";
import { Button, Input } from "@fluentui/react-components";
import { useEffect, useState } from "react";
import { FluentIcon } from "../components/FluentIcon";
import QRCode from "react-qr-code";
import { api } from "../api/client";
import { useStore } from "../store";

type Step = "checking" | "offline" | "disabled" | "setup" | "password" | "totp" | "enroll" | "recovery" | "codes";

export function LoginScreen() {
  const store = useStore();
  const [step, setStep] = useState<Step>("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [otpauth, setOtpauth] = useState("");
  const [secret, setSecret] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [pendingAuth, setPendingAuth] = useState<{ access_token: string; refresh_token: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [setupKey, setSetupKey] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [saved, setSaved] = useState(false);
  const setup = step === "setup";
  const [deadline, setDeadline] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const challenge = step === "enroll" || step === "totp" || step === "recovery";
  const expired = challenge && remaining === 0;
  useEffect(() => {
    if (!challenge) return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [challenge, deadline]);

  useEffect(() => {
    if (step !== "checking") return;
    let cancelled = false;
    void api.setupStatus().then((result) => {
      if (cancelled) return;
      if (!result.ok || typeof result.data.required !== "boolean") setStep("offline");
      else setStep(!result.data.required ? "password" : result.data.enabled ? "setup" : "disabled");
    });
    return () => { cancelled = true; };
  }, [step]);

  const fail = (message: string) => {
    setError(message);
    setBusy(false);
  };

  const finishApiAuth = async (tokens: { access_token: string; refresh_token: string }) => {
    const me = await api.me(tokens.access_token);
    if (!me.ok) return fail(me.error.message);
    store.setAuth({
      mode: "api",
      email: me.data.email,
      role: me.data.role,
      permissions: me.data.permissions,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
    });
  };

  const submitPassword = async () => {
    setError("");
    if (!email.trim() || !password) return fail("メールアドレスとパスワードを入力してください。");
    if (busy) return;
    if (setup && password !== confirmation) return fail("パスワードが一致しません。");
    setBusy(true);
    if (setup) {
      const created = await api.setup(email.trim(), password, setupKey.trim());
      if (!created.ok) {
        if (created.error.code === "ALREADY_INITIALIZED") {
          setStep("password");
          setSetupKey("");
          setConfirmation("");
          setPassword("");
          return fail("初期設定は完了しています。ログインしてください。");
        }
        return fail(created.error.code === "AUTH_FORBIDDEN" ? "セットアップキーを確認してください。" : created.error.message);
      }
      setStep("password");
      setSetupKey("");
      setConfirmation("");
    }
    const result = await api.login(email.trim(), password);
    if (!result.ok) return fail(result.error.message);
    setChallengeId(result.data.challenge_id);
    let expiry = Date.now() + result.data.expires_in * 1000;
    if (result.data.enrollment_required) {
      const enrollment = await api.enroll(result.data.challenge_id);
      if (!enrollment.ok) return fail(enrollment.error.message);
      expiry = Math.min(expiry, Date.now() + enrollment.data.expires_in * 1000);
      setOtpauth(enrollment.data.otpauth_uri);
      setSecret(enrollment.data.secret_base32);
    }
    setPassword("");
    setBusy(false);
    setDeadline(expiry);
    setRemaining(Math.max(0, Math.ceil((expiry - Date.now()) / 1000)));
    setStep(result.data.enrollment_required ? "enroll" : "totp");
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
    setSecret("");
    setOtpauth("");
    setCode("");
    setError("");
    setPendingAuth({
      access_token: result.data.access_token,
      refresh_token: result.data.refresh_token,
    });
    setRecoveryCodes(result.data.recovery_codes);
    setBusy(false);
    setStep("codes");
  };

  const submitRecovery = async () => {
    setBusy(true);
    const result = await api.recover(challengeId, code);
    if (!result.ok) return fail(result.error.message);
    await finishApiAuth(result.data);
  };

  return (
    <div className="login-screen">
      <div className="login-card">
        <header className="login-brand">
          <Sparrow />
          <div><h1>Suzume.</h1><p>管理コンソール</p></div>
        </header>

        {step === "checking" && <p role="status">初期設定を確認中…</p>}
        {(step === "offline" || step === "disabled") && <section>
          <h2>{step === "disabled" ? "セットアップキーを設定してください" : "管理コンソールを接続する"}</h2>
          <p className="login-hint">{step === "disabled"
            ? "API の環境変数 SUZUME_SETUP_KEY に 32 文字以上のランダムな値を設定し、API を再起動してください。"
            : "このページから認証 API に接続できません。初回は Rust API と管理画面を同じ環境で起動してください。"}</p>
          {step === "offline" && <div className="setup-command">
            <span>リポジトリのルートで API を起動</span>
            <code>./setup-local-env.sh<br />cd suzume/api<br />cargo run --locked</code>
            <span>別のターミナルで管理画面を起動</span>
            <code>cd suzume<br />npm ci<br />npm run dev</code>
            <span>起動後は Vite が表示する URL を開いてください。</span>
          </div>}
          <a className="check-link" href="https://github.com/N7CmiYazaki/Suzume-OSS#セットアップ">セットアップ手順を見る <FluentIcon name="arrowRight" /></a>
          <Button className="login-submit" onClick={() => setStep("checking")}>接続を再確認</Button>
        </section>}
        {(setup || step === "enroll" || step === "codes") && <ol className="setup-progress" aria-label="初期設定の進捗">
          {(["setup", "enroll", "codes"] as const).map((name, index) =>
            <li key={name} aria-current={step === name ? "step" : undefined}>
              {index + 1} {["アカウント", "二要素認証", "復旧コード"][index]}
            </li>)}
        </ol>}
        {(step === "password" || setup) && (
          <form onSubmit={(event) => { event.preventDefault(); void submitPassword(); }}>
            <h2><FluentIcon name="lock" />{setup ? "最初の管理者を作成" : "ログイン"}</h2>
            {setup && <>
              <p className="login-hint">ユーザー管理権限を持つ Administrator を作成します。</p>
              <label className="field">
                <span className="field-name">セットアップキー</span>
                <Input aria-label="セットアップキー" aria-describedby="setup-hint" type="password" autoComplete="off" required value={setupKey}
                  onChange={(event) => setSetupKey(event.target.value)} />
                <small id="setup-hint">API の .env 内の SUZUME_SETUP_KEY</small>
              </label>
            </>}
            <label className="field">
              <span className="field-name">メールアドレス</span>
              <Input size="large" contentBefore={<FluentIcon name="userRound" />}
                type="email" required value={email} onChange={(event) => setEmail(event.target.value)}
                placeholder="admin@example.com" autoComplete="username" autoFocus={!setup} />
            </label>
            <label className="field" htmlFor="login-password">
              <span className="field-name">パスワード</span>
              <Input id="login-password" size="large" contentBefore={<FluentIcon name="lock" />}
                type={showPassword ? "text" : "password"} value={password}
                onChange={(event) => setPassword(event.target.value)}
                required minLength={setup ? 12 : 1} maxLength={256} placeholder={setup ? "12文字以上" : "パスワード"} autoComplete={setup ? "new-password" : "current-password"}
                contentAfter={<button type="button" className="affix-btn" onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? "パスワードを隠す" : "パスワードを表示"}>
                  <FluentIcon name={showPassword ? "eyeOff" : "eye"} />
                </button>} />
            </label>
            {setup && <label className="field">
              <span className="field-name">パスワードの確認</span>
              <Input type="password" required value={confirmation} autoComplete="new-password"
                onChange={(event) => setConfirmation(event.target.value)} />
            </label>}
            {error && <p className="login-error" role="alert">{error}</p>}
            <Button type="submit" appearance="primary" className="btn primary login-submit" disabled={busy}>
              {busy ? "処理中…" : setup ? "管理者を作成して次へ" : "ログイン"}
            </Button>
          </form>
        )}

        {challenge && (expired
          ? <p role="alert" className="login-error">認証の有効期限が切れました。ログインからやり直してください。</p>
          : <p className="challenge-time" role="timer">認証の残り時間　{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</p>)}
        {!expired && step === "totp" && (
          <form onSubmit={(event) => { event.preventDefault(); void submitTotp(); }}>
            <h2><FluentIcon name="smartphone" />二段階認証</h2>
            <p className="login-hint">認証アプリの6桁コードを入力してください。</p>
            <input className="totp-input" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000" aria-label="TOTPコード" />
            {error && <p className="login-error" role="alert">{error}</p>}
            <Button type="submit" appearance="primary" className="btn primary login-submit" disabled={busy || code.length !== 6}>
              {busy ? "検証中…" : "ログイン"}
            </Button>
            <button type="button" className="text-btn" onClick={() => { setStep("recovery"); setCode(""); setError(""); }}>
              <FluentIcon name="keyRound" />リカバリーコードを使用
            </button>
          </form>
        )}

        {!expired && step === "enroll" && (
          <form onSubmit={(event) => { event.preventDefault(); void submitEnrollment(); }}>
            <h2><FluentIcon name="smartphone" />TOTP初期登録</h2>
            <p className="login-hint">認証アプリでQRコードを読み取り、初回コードを入力します。</p>
            <div className="otp-box"><div className="qr-box"><QRCode value={otpauth} size={168} /></div><details><summary>QR コードを読めない場合</summary><p>認証アプリにこのキーを手動で入力してください。</p><code>{secret}</code></details></div>
            <input className="totp-input" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000" aria-label="初回TOTPコード" />
            {error && <p className="login-error" role="alert">{error}</p>}
            <Button type="submit" appearance="primary" className="btn primary login-submit" disabled={busy || code.length !== 6}>
              {busy ? "登録中…" : "登録を確定"}
            </Button>
          </form>
        )}

        {!expired && step === "recovery" && (
          <form onSubmit={(event) => { event.preventDefault(); void submitRecovery(); }}>
            <h2><FluentIcon name="keyRound" />リカバリーコード</h2>
            <p className="login-hint">初回登録時に一度だけ表示されたコードを入力します。</p>
            <input className="totp-input wide" autoFocus value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="XXXX-XXXX" />
            {error && <p className="login-error" role="alert">{error}</p>}
            <Button type="submit" appearance="primary" className="btn primary login-submit" disabled={busy || code.length < 4}>復旧してログイン</Button>
            <button type="button" className="text-btn" onClick={() => { setStep("totp"); setCode(""); }}>
              <FluentIcon name="arrowLeft" />TOTPに戻る
            </button>
          </form>
        )}

        {challenge && <Button appearance="subtle" disabled={busy}
          onClick={() => { setStep("password"); setCode(""); setSecret(""); setOtpauth(""); setError(""); }}>
          ログインに戻る
        </Button>}
        {step === "codes" && (
          <div>
            <h2><FluentIcon name="check" />リカバリーコード</h2>
            <p className="login-hint warning">このコードは一度だけ表示されます。安全な場所へ保存してください。</p>
            <div className="recovery-grid">{recoveryCodes.map((item) => <code key={item}>{item}</code>)}</div>
            <Button className="btn secondary login-submit" onClick={async () => {
              try {
                await navigator.clipboard.writeText(recoveryCodes.join("\n"));
                setCopied(true);
                setError("");
              } catch { setError("コピーできませんでした。コードを手動で保存してください。"); }
            }}><FluentIcon name="copy" />{copied ? "コピーしました" : "すべてコピー"}</Button>
            <label className="saved-codes"><input type="checkbox" checked={saved} onChange={event => setSaved(event.target.checked)} />安全な場所に保存しました</label>
            {error && <p role="alert" className="login-error">{error}</p>}
            <Button appearance="primary" className="btn primary login-submit" disabled={!pendingAuth || !saved}
              onClick={() => { if (pendingAuth) void finishApiAuth(pendingAuth); }}>
              コンソールへ進む
            </Button>
            {error && saved && <Button appearance="subtle" onClick={() => window.location.reload()}>ログインに戻る</Button>}
          </div>
        )}

        <footer className="login-foot">
          <FluentIcon name="shieldCheck" />
          パスワードと認証アプリによる二要素認証
        </footer>
      </div>
    </div>
  );
}
