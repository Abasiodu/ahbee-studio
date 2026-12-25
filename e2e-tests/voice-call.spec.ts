import { expect, test, type Page } from "@playwright/test";

const projectId = "urkazogwcbpdolklwezk";
const publishableKey = "sb_publishable_dzY9tahuip82T-VObt1FCA_RLLozKcq";
const authUrl = `https://${projectId}.supabase.co/auth/v1/token?grant_type=password`;

async function signIn(page: Page, email: string, password: string): Promise<string> {
  await page.goto("/");
  const response = await page.request.post(authUrl, {
    headers: { apikey: publishableKey },
    data: { email, password },
  });
  expect(response.ok()).toBeTruthy();
  const session = await response.json();
  const userId = session.user?.id as string | undefined;
  expect(userId).toBeTruthy();
  await page.evaluate(({ value, id }) => {
    localStorage.setItem(`sb-${id}-auth-token`, JSON.stringify(value));
  }, { value: session, id: projectId });
  await page.goto("/chat");
  return userId!;
}

async function trackPeerConnections(page: Page) {
  await page.addInitScript(() => {
    const Original = window.RTCPeerConnection;
    const peers: RTCPeerConnection[] = [];
    (window as any).__voicePeers = peers;
    window.RTCPeerConnection = new Proxy(Original, {
      construct(target, args) {
        const peer = Reflect.construct(target, args) as RTCPeerConnection;
        peers.push(peer);
        return peer;
      },
    });
  });
}

async function hasAudioPackets(page: Page) {
  return page.evaluate(async () => {
    const peers = (window as any).__voicePeers as RTCPeerConnection[];
    const reports = await Promise.all((peers || []).map((peer) => peer.getStats()));
    let sent = false;
    let received = false;
    for (const report of reports) {
      report.forEach((stat: any) => {
        const audio = stat.kind === "audio" || stat.mediaType === "audio";
        if (!audio) return;
        if (stat.type === "outbound-rtp" && stat.bytesSent > 0) sent = true;
        if (stat.type === "inbound-rtp" && stat.bytesReceived > 0) received = true;
      });
    }
    return sent && received;
  });
}

async function audioSenderStates(page: Page) {
  return page.evaluate(() => {
    const peers = (window as any).__voicePeers as RTCPeerConnection[];
    return (peers || []).flatMap((peer) => peer.getSenders())
      .flatMap((sender) => sender.track?.kind === "audio" ? [sender.track.enabled] : []);
  });
}

test("DM voice call exchanges audio packets between two authenticated users and supports mute", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const callerEmail = process.env.DYAD_VOICE_CALLER_EMAIL;
  const callerPassword = process.env.DYAD_VOICE_CALLER_PASSWORD;
  const calleeEmail = process.env.DYAD_VOICE_CALLEE_EMAIL;
  const calleePassword = process.env.DYAD_VOICE_CALLEE_PASSWORD;
  const calleeUsername = process.env.DYAD_VOICE_CALLEE_USERNAME;
  test.skip(!callerEmail || !callerPassword || !calleeEmail || !calleePassword || !calleeUsername,
    "Requires two separate authenticated accounts with an existing DM conversation");

  const callerContext = await browser.newContext({ baseURL, permissions: ["microphone"] });
  const calleeContext = await browser.newContext({ baseURL, permissions: ["microphone"] });
  const caller = await callerContext.newPage();
  const callee = await calleeContext.newPage();
  await trackPeerConnections(caller);
  await trackPeerConnections(callee);

  try {
    const [callerId, calleeId] = await Promise.all([
      signIn(caller, callerEmail!, callerPassword!),
      signIn(callee, calleeEmail!, calleePassword!),
    ]);
    expect(callerId).not.toBe(calleeId);

    await caller.getByRole("button", { name: "Direct Messages", exact: true }).click();
    await caller.getByRole("button", { name: new RegExp(calleeUsername!, "i") }).click();
    await caller.getByRole("button", { name: "Start voice call" }).click();

    const incoming = callee.getByRole("dialog");
    await expect(incoming).toBeVisible({ timeout: 20_000 });
    await incoming.getByRole("button", { name: "Answer" }).click();

    const callerCall = caller.locator('section[aria-label="Voice call"]');
    const calleeCall = callee.locator('section[aria-label="Voice call"]');
    await expect(callerCall).toContainText("Connected", { timeout: 30_000 });
    await expect(calleeCall).toContainText("Connected", { timeout: 30_000 });
    await expect.poll(() => hasAudioPackets(caller), { timeout: 15_000 }).toBe(true);
    await expect.poll(() => hasAudioPackets(callee), { timeout: 15_000 }).toBe(true);

    await expect.poll(() => audioSenderStates(callee)).toEqual([true]);
    await calleeCall.getByRole("button", { name: "Mute" }).click();
    await expect(calleeCall.getByRole("button", { name: "Unmute" })).toBeVisible();
    await expect.poll(() => audioSenderStates(callee)).toEqual([false]);
    await calleeCall.getByRole("button", { name: "Unmute" }).click();
    await expect(calleeCall.getByRole("button", { name: "Mute" })).toBeVisible();
    await expect.poll(() => audioSenderStates(callee)).toEqual([true]);

    await callerCall.getByRole("button", { name: "End call" }).click();
    await expect(calleeCall).toContainText("Call ended", { timeout: 10_000 });
  } finally {
    await Promise.all([callerContext.close(), calleeContext.close()]);
  }
});
