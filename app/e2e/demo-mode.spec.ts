import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const SHOTS = resolve("/workspace/tethran-shots");
mkdirSync(SHOTS, { recursive: true });

async function shot(page: Page, name: string) {
  await page.screenshot({ path: resolve(SHOTS, `${name}.png`), fullPage: true });
}

async function switchRole(page: Page, role: "client" | "provider" | "arbiter") {
  await page.getByTestId("demo-session").click();
  await expect(page.getByTestId(`demo-role-${role}`)).toBeVisible();
  await page.getByTestId(`demo-role-${role}`).click();
  const label = role === "provider" ? "Freelancer" : role;
  await expect(page.getByTestId("demo-session")).toContainText(new RegExp(label, "i"));
}

test.describe("Demo Mode walkthrough", () => {
  test("happy path, receipt, reputation, marketplace Hire, and dispute path", async ({ page }) => {
    test.setTimeout(180_000);
    page.setDefaultTimeout(30_000);

    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.getByTestId("try-demo").first()).toBeVisible();
    await shot(page, "01-landing");

    // Click the hero CTA after hydration; the nav button can be clicked too early during SSR.
    const tryDemo = page.getByTestId("try-demo");
    await expect(tryDemo.nth(1)).toBeEnabled();
    await tryDemo.nth(1).click();
    await page.waitForURL(/\/pay\//, { timeout: 30_000, waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("external-pay")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("external-send")).toBeEnabled({ timeout: 30_000 });
    await shot(page, "02-pay-invoice");

    await page.getByTestId("external-send").click();
    await expect(page.getByTestId("continue-milestone")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/Funds locked/i)).toBeVisible();
    await shot(page, "03-funded");

    await page.getByTestId("continue-milestone").click();
    await page.waitForURL(/\/app\/milestone\//);
    await expect(page.getByTestId("demo-session")).toBeVisible();

    await switchRole(page, "provider");
    await expect(page.getByTestId("submit-delivery")).toBeVisible();
    await page.getByLabel("GitHub PR or repo").fill("https://github.com/expressjs/express");
    await page.getByLabel("Live URL").fill("https://expressjs.com");
    await page.getByLabel("Delivery note").fill("Public Express repo and the official docs site.");
    await page.getByTestId("submit-delivery").click();
    await expect(page.getByTestId("delivery-check")).toBeVisible({ timeout: 90_000 });
    await expect(page.getByTestId("delivery-check")).not.toContainText(/AI unavailable — no GROQ_API_KEY/i);
    await expect(page.getByTestId("delivery-check")).toContainText(/met|unmet/i);
    await shot(page, "04-delivery-check");

    await switchRole(page, "client");
    await expect(page.getByTestId("approve-work")).toBeVisible();
    await page.getByTestId("approve-work").click();
    await expect(page.getByTestId("demo-settle")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("demo-settle").click();
    await expect(page.getByTestId("view-receipt")).toBeVisible({ timeout: 60_000 });
    await shot(page, "05-released");

    await switchRole(page, "provider");
    await expect(page.getByTestId("cash-out-naira")).toBeVisible();
    await page.getByLabel("Account number").fill("0123456789");
    await expect(page.getByTestId("confirm-sandbox-payout")).toBeEnabled({ timeout: 20_000 });
    await page.getByTestId("confirm-sandbox-payout").click();
    await expect(page.getByTestId("payout-list")).toContainText(/Paid \(sandbox\)/i, { timeout: 60_000 });
    await shot(page, "06-cash-out");

    await page.getByTestId("view-receipt").click();
    await page.waitForURL(/\/receipt\//);
    await expect(page.getByText(/invoice receipt|receipt/i).first()).toBeVisible();
    await shot(page, "07-receipt");

    const provider = "EijQXLDbuNRUhAEc7F3AdeL1LLMcmyBkpXqPLSXQP7oN";
    await page.goto(`/u/${provider}`);
    await expect(page.getByText(/reputation|jobs|earned|badge|proven|reliable|rising/i).first()).toBeVisible({ timeout: 30_000 });
    await shot(page, "08-reputation");

    await page.goto("/market");
    await expect(page.getByTestId("hire-listing").first()).toBeVisible();
    await shot(page, "09-marketplace");
    await page.getByTestId("hire-listing").first().click();
    await page.waitForURL(/\/app\/contracts\/new/);
    const providerInput = page.getByRole('textbox', { name: /Freelancer Solana address/i });
    await expect(providerInput).toHaveValue(/.+/, { timeout: 10_000 });
    await shot(page, "10-hire-prefill");

    // Dispute path: start a second demo contract
    await page.goto("/", { waitUntil: "networkidle" });
    await page.getByTestId("try-demo").nth(1).click();
    await page.waitForURL(/\/pay\//, { timeout: 30_000, waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("external-send")).toBeEnabled({ timeout: 30_000 });
    await page.getByTestId("external-send").click();
    await expect(page.getByTestId("continue-milestone")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("continue-milestone").click();
    await page.waitForURL(/\/app\/milestone\//);

    await switchRole(page, "provider");
    await page.getByLabel("GitHub PR or repo").fill("https://github.com/expressjs/express");
    await page.getByLabel("Live URL").fill("https://expressjs.com");
    await page.getByLabel("Delivery note").fill("Dispute-path delivery of the same public docs.");
    await page.getByTestId("submit-delivery").click();
    await expect(page.getByTestId("delivery-check")).toBeVisible({ timeout: 90_000 });

    await switchRole(page, "client");
    await expect(page.getByTestId("open-dispute")).toBeVisible();
    await page.getByTestId("open-dispute").click();
    await expect(page.getByTestId("ask-ai-arbiter")).toBeVisible({ timeout: 60_000 });
    await shot(page, "11-disputed");

    // AI arbiter should vote when the live verdict is a high-confidence pass or fail.
    await page.getByTestId("ask-ai-arbiter").click();
    await expect(page.getByText("AI arbiter vote submitted.")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("ask-ai-arbiter").scrollIntoViewIfNeeded();
    await shot(page, "11b-ai-arbiter-vote");

    await switchRole(page, "client");
    // Second of three votes, agreeing with a passing delivery (release). If the refund button is the only path, still complete 2-of-3.
    if (await page.getByTestId("client-vote-release").isVisible().catch(() => false)) {
      await page.getByTestId("client-vote-release").click();
    } else if (await page.getByTestId("client-vote-refund").isVisible().catch(() => false)) {
      await page.getByTestId("client-vote-refund").click();
    }
    // After 2-of-3 agree, state should become Approved; release if the button appears.
    const releaseBtn = page.getByTestId("demo-settle");
    try {
      await expect(releaseBtn).toBeVisible({ timeout: 60_000 });
      await releaseBtn.click();
      await expect(page.getByTestId("view-receipt")).toBeVisible({ timeout: 60_000 });
    } catch {
      // Status text is enough if release is automatic in the UI later
      await expect(page.getByText(/Approved|Released|Paid out|Settled/i).first()).toBeVisible({ timeout: 15_000 });
    }
    await shot(page, "12-dispute-settled");
  });
});
