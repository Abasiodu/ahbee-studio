import { createClient } from "@supabase/supabase-js";
import { test, expect } from "@playwright/test";
import { signIn } from "./fixtures/test-user";

const supabaseUrl = "https://urkazogwcbpdolklwezk.supabase.co";
const anonKey = "sb_publishable_dzY9tahuip82T-VObt1FCA_RLLozKcq";

test("authenticated chat member can upload and retrieve a private voice note", async ({ page }) => {
  await signIn(page);
  const session = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("sb-urkazogwcbpdolklwezk-auth-token") || "null")
  );
  expect(session?.access_token).toBeTruthy();

  const client = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${session.access_token}` } },
  });
  const { data: room, error: roomError } = await client
    .from("chat_rooms")
    .select("id")
    .eq("visibility", "public")
    .eq("membership_policy", "open")
    .limit(1)
    .maybeSingle();
  expect(roomError).toBeNull();
  expect(room).not.toBeNull();

  const path = `${session.user.id}/room/${room!.id}/${crypto.randomUUID()}.webm`;
  try {
    const { error: uploadError } = await client.storage
      .from("voice-notes")
      .upload(path, new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])], { type: "audio/webm" }), { contentType: "audio/webm" });
    expect(uploadError).toBeNull();

    const { data: signed, error: signError } = await client.storage
      .from("voice-notes")
      .createSignedUrl(path, 60);
    expect(signError).toBeNull();
    expect(signed?.signedUrl).toBeTruthy();

    const playback = await fetch(signed!.signedUrl);
    expect(playback.ok).toBeTruthy();
    expect(playback.headers.get("content-type")).toContain("audio/webm");
  } finally {
    await client.storage.from("voice-notes").remove([path]);
  }
});
