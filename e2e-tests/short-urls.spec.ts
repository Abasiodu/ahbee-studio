import { test, expect } from "@playwright/test";

test.describe("Short public URLs", () => {
  test("new affiliate registration URL prefills the referral code", async ({ page }) => {
    await page.goto("/register?ref=ODU100");

    await expect(page).toHaveURL(/\/register\?ref=ODU100$/);
    await expect(page.locator("#referral-code")).toHaveValue("ODU100");
  });

  test("legacy /auth/register URL redirects and keeps the referral code", async ({ page }) => {
    await page.goto("/auth/register?ref=ODU100");

    await expect(page).toHaveURL(/\/register\?ref=ODU100$/);
    await expect(page.locator("#referral-code")).toHaveValue("ODU100");
  });

  test("new /invite/:token URL opens the invite page", async ({ page }) => {
    await page.goto("/invite/SHORT77");

    await expect(page).toHaveURL(/\/invite\/SHORT77$/);
    await expect(page.locator("body")).toContainText("Invalid Invite Link");
  });

  test("legacy /chat/invite/:token URL redirects to the short invite URL", async ({ page }) => {
    await page.goto("/chat/invite/LEGACY1");

    await expect(page).toHaveURL(/\/invite\/LEGACY1$/);
    await expect(page.locator("body")).toContainText("Invalid Invite Link");
  });

  test("bare /invite URL shows the invalid invite state instead of hanging", async ({ page }) => {
    await page.goto("/invite");

    await expect(page.locator("body")).toContainText("Invalid Invite Link");
  });
});
