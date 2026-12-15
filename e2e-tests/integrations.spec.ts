import { test, expect } from "@playwright/test";

/**
 * Integrations page: a signed-in user sees one-click Connect cards for
 * Google Analytics, Google Search Console, Meta/Facebook, Instagram and
 * the Resend email provider — with no "Request Connection" or setup-step
 * flows. Uses the Dyad-provisioned isolated test user when available.
 */

async function signIn(page: any) {
  const email = process.env.DYAD_TEST_USER_EMAIL;
  const password = process.env.DYAD_TEST_USER_PASSWORD;
  test.skip(!email || !password, "No isolated test user provisioned for this run");

  // Sign in programmatically against the app's own Supabase auth endpoint,
  // then seed the session into localStorage so the app boots signed-in.
  // (Driving the login form proved unreliable in this test environment.)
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

test("integrations page shows one-click connect cards for all providers", async ({ page }) => {
  await signIn(page);

  await page.goto("/integrations");

  // NOTE: this test environment's Playwright injected script throws on
  // visibility/aria checks ("Cannot read property 'call' of undefined"),
  // so assertions use DOM text content instead of toBeVisible().
  await page.waitForFunction(
    () => document.body && document.body.innerText.includes("Google Analytics"),
    undefined,
    { timeout: 20_000 }
  );

  const text = await page.evaluate(() => document.body.innerText);

  // All five providers are presented as linkable accounts.
  expect(text).toContain("Google Analytics");
  expect(text).toContain("Google Search Console");
  expect(text).toContain("Meta & Facebook");
  expect(text).toContain("Instagram");
  expect(text).toContain("Email Marketing (Resend)");

  // Real connect actions exist (no request/setup flows).
  expect(text).toContain("Connect Google Account");
  expect(text).toContain("Connect with Facebook");
  expect(text).toContain("Connect via Meta");
  expect(text).toContain("Connect Email Provider");

  // The old request-connection flow is gone.
  expect(text).not.toContain("Request Connection");
  expect(text).not.toContain("Pending setup");
});
