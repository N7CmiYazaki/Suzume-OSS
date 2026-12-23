import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { TOTP } from "otpauth";

test("初回登録、権限、招待、監査履歴とアカウント設定", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (req) => calls.push(new URL(req.url()).pathname));
  await page.goto("/");
  await page.getByLabel("セットアップキー").fill(process.env.SUZUME_SETUP_KEY!);
  await page.getByPlaceholder("admin@example.com").fill("admin@example.org");
  await page.locator("#login-password").fill("local-password-123");
  await page.getByLabel("パスワードの確認").fill("local-password-123");
  await page.getByRole("button", { name: "管理者を作成して次へ" }).click();
  const secret = await page.locator(".otp-box code").textContent();
  await page
    .getByLabel("初回TOTPコード")
    .fill(new TOTP({ secret: secret! }).generate());
  await page.getByRole("button", { name: "登録を確定" }).click();
  await expect(page.getByText("認証推移（7日間）")).toBeVisible();
  await page.getByRole("button", { name: /横断検索/ }).click();
  await page.keyboard.press("Escape");
  expect(
    calls.filter((x) => x.endsWith("/directory") || x.endsWith("/users")),
  ).toHaveLength(0);
  const navigate = async (id: string) => {
    await page.goto("/#/" + id);
  };
  await navigate("roles");
  await page.getByLabel("ロール名").fill("support");
  await page.getByRole("checkbox", { name: "ユーザーの閲覧" }).check();
  await page.getByText("ロールを保存", { exact: true }).click();
  await expect(
    page.getByRole("columnheader", { name: "support" }),
  ).toBeVisible();
  await navigate("users");
  await page.getByLabel("招待先").fill("guest@example.org");
  await page.getByRole("button", { name: "招待を送信" }).click();
  await expect(page.getByText(/開発用リンク/)).toBeVisible();
  await page.getByRole("button", { name: "取り消し" }).click();
  await expect(page.getByRole("button", { name: "取り消し" })).toHaveCount(0);
  await page.getByLabel("招待先").fill("invited@example.org");
  await page.getByRole("button", { name: "招待を送信" }).click();
  const text = await page.getByText(/開発用リンク/).innerText();
  const invited = await page.context().newPage();
  await invited.goto(text.match(/http[^\s]+/)![0]);
  await invited.locator("[name=password]").fill("new-local-password-123");
  await invited.getByRole("button", { name: "設定してログイン画面へ" }).click();
  await expect(invited.locator("#login-password")).toBeVisible();
  await invited.close();
  await page.getByLabel("ユーザーを検索").fill("invited");
  await page.getByRole("button", { name: "invited@example.org" }).click();
  await page.getByRole("dialog").getByRole("combobox").selectOption("support");
  await expect(page.getByRole("cell", { name: "support" })).toBeVisible();
  await navigate("audit");
  await expect(page.getByRole("cell", { name: "invite_cancel" })).toBeVisible();
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV" }).click();
  expect((await file).suggestedFilename()).toEqual("audit.csv");
  await navigate("account");
  await expect(page.getByText(/2fa_confirm/)).toBeVisible();
  const scan = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    scan.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
});
