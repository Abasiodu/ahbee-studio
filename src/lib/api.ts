import { getFreshAccessToken } from "@/lib/supabase";
import { FREE_AI_MONTHLY_LIMIT } from "@/lib/plans";

/**
 * User-safe AI error messages. Provider details (Gemini quota, model or
 * key problems) are logged on the server only and never shown to users.
 * Free users always see the friendly free-generations message with the
 * Growth upgrade; paid users see a generic "AI is busy" message.
 */
export const FREE_AI_LIMIT_MESSAGE = `Your free AI generations have been used up for this month (${FREE_AI_MONTHLY_LIMIT} included on the Free plan). Upgrade to Growth ($10/month) for unlimited AI usage.`;
export const AI_UNAVAILABLE_MESSAGE =
  "The AI service is busy right now. Please try again in a moment.";

/** True when an error message looks like a raw provider/server detail. */
export function isProviderErrorMessage(message: string): boolean {
  return /gemini|openrouter|api key|quota|model|HTTPError|Internal Server Error|request failed \(\d+\)|provider/i.test(
    message
  );
}

/**
 * Converts any AI error into a message that is safe to show the user.
 * Keeps our own friendly server messages (free-limit / busy) and session
 * messages; replaces anything that looks like a provider detail.
 */
export function toUserFacingAiMessage(err: any, fallback?: string): string {
  const raw = String(err?.message || err || "").trim();
  if (!raw) return fallback || AI_UNAVAILABLE_MESSAGE;
  if (
    raw.includes("free AI generations have been used up") ||
    raw === AI_UNAVAILABLE_MESSAGE ||
    /session has expired/i.test(raw)
  ) {
    return raw;
  }
  if (isProviderErrorMessage(raw)) {
    return FREE_AI_LIMIT_MESSAGE;
  }
  return raw;
}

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
  const doFetch = async (forceRefresh: boolean) => {
    const token = await getFreshAccessToken(forceRefresh);
    if (!token) {
      throw new Error("Your session has expired. Please sign in again.");
    }
    return fetch("/api/ai", {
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
  };

  let response = await doFetch(false);
  if (response.status === 401) {
    response = await doFetch(true);
  }

  if (!response.ok) {
    const data: any = await response.json().catch(() => ({}));
    const raw =
      data?.statusMessage || data?.message || `AI request failed (${response.status})`;
    throw new Error(toUserFacingAiMessage(new Error(raw)));
  }

  const data = await response.json();
  return data.content || data.choices?.[0]?.message?.content || "No response yet. Please try again.";
}

/** Backwards compatible name used across pages. */
export const callOpenRouter = callAI;

/**
 * Streaming version of callAI. Requests the server AI endpoint with
 * stream: true and invokes onChunk with each piece of the reply as it
 * arrives, so the UI can render the answer instantly. Resolves with the
 * complete reply text. Falls back to the regular callAI if the server
 * responds with plain JSON instead of a stream.
 */
export async function callAIStream(
  messages: Array<{ role: string; content: string }>,
  options: {
    temperature?: number;
    max_tokens?: number;
    mode?: AiMode;
    onChunk: (text: string) => void;
  }
): Promise<string> {
  const doFetch = async (forceRefresh: boolean) => {
    const token = await getFreshAccessToken(forceRefresh);
    if (!token) {
      throw new Error("Your session has expired. Please sign in again.");
    }
    return fetch("/api/ai", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        messages,
        temperature: options.temperature ?? 0.7,
        max_tokens: options.max_tokens ?? 1200,
        mode: options.mode ?? "assistant",
        stream: true,
      }),
    });
  };

  let response = await doFetch(false);
  if (response.status === 401) {
    response = await doFetch(true);
  }

  if (!response.ok) {
    const data: any = await response.json().catch(() => ({}));
    const raw =
      data?.statusMessage || data?.message || `AI request failed (${response.status})`;
    throw new Error(toUserFacingAiMessage(new Error(raw)));
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/event-stream") || !response.body) {
    // Server answered with regular JSON — treat it as a complete reply.
    const data: any = await response.json().catch(() => ({}));
    const text =
      data.content ||
      data.choices?.[0]?.message?.content ||
      "No response yet. Please try again.";
    options.onChunk(text);
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";
  let streamError: string | null = null;

  const handleLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    try {
      const parsed = JSON.parse(payload);
      if (parsed.error) {
        streamError = String(parsed.error);
        return;
      }
      if (parsed.done) {
        if (typeof parsed.content === "string" && parsed.content) {
          fullText = parsed.content;
        }
        return;
      }
      if (typeof parsed.content === "string" && parsed.content) {
        fullText += parsed.content;
        options.onChunk(parsed.content);
      }
    } catch {
      // Partial JSON split across packets — the next complete line follows.
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) handleLine(line);
  }
  if (buffer) handleLine(buffer);

  if (streamError) {
    throw new Error(toUserFacingAiMessage(new Error(streamError)));
  }
  return fullText || "No response yet. Please try again.";
}

export async function getGeminiStatus(): Promise<{
  hasUserKey: boolean;
  hasPlatformKey: boolean;
  ready: boolean;
}> {
  const token = await getFreshAccessToken();
  if (!token) return { hasUserKey: false, hasPlatformKey: false, ready: false };
  const res = await fetch("/api/gemini-status", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { hasUserKey: false, hasPlatformKey: false, ready: false };
  return res.json();
}

export async function saveGeminiKey(apiKey: string): Promise<void> {
  const doFetch = async (forceRefresh: boolean) => {
    const token = await getFreshAccessToken(forceRefresh);
    if (!token) throw new Error("Your session has expired. Please sign in again.");
    return fetch("/api/gemini-key", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ apiKey }),
    });
  };
  let res = await doFetch(false);
  if (res.status === 401) res = await doFetch(true);
  if (!res.ok) {
    const data: any = await res.json().catch(() => ({}));
    throw new Error(data?.statusMessage || data?.message || "Could not save the Gemini key.");
  }
}

export async function removeGeminiKey(): Promise<void> {
  const doFetch = async (forceRefresh: boolean) => {
    const token = await getFreshAccessToken(forceRefresh);
    if (!token) throw new Error("Your session has expired. Please sign in again.");
    return fetch("/api/gemini-key", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ remove: true }),
    });
  };
  let res = await doFetch(false);
  if (res.status === 401) res = await doFetch(true);
  if (!res.ok) {
    const data: any = await res.json().catch(() => ({}));
    throw new Error(data?.statusMessage || data?.message || "Could not remove the Gemini key.");
  }
}
