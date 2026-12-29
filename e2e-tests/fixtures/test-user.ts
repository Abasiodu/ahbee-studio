import { test, expect, type Page } from "@playwright/test";

function sanitizeAuthText(value: string, email: string, password: string) {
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
    test.skip(true, "Test credentials are required; credential values are not reported");
    return;
  }

  let authNetworkDiagnostic = "No failed Supabase password-auth response observed";
  page.on("response", (response) => {
    if (!response.url().includes("/auth/v1/token?grant_type=password") || response.ok()) return;
    void response.json().then((body) => {
      const message = body.msg ?? body.message ?? body.error_description ?? body.error;
      authNetworkDiagnostic = `HTTP ${response.status()}: ${sanitizeAuthText(String(message ?? "No safe error message returned"), email, password)}`;
    }).catch(() => {
      authNetworkDiagnostic = `HTTP ${response.status()}: response body unavailable`;
    });
  });

  await page.goto("/auth/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();

  try {
    await expect(page).toHaveURL(/\/dashboard(?:[/?#]|$)/, { timeout: 45_000 });
  } catch {
    const uiMessage = await page.getByRole("alert").allTextContents()
      .then((messages) => messages.join(" "))
      .catch(() => "No login UI error was rendered");
    throw new Error(`Application login did not reach the dashboard. UI: ${sanitizeAuthText(uiMessage, email, password)} Network: ${authNetworkDiagnostic}`);
  }
}
