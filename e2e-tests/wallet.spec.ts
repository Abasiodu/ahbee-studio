import { test, expect } from "@playwright/test";
import { signIn } from "./fixtures/test-user";

test("wallet page shows funding details and transaction area for a signed-in user", async ({ page }) => {
  await signIn(page);
  await page.goto("/wallet");
  await expect(page.getByRole("heading", { name: "Wallet", exact: true })).toBeVisible();
  await expect(page.getByText("Ahbee Agency Limited")).toBeVisible();
  await expect(page.getByText("Titan Bank")).toBeVisible();
  await expect(page.getByText("0000761355")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Transactions" })).toBeVisible();
});

test("wallet fund form rejects amounts below the server minimum", async ({ page }) => {
  await signIn(page);
  await page.goto("/wallet");
  await page.getByRole("spinbutton", { name: "Funding amount in naira" }).fill("50");
  await page.getByRole("button", { name: "Continue with Paystack" }).click();
  await expect(page.getByText("Enter a whole-naira amount from ₦100 to ₦1,000,000.")).toBeVisible();
});
