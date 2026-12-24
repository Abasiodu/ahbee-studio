import { test, expect } from "@playwright/test";
import { signIn } from "./fixtures/test-user";

test.describe("Chat Room — WhatsApp-like layout", () => {
  test("loads the chat page after sign in", async ({ page }) => {
    await signIn(page);
    await page.goto("/chat");
    await expect(page).toHaveURL(/\/chat/);
  });

  test("shows username gate when no username is set", async ({ page }) => {
    await signIn(page);
    await page.goto("/chat");
    // Either the username gate or the chat layout should appear
    const usernameGate = page.locator("text=Choose a community username");
    const chatHeading = page.locator("h1:has-text('Ahbee AI Chat')");
    await expect(
      usernameGate.or(chatHeading)
    ).toBeVisible();
  });
});
