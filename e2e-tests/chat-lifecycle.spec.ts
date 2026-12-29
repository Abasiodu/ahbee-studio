import { test, expect, type Page } from "@playwright/test";
import { signIn } from "./fixtures/test-user";

test.use({ trace: "off", screenshot: "off" });

async function openChat(page: Page) {
  await signIn(page);
  await page.goto("/chat");
  const chatNavigation = page.getByRole("button", { name: "Channels" }).first();
  if (!(await chatNavigation.isVisible().catch(() => false))) {
    test.skip(true, "Test user is not entitled to Chatroom or has not completed profile setup");
    return;
  }
  await chatNavigation.click();
}

async function measureChatWidths(page: Page) {
  return page.evaluate(() => {
    const viewportWidth = document.documentElement.clientWidth;
    const chat = document.querySelector("section.flex.h-dvh") as HTMLElement | null;
    const inspected = [document.documentElement, document.body, chat, ...(chat ? Array.from(chat.querySelectorAll<HTMLElement>("*")) : [])]
      .filter((element): element is HTMLElement => Boolean(element))
      .map((element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return {
          tag: element.tagName,
          className: typeof element.className === "string" ? element.className : "",
          clientWidth: element.clientWidth,
          scrollWidth: element.scrollWidth,
          left: rect.left,
          right: rect.right,
          overflowX: style.overflowX,
          display: style.display,
          flex: style.flex,
          gridTemplateColumns: style.gridTemplateColumns,
        };
      });
    return { viewportWidth, documentScrollWidth: document.documentElement.scrollWidth, inspected };
  });
}

test.describe("Chatroom lifecycle and responsive layout", () => {
  for (const width of [360, 390, 768, 1024, 1440]) {
    test(`does not overflow horizontally at ${width}px`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width, height: 844 });
      await openChat(page);
      const metrics = await measureChatWidths(page);
      expect(metrics.documentScrollWidth, JSON.stringify(metrics, null, 2)).toBeLessThanOrEqual(metrics.viewportWidth);
      const visibleEscapes = metrics.inspected.filter((element) =>
        element.right > metrics.viewportWidth + 1 && element.overflowX === "visible"
      );
      expect(visibleEscapes, JSON.stringify(visibleEscapes, null, 2)).toEqual([]);
    });
  }

  test("keeps a channel, draft, and scrollable layout stable across refresh and focus for 60 seconds", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openChat(page);
    const channel = page.locator("div.cursor-pointer.rounded-xl").first();
    if (!(await channel.isVisible().catch(() => false))) {
      test.skip(true, "No accessible channel is available to the test user");
      return;
    }
    const channelName = (await channel.innerText()).trim();
    await channel.click();
    const composer = page.getByRole("textbox", { name: "Message" });
    await expect(composer).toBeVisible();
    await composer.fill("draft survives background billing refresh");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForTimeout(60_000);
    await expect(composer).toHaveValue("draft survives background billing refresh");
    await expect(page.getByText(channelName.split("\n")[0], { exact: true }).last()).toBeVisible();
    const metrics = await measureChatWidths(page);
    expect(metrics.documentScrollWidth, JSON.stringify(metrics, null, 2)).toBeLessThanOrEqual(metrics.viewportWidth);
  });

  test("keeps a direct message, draft, and viewport width stable across background refreshes", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openChat(page);
    await page.getByRole("button", { name: "Messages" }).click();
    const conversation = page.locator('button:has(p.text-sm.font-medium)').first();
    if (!(await conversation.isVisible().catch(() => false))) {
      test.skip(true, "Test user has no existing direct-message conversation");
      return;
    }
    await conversation.click();
    const composer = page.getByRole("textbox", { name: "Message" });
    await expect(composer).toBeVisible();
    await composer.fill("DM draft survives background billing refresh");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await page.waitForTimeout(60_000);
    await expect(composer).toHaveValue("DM draft survives background billing refresh");
    const metrics = await measureChatWidths(page);
    expect(metrics.documentScrollWidth, JSON.stringify(metrics, null, 2)).toBeLessThanOrEqual(metrics.viewportWidth);
  });
});
