import { Sparrow } from "../components/Design";
import { Button, Input } from "@fluentui/react-components";
import { useEffect, useState } from "react";
import { FluentIcon } from "../components/FluentIcon";
import QRCode from "react-qr-code";
import { api } from "../api/client";
import { useStore } from "../store";
import { authenticatePasskey } from "../api/webauthn";

const workers = import.meta.env.VITE_WORKERS === "true";
type Step = "checking" | "offline" | "disabled" | "setup" | "password" | "totp" | "enroll" | "recovery-request" | "recovery-complete";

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
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [setupKey, setSetupKey] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [recoveryDetails, setRecoveryDetails] = useState("");
  const [recoveryToken, setRecoveryToken] = useState("");
  const [recoverySubmitted, setRecoverySubmitted] = useState(false);
  const setup = step === "setup";
  const [deadline, setDeadline] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const challenge = step === "enroll" || step === "totp";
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

  const finishApiAuth = async (tokens: {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  }) => {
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
      permissions: me.data.permissions,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      accessTokenExpiresAt: Date.now() + tokens.expires_in * 1000,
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
    await finishApiAuth(result.data);
  };

  const submitPasskey = async () => {
    if (!email.trim()) return fail("パスキーを使用するメールアドレスを入力してください。");
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const start = await api.startPasskeyAuthentication(email.trim());
      if (!start.ok) return fail(start.error.message);
      const credential = await authenticatePasskey(start.data.public_key);
      const finish = await api.finishPasskeyAuthentication(start.data.challenge_id, credential);
      if (!finish.ok) return fail(finish.error.message);
      await finishApiAuth(finish.data);
    } catch (reason) {
      fail(reason instanceof DOMException && reason.name === "NotAllowedError"
        ? "パスキー認証がキャンセルされました。"
        : reason instanceof Error ? reason.message : "パスキー認証を開始できませんでした。");
    }
  };

  const submitRecoveryRequest = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    const result = await api.requestRecovery(email.trim(), recoveryDetails.trim());
    if (!result.ok) return fail(result.error.message);
    setBusy(false);
    setRecoverySubmitted(true);
  };

  const submitRecovery = async () => {
    if (busy) return;
    if (password !== confirmation) return fail("新しいパスワードが一致しません。");
    setBusy(true);
    setError("");
    const result = await api.completeRecovery(recoveryToken.trim(), password);
    if (!result.ok) return fail(result.error.message);
    setBusy(false);
    setRecoveryToken("");
    setPassword("");
    setConfirmation("");
    setStep("password");
    fail("認証情報を更新しました。新しいパスワードでログインしてください。");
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
          <p className="login-hint">{workers ? "Worker のストレージ接続、SUZUME_SETUP_KEY と ENCRYPTION_KEY を確認してください。" : step === "disabled"
            ? "API の環境変数 SUZUME_SETUP_KEY に 32 文字以上のランダムな値を設定し、API を再起動してください。"
            : "このページから認証 API に接続できません。初回は Rust API と管理画面を同じ環境で起動してください。"}</p>
          {!workers && step === "offline" && <div className="setup-command">
            <span>リポジトリのルートで API を起動</span>
            <code>./setup-local-env.sh<br />cd suzume/api<br />cargo run --locked</code>
            <span>別のターミナルで管理画面を起動</span>
            <code>cd suzume<br />npm ci<br />npm run dev</code>
            <span>起動後は Vite が表示する URL を開いてください。</span>
          </div>}
          <a className="check-link" href="https://github.com/N7CmiYazaki/Suzume-OSS#セットアップ">セットアップ手順を見る <FluentIcon name="arrowRight" /></a>
          <Button className="login-submit" onClick={() => setStep("checking")}>接続を再確認</Button>
        </section>}
        {(setup || step === "enroll") && <ol className="setup-progress" aria-label="初期設定の進捗">
          {(["setup", "enroll"] as const).map((name, index) =>
            <li key={name} aria-current={step === name ? "step" : undefined}>
              {index + 1} {["アカウント", "二要素認証"][index]}
            </li>)}
        </ol>}
        {(step === "password" || setup) && (
          <form onSubmit={(event) => { event.preventDefault(); void submitPassword(); }}>
            <h2><FluentIcon name="lock" />{setup ? "最初の管理者を作成" : "ログイン"}</h2>
            {store.authNotice && <p className="login-hint warning" role="alert">{store.authNotice}</p>}
            {setup && <>
              <p className="login-hint">ユーザー管理権限を持つ Administrator を作成します。</p>
              <label className="field">
                <span className="field-name">セットアップキー</span>
                <Input aria-label="セットアップキー" aria-describedby="setup-hint" type="password" autoComplete="off" required value={setupKey}
                  onChange={(event) => setSetupKey(event.target.value)} />
                <small id="setup-hint">{workers?"Worker の SUZUME_SETUP_KEY":"API の .env 内の SUZUME_SETUP_KEY"}</small>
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
            {!workers && !setup && <>
              <Button type="button" className="login-submit" disabled={busy} onClick={() => void submitPasskey()}>
                <FluentIcon name="keyRound" />パスキーでログイン
              </Button>
              <div className="login-recovery-links">
                <button type="button" className="text-btn" onClick={() => { setStep("recovery-request"); setError(""); setRecoverySubmitted(false); }}>
                  アカウントを復旧する
                </button>
                <button type="button" className="text-btn" onClick={() => { setStep("recovery-complete"); setError(""); }}>
                  復旧トークンを受領済み
                </button>
              </div>
            </>}
          </form>
        )}

        {step === "recovery-request" && <form onSubmit={(event) => { event.preventDefault(); void submitRecoveryRequest(); }}>
          <h2><FluentIcon name="shieldCheck" />アカウント復旧を申請</h2>
          <p className="login-hint">申請後、管理者が登録情報に基づいて本人確認を行います。連絡可能な方法も記載してください。</p>
          <label className="field">
            <span className="field-name">メールアドレス</span>
            <Input type="email" required minLength={3} value={email} onChange={(event) => setEmail(event.target.value)} autoFocus />
          </label>
          <label className="field">
            <span className="field-name">復旧が必要な理由と連絡先</span>
            <textarea required minLength={10} maxLength={1000} rows={4} value={recoveryDetails}
              onChange={(event) => setRecoveryDetails(event.target.value)} />
          </label>
          {recoverySubmitted && <p className="login-hint" role="status">申請を受け付けました。管理者から本人確認の連絡があります。</p>}
          {error && <p className="login-error" role="alert">{error}</p>}
          <Button type="submit" appearance="primary" className="btn primary login-submit" disabled={busy || recoverySubmitted}>
            {busy ? "送信中…" : "復旧を申請"}
          </Button>
        </form>}

        {step === "recovery-complete" && <form onSubmit={(event) => { event.preventDefault(); void submitRecovery(); }}>
          <h2><FluentIcon name="keyRound" />新しい認証情報を設定</h2>
          <p className="login-hint">管理者から受領した15分有効の復旧トークンと、新しいパスワードを入力してください。</p>
          <label className="field">
            <span className="field-name">復旧トークン</span>
            <Input type="password" required minLength={32} value={recoveryToken} onChange={(event) => setRecoveryToken(event.target.value)} autoFocus />
          </label>
          <label className="field">
            <span className="field-name">新しいパスワード</span>
            <Input type="password" required minLength={12} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" />
          </label>
          <label className="field">
            <span className="field-name">新しいパスワードの確認</span>
            <Input type="password" required minLength={12} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" />
          </label>
          {error && <p className="login-error" role="alert">{error}</p>}
          <Button type="submit" appearance="primary" className="btn primary login-submit" disabled={busy}>認証情報を更新</Button>
        </form>}

        {challenge && (expired
          ? <p role="alert" className="login-error">認証の有効期限が切れました。ログインからやり直してください。</p>
          : <p className="challenge-time" role="timer">認証の残り時間　{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}</p>)}
        {!expired && step === "totp" && (
          <form onSubmit={(event) => { event.preventDefault(); void submitTotp(); }}>
            <h2><FluentIcon name="smartphone" />二段階認証</h2>
            <p className="login-hint">認証アプリの6桁コードを入力してください。端末を紛失した場合は管理者にご連絡ください。</p>
            <input className="totp-input" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000" aria-label="TOTPコード" />
            {error && <p className="login-error" role="alert">{error}</p>}
            <Button type="submit" appearance="primary" className="btn primary login-submit" disabled={busy || code.length !== 6}>
              {busy ? "検証中…" : "ログイン"}
            </Button>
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

        {(challenge || step === "recovery-request" || step === "recovery-complete") && <Button appearance="subtle" disabled={busy}
          onClick={() => { setStep("password"); setCode(""); setSecret(""); setOtpauth(""); setError(""); }}>
          ログインに戻る
        </Button>}
        <footer className="login-foot">
          <FluentIcon name="shieldCheck" />
          {workers ? "パスワードと認証アプリによる二要素認証" : "パスワード、パスキー、認証アプリによる多要素認証"}
        </footer>
      </div>
    </div>
  );
}
