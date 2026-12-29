import { test, expect, type Page } from "@playwright/test";

function sanitizedAuthMessage(value: unknown, email: string, password: string) {
  if (typeof value !== "string") return "No safe error message returned";
  return value
    .replaceAll(email, "[email redacted]")
    .replaceAll(password, "[password redacted]")
    .replace(/\bBearer\s+\S+/gi, "Bearer [token redacted]")
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[credential redacted]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 180);
}

export async function signIn(page: Page) {
  const email = process.env.DYAD_TEST_USER_EMAIL?.trim();
  const password = process.env.DYAD_TEST_USER_PASSWORD;
  if (!email || !password) {
    test.skip(true, "Requires DYAD_TEST_USER_EMAIL and DYAD_TEST_USER_PASSWORD (values are not reported)");
    return;
  }

  await page.goto("/auth/login");
  const authResponsePromise = page.waitForResponse(
    (response) => response.url().includes("/auth/v1/token?grant_type=password"),
    { timeout: 30_000 }
  );
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  const response = await authResponsePromise.catch(() => {
    throw new Error("Supabase password sign-in returned no authentication response within 30 seconds; credential values are redacted.");
  });
  if (!response.ok()) {
    let message: unknown;
    try {
      const body = await response.json();
      message = body.msg ?? body.message ?? body.error_description ?? body.error;
    } catch {
      message = null;
    }
    throw new Error(`Supabase password sign-in failed (HTTP ${response.status()}): ${sanitizedAuthMessage(message, email, password)}`);
  }

  await expect(page).toHaveURL(/\/dashboard(?:[/?#]|$)/, { timeout: 30_000 });
}
