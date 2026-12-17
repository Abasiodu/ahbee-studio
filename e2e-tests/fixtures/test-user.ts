import { test, expect, type Page } from "@playwright/test";

export async function signIn(page: Page) {
  const email = process.env.DYAD_TEST_USER_EMAIL;
  const password = process.env.DYAD_TEST_USER_PASSWORD;
  test.skip(!email || !password, "Requires an isolated Supabase test user");
  await page.goto("/");
  const response = await page.request.post("https://urkazogwcbpdolklwezk.supabase.co/auth/v1/token?grant_type=password", {
    headers: { apikey: "sb_publishable_dzY9tahuip82T-VObt1FCA_RLLozKcq" },
    data: { email, password },
  });
  expect(response.ok()).toBeTruthy();
  const session = await response.json();
  await page.evaluate((value) => localStorage.setItem("sb-urkazogwcbpdolklwezk-auth-token", JSON.stringify(value)), session);
}
