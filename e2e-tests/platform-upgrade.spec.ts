import { test, expect, type Page } from "@playwright/test";
import { signIn } from "./fixtures/test-user";

async function click(page: Page, label: string) {
  await page.waitForFunction((text) => Array.from(document.querySelectorAll("button")).some((button) => button.textContent?.includes(text) && !button.disabled), label);
  await page.evaluate((text) => Array.from(document.querySelectorAll("button")).find((button) => button.textContent?.includes(text) && !button.disabled)?.click(), label);
}

async function enter(page: Page, fields: Record<string, string>) {
  await page.waitForFunction((selectors) => selectors.every((selector) => document.querySelector(selector)), Object.keys(fields));
  await page.evaluate((values) => {
    for (const [selector, value] of Object.entries(values)) {
      const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
      const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(field, value);
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }, fields);
}

test("signup prefills an affiliate link and rejects an unknown affiliate code", async ({ page }) => {
  const code = `INVALID${Date.now()}`;
  await page.goto(`/auth/register?ref=${code}`);
  await page.waitForFunction((code) => document.querySelector<HTMLInputElement>("#referral-code")?.value === code, code);
  await enter(page, { "#fullName": "Referral Test", "#email": `${code.toLowerCase()}@example.com`, "#password": "NoSignup!2026" });
  const result = page.waitForResponse((response) => response.url().endsWith("/rpc/referral_code_is_active"));
  const valid = await page.evaluate(() => {
    const form = document.querySelector("#referral-code")?.closest("form");
    const valid = form?.checkValidity();
    if (valid) form?.requestSubmit();
    return valid;
  });
  expect(valid, "the form must pass native validation before checking the referral").toBe(true);
  const response = await result;
  expect(response.status()).toBe(200);
  await expect(page.getByText("This affiliate code is invalid or inactive.")).toHaveCount(1);
});

test("mobile community preserves the six channels and can post a live channel message", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page);
  await page.goto("/chat");
  await enter(page, { "#chat-username": `test_${Date.now()}` });
  await click(page, "Save username");
  for (const name of ["General", "AI Discussions", "Business Ideas", "Digital Marketing", "SEO and Growth", "Technology"]) {
    await expect(page.getByText(name, { exact: true })).toHaveCount(1);
  }
  await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>("h3, p, span")).find((item) => item.textContent === "General")?.click());
  const content = `Hello from the test room ${Date.now()}`;
  await enter(page, { 'textarea[aria-label="Message"]': content });
  await page.evaluate(() => document.querySelector<HTMLButtonElement>('button[aria-label="Send message"]')?.click());
  await expect(page.getByText(content, { exact: true })).toHaveCount(1);
});

test("community members can start and comment on a discussion", async ({ page }) => {
  await signIn(page);
  await page.goto("/chat");
  await enter(page, { "#chat-username": "discussion_" + Date.now() });
  await click(page, "Save username");
  await click(page, "Discussions");
  const title = "Discussion " + Date.now();
  await enter(page, { 'input[aria-label="Discussion title"]': title, 'textarea[aria-label="Discussion topic"]': "What should we discuss next?" });
  await click(page, "Start discussion");
  await enter(page, { 'textarea[aria-label="Comment"]': "Planning a follow-up discussion." });
  await click(page, "Post comment");
  await expect(page.getByText("Planning a follow-up discussion.", { exact: true })).toHaveCount(1);
});

test("Paystack rejects unsigned webhooks and does not verify an empty payment reference", async ({ request }) => {
  const webhook = await request.post("/api/billing/paystack/webhook", { data: { event: "charge.success", data: { reference: "not-a-payment" } } });
  expect(webhook.status()).toBe(401);
  const verify = await request.get("/api/billing/paystack/verify", { maxRedirects: 0 });
  expect(verify.status()).toBe(302);
  expect(verify.headers().location).toBe("/pricing?checkout=failed");
});

for (const [price, link] of [["$5", "https://paystack.shop/pay/0t29g2whbh"], ["$10", "https://paystack.shop/pay/1mubyrn-tr"]]) {
  test(`the ${price} plan opens its original hosted Paystack page`, async ({ page }) => {
    await signIn(page);
    await page.route(link, (route) => route.fulfill({ status: 200, contentType: "text/plain", body: "Hosted checkout intercepted before payment" }));
    await page.goto("/pricing");
    await click(page, `Checkout with Paystack (${price}/mo)`);
    await expect(page).toHaveURL(link);
  });
}
