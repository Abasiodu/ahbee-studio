import { test, expect } from "@playwright/test";

/**
 * Public homepage and signed-in template/advertising surfaces.
 * Homepage checks run without auth. Template and advertising checks use
 * the Dyad-provisioned isolated test user when available.
 */

async function signIn(page: any) {
  const email = process.env.DYAD_TEST_USER_EMAIL;
  const password = process.env.DYAD_TEST_USER_PASSWORD;
  test.skip(!email || !password, "No isolated test user provisioned for this run");

  const baseURL = process.env.DYAD_TEST_BASE_URL || "http://localhost:42103";
  const origin = new URL(baseURL).origin;

  await page.goto("/");
  const signInRes = await page.request.post(
    "https://urkazogwcbpdolklwezk.supabase.co/auth/v1/token?grant_type=password",
    {
      headers: {
        apikey: "sb_publishable_dzY9tahuip82T-VObt1FCA_RLLozKcq",
        "Content-Type": "application/json",
        origin,
        referer: `${origin}/`,
      },
      data: { email, password },
    }
  );
  expect(signInRes.ok(), `programmatic sign-in failed: ${signInRes.status()}`).toBeTruthy();
  const session = await signInRes.json();

  await page.evaluate((s: any) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("sb-") && k.endsWith("-auth-token"));
    const storageKey = key || "sb-urkazogwcbpdolklwezk-auth-token";
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        access_token: s.access_token,
        refresh_token: s.refresh_token,
        expires_at: s.expires_at,
        expires_in: s.expires_in,
        token_type: s.token_type,
        user: s.user,
      })
    );
  }, session);

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/dashboard/, { timeout: 15_000 });
}

test("homepage explains the assistant, templates and advertising in plain words", async ({ page }) => {
  await page.goto("/");

  await page.waitForFunction(
    () => document.body && document.body.innerText.includes("Marketing work"),
    undefined,
    { timeout: 20_000 }
  );

  const text = await page.evaluate(() => document.body.innerText);
  expect(text).toContain("Ahbee AI assistant");
  expect(text).not.toContain("Powered by Gemini");
  expect(text).toContain("five pages and ten sections");
  expect(text).toContain("Ahbee Advertising");
  expect(text).toContain("Sponsored");
  expect(text).toContain("Create account");
});

test("website builder templates show five pages and ten sections", async ({ page }) => {
  await signIn(page);
  await page.goto("/website-builder");

  await page.waitForFunction(
    () => document.body && document.body.innerText.includes("Browse Templates"),
    undefined,
    { timeout: 20_000 }
  );

  await page.evaluate(() => {
    const btn = Array.from(document.querySelectorAll("button")).find((b) =>
      (b.textContent || "").includes("Browse Templates")
    );
    btn?.click();
  });

  await page.waitForFunction(
    () => document.body && document.body.innerText.includes("Agency Navy"),
    undefined,
    { timeout: 20_000 }
  );

  const text = await page.evaluate(() => document.body.innerText);
  expect(text).toContain("5 pages");
  expect(text).toContain("50 sections");
});

test("Ahbee Advertising page lets a user upload and preview an ad between text", async ({ page }) => {
  await signIn(page);
  await page.goto("/brand-spotlight");

  await page.waitForFunction(
    () => document.body && document.body.innerText.includes("Ahbee Advertising"),
    undefined,
    { timeout: 20_000 }
  );

  await page.evaluate(() => {
    const setValue = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      setter?.call(el, value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const title = document.getElementById("ad-title") as HTMLInputElement | null;
    const desc = document.getElementById("ad-desc") as HTMLTextAreaElement | null;
    if (title) setValue(title, "Test handmade soap");
    if (desc) setValue(desc, "Gentle soap made in small batches for sensitive skin.");
  });

  await page.waitForFunction(
    () => document.body && document.body.innerText.includes("Test handmade soap"),
    undefined,
    { timeout: 10_000 }
  );

  const text = await page.evaluate(() => document.body.innerText);
  expect(text).toContain("How it looks between text");
  expect(text).toContain("Sponsored");
  expect(text).toContain("Publish ad");
});
