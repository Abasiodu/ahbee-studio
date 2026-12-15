import { test, expect } from "@playwright/test";

/**
 * Integrations page: a signed-in user sees simple Connect cards and one
 * chooser dialog with Google, Facebook, Instagram, TikTok, LinkedIn and
 * email options. Uses the Dyad-provisioned isolated test user when available.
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
        apikey:
          "sb_publishable_dzY9tahuip82T-VObt1FCA_RLLozKcq",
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

test("integrations page shows simple connect choices for all providers", async ({ page }) => {
  await signIn(page);

  await page.goto("/integrations");

  await page.waitForFunction(
    () => document.body && document.body.innerText.includes("Google Analytics"),
    undefined,
    { timeout: 20_000 }
  );

  const text = await page.evaluate(() => document.body.innerText);

  expect(text).toContain("Google Analytics");
  expect(text).toContain("Google Search Console");
  expect(text).toContain("Facebook");
  expect(text).toContain("Instagram");
  expect(text).toContain("TikTok");
  expect(text).toContain("LinkedIn");
  expect(text).toContain("Email Marketing");
  expect(text).toContain("Connect an account");
  expect(text).toContain("Connect with Google");
  expect(text).toContain("Connect with Facebook");
  expect(text).toContain("Connect with Instagram");
  expect(text).toContain("Connect your Sender, Brevo or MailerLite account");
  expect(text).toContain("What is an API key, in plain words?");

  expect(text).not.toContain("Request Connection");
  expect(text).not.toContain("Connect via Meta");
  expect(text).not.toContain("Email Marketing (Resend)");
});
