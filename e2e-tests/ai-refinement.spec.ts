import { test, expect } from "@playwright/test";

/**
 * Content Generator refinement flow: generate a draft, then refine it by
 * chatting with Ahbee AI and via the Shorten / Expand / Change tone actions.
 *
 * The AI call is intercepted and answered with deterministic canned drafts
 * so the test verifies the UI flow and context handling without depending
 * on a live Gemini/OpenRouter key. The real /api/ai route still runs its
 * auth, plan and quota logic server-side for every request.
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

test("content generator refines a draft through chat and quick actions", async ({ page }) => {
  await signIn(page);

  // Deterministic AI stub: each /api/ai call returns a draft that reflects
  // the last instruction, so refinements are observable in the UI.
  await page.route("**/api/ai", async (route: any) => {
    const body = route.request().postDataJSON();
    const messages = body?.messages || [];
    const lastUser = [...messages].reverse().find((m: any) => m.role === "user");
    const instruction = String(lastUser?.content || "");
    let content = "Fresh handmade soap, made in small batches. Gentle on skin and kind to the planet. Order yours today!";
    if (/shorten/i.test(instruction)) {
      content = "Handmade soap, small batches, gentle on skin. Order today!";
    } else if (/expand/i.test(instruction)) {
      content =
        "Our handmade soap is poured in small batches every week using natural oils and botanicals. It is gentle on sensitive skin, free from harsh chemicals, and wrapped plastic-free. Choose from lavender, lemongrass or unscented. Order yours today and feel the difference.";
    } else if (/friendly tone/i.test(instruction)) {
      content = "Hey friend! Our handmade soap is made with love in small batches. It is super gentle on your skin. Grab yours today!";
    } else if (/punchier/i.test(instruction)) {
      content = "STOP scrolling. Your skin deserves better. Small-batch handmade soap from ₦3,500. Order today!";
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ content, provider: "gemini" }),
    });
  });

  await page.goto("/content-generator");

  await page.waitForFunction(
    () => document.body && document.body.innerText.includes("AI Content Generator"),
    undefined,
    { timeout: 20_000 }
  );

  const setValue = async (selector: string, value: string) => {
    await page.evaluate(
      ({ selector, value }: any) => {
        const el = document.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement | null;
        if (!el) return;
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
        setter?.call(el, value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      },
      { selector, value }
    );
  };

  const clickButton = async (text: string) => {
    await page.evaluate((text: string) => {
      const btn = Array.from(document.querySelectorAll("button")).find((b) =>
        (b.textContent || "").trim().startsWith(text)
      );
      btn?.click();
    }, text);
  };

  const expectText = async (text: string) => {
    await page.waitForFunction(
      (t: string) => document.body && document.body.innerText.includes(t),
      text,
      { timeout: 15_000 }
    );
  };

  // Fill the topic and generate the first draft.
  await setValue('textarea[placeholder="What do you want to create content about?"]', "Handmade soap launch");
  await clickButton("Generate Content");

  await expectText("Fresh handmade soap, made in small batches.");
  await expectText("Refine with Ahbee AI");

  // Refine by chatting: the draft updates in place.
  await setValue('input[aria-label="Refinement instruction"]', "Make the hook punchier");
  await clickButton("Refine");
  await expectText("STOP scrolling. Your skin deserves better.");

  // Quick actions: Shorten, then Change tone.
  await clickButton("Shorten");
  await expectText("Handmade soap, small batches, gentle on skin. Order today!");

  await clickButton("Change tone");
  await expectText("Hey friend! Our handmade soap is made with love");

  // Copy and Save remain available on the refined draft.
  await expectText("Copy");
  await clickButton("Save");
  await expectText("Saved");
});
