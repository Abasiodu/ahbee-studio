import { supabase } from "@/lib/supabase";

/**
 * Calls the server AI endpoint. Gemini does the work on the server using
 * the signed in user saved key when present, otherwise the platform key.
 * The browser never sees any API key.
 */
export type AiMode = "assistant" | "content" | "email" | "report" | "website";

export async function callAI(
  messages: Array<{ role: string; content: string }>,
  options?: { temperature?: number; max_tokens?: number; mode?: AiMode }
): Promise<string> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    throw new Error("Your session has expired. Please sign in again.");
  }

  const response = await fetch("/api/ai", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      messages,
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.max_tokens ?? 1200,
      mode: options?.mode ?? "assistant",
    }),
  });

  if (!response.ok) {
    const data: any = await response.json().catch(() => ({}));
    let message =
      data?.statusMessage || data?.message || `AI request failed (${response.status})`;
    if (/HTTPError|Internal Server Error/i.test(message)) {
      message =
        "The AI service hit a server problem. If this keeps happening, add your Gemini API key in Settings (or ask the site owner to set GEMINI_API_KEY), then try again.";
    }
    throw new Error(message);
  }

  const data = await response.json();
  return data.content || data.choices?.[0]?.message?.content || "No response from Gemini yet. Please try again.";
}

/** Backwards compatible name used across pages. */
export const callOpenRouter = callAI;

export async function getGeminiStatus(): Promise<{
  hasUserKey: boolean;
  hasPlatformKey: boolean;
  ready: boolean;
}> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) return { hasUserKey: false, hasPlatformKey: false, ready: false };
  const res = await fetch("/api/gemini-status", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { hasUserKey: false, hasPlatformKey: false, ready: false };
  return res.json();
}

export async function saveGeminiKey(apiKey: string): Promise<void> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error("Your session has expired. Please sign in again.");
  const res = await fetch("/api/gemini-key", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ apiKey }),
  });
  if (!res.ok) {
    const data: any = await res.json().catch(() => ({}));
    throw new Error(data?.statusMessage || data?.message || "Could not save the Gemini key.");
  }
}

export async function removeGeminiKey(): Promise<void> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error("Your session has expired. Please sign in again.");
  const res = await fetch("/api/gemini-key", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ remove: true }),
  });
  if (!res.ok) {
    const data: any = await res.json().catch(() => ({}));
    throw new Error(data?.statusMessage || data?.message || "Could not remove the Gemini key.");
  }
}
