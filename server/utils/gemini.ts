import { createError } from "nitro/h3";
import { getServiceClient, hasServiceRoleKey } from "./integrations";
import { decryptStoredSecret } from "./integrations";

/**
 * Google Gemini client. Server side only.
 *
 * Key order:
 * 1. The signed in user own Gemini key, stored encrypted in profiles.
 * 2. The platform GEMINI_API_KEY from server environment variables.
 *
 * The browser never sees either key. Callers pass the verified user id and
 * this helper resolves the right key on the server.
 */

export function getPlatformGeminiKey(): string | null {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  // Ignore placeholder values (short strings) so a user saved key is used
  // instead of a key that can never work.
  if (!key || key.length < 20) return null;
  return key;
}

export function getGeminiModel(): string {
  const raw = (process.env.GEMINI_MODEL || "").trim();
  // gemini-2.0-flash was retired by Google on June 1, 2026 (requests return
  // 404), and gemini-2.5-flash is likewise no longer available (404).
  // Default to gemini-3.5-flash-lite, which uses the same v1beta
  // generateContent endpoint. Verified accessible with the server key.
  const model = raw || "gemini-3.5-flash-lite";
  // Guard against a duplicated path segment if the env value is ever set
  // with a leading "models/" prefix.
  return model.replace(/^models\//i, "");
}

export async function getUserGeminiKey(
  userId: string,
  client?: any
): Promise<string | null> {
  try {
    const supabase = client || (hasServiceRoleKey() ? getServiceClient() : null);
    if (!supabase) return null;
    const { data, error } = await supabase
      .from("profiles")
      .select("gemini_api_key_encrypted, gemini_api_key")
      .eq("id", userId)
      .maybeSingle();
    if (error || !data) return null;
    const encrypted = (data as any).gemini_api_key_encrypted as string | null;
    if (encrypted) {
      const plain = decryptStoredSecret(encrypted);
      if (plain) return plain;
    }
    // Legacy rows may hold a plaintext key from earlier testing. Read it
    // server side only so existing users keep working until they reconnect.
    const legacy = (data as any).gemini_api_key as string | null;
    return legacy || null;
  } catch {
    return null;
  }
}

export async function resolveGeminiKey(userId: string, client?: any): Promise<string> {
  const userKey = await getUserGeminiKey(userId, client);
  if (userKey) return userKey;
  const platformKey = getPlatformGeminiKey();
  if (platformKey) return platformKey;
  throw createError({
    statusCode: 503,
    statusMessage:
      "Gemini is not connected yet. Add your Gemini API key in Settings, or ask the site owner to set GEMINI_API_KEY on the server.",
  });
}

function toGeminiContents(
  messages: Array<{ role: string; content: string }>
): Array<{ role: string; parts: Array<{ text: string }> }> {
  const contents: Array<{ role: string; parts: Array<{ text: string }> }> = [];
  let systemText = "";

  for (const m of messages) {
    if (m.role === "system") {
      systemText += (systemText ? "\n" : "") + m.content;
      continue;
    }
    const role = m.role === "assistant" ? "model" : "user";
    const text = systemText ? `${systemText}\n\n${m.content}` : m.content;
    systemText = "";
    contents.push({ role, parts: [{ text }] });
  }

  if (contents.length === 0 && systemText) {
    contents.push({ role: "user", parts: [{ text: systemText }] });
  }

  return contents;
}

const GEMINI_RETRYABLE_STATUSES = new Set([500, 502, 503, 504]);
const GEMINI_MAX_ATTEMPTS = 3;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Delay before the next attempt: exponential backoff with jitter, honoring Retry-After when present. */
function retryDelayMs(attempt: number, retryAfter: string | null): number {
  const retryAfterSec = retryAfter ? Number(retryAfter) : NaN;
  if (Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
    return Math.min(retryAfterSec * 1000, 8000);
  }
  const base = 600 * Math.pow(2.5, attempt - 1); // ~600ms, ~1.5s
  return Math.round(base + Math.random() * 300);
}

export async function callGemini(
  userId: string,
  messages: Array<{ role: string; content: string }>,
  options?: { temperature?: number; max_tokens?: number },
  client?: any
): Promise<string> {
  const apiKey = await resolveGeminiKey(userId, client);
  const model = getGeminiModel();
  const contents = toGeminiContents(messages);

  const generationConfig: Record<string, any> = {};
  if (options?.temperature !== undefined) {
    generationConfig.temperature = options.temperature;
  }
  if (options?.max_tokens !== undefined) {
    generationConfig.maxOutputTokens = options.max_tokens;
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents,
      ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
    }),
  };

  for (let attempt = 1; attempt <= GEMINI_MAX_ATTEMPTS; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, init);
    } catch (networkError: any) {
      // Network-level failure (DNS, connection reset, timeout): transient, retry.
      if (attempt < GEMINI_MAX_ATTEMPTS) {
        const delay = retryDelayMs(attempt, null);
        console.error(`[gemini] attempt ${attempt} network error model=${model}:`, networkError?.message || String(networkError), `retrying in ${delay}ms`);
        await sleep(delay);
        continue;
      }
      throw createError({
        statusCode: 502,
        statusMessage: "Gemini request failed (network). Please try again in a moment.",
      });
    }

    if (res.ok) {
      const data: any = await res.json().catch(() => ({}));
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
      if (!text) {
        throw createError({
          statusCode: 502,
          statusMessage: "Gemini returned an empty response. Please try again.",
        });
      }
      return text;
    }

    const errorText = await res.text();

    if (res.status === 429) {
      throw createError({
        statusCode: 429,
        statusMessage:
          "Gemini quota is full for this key right now. Please wait a moment and try again, or add a different Gemini key in Settings.",
      });
    }

    // Transient upstream errors (503 overload, 500/502/504): retry with backoff.
    if (GEMINI_RETRYABLE_STATUSES.has(res.status) && attempt < GEMINI_MAX_ATTEMPTS) {
      const delay = retryDelayMs(attempt, res.headers.get("retry-after"));
      console.error(`[gemini] attempt ${attempt} failed model=${model} status=${res.status}:`, errorText.slice(0, 500), `retrying in ${delay}ms`);
      await sleep(delay);
      continue;
    }

    // Log status and provider message only (never the key) so failures are
    // diagnosable from server logs.
    console.error(`[gemini] request failed model=${model} status=${res.status}:`, errorText.slice(0, 500));
    let hint = "";
    if (res.status === 404) {
      hint =
        " The configured Gemini model was not found. It may have been retired by Google. Set GEMINI_MODEL to a currently supported model such as gemini-3.5-flash-lite.";
    } else if (res.status === 503) {
      hint =
        " Google's AI service is temporarily busy. Please try again in a moment.";
    } else if (res.status === 400 && /api key|api_key|invalid/i.test(errorText)) {
      hint =
        " The Gemini key was rejected. Check the key in Settings and make sure it is a Google AI Studio Gemini key.";
    }
    throw createError({
      statusCode: res.status >= 400 && res.status < 600 ? res.status : 502,
      statusMessage: `Gemini request failed (${res.status}).${hint}`,
    });
  }

  // Unreachable: the loop always returns or throws. Kept for type safety.
  throw createError({
    statusCode: 502,
    statusMessage: "Gemini request failed. Please try again in a moment.",
  });
}

/**
 * Streaming variant of callGemini. Uses Gemini's streamGenerateContent
 * endpoint with alt=sse so the browser can render the reply token by token
 * for an instant feel. Retries transient failures (503 overload, 5xx,
 * network errors) with the same backoff as callGemini, but only before the
 * first chunk has been emitted — once streaming starts, a mid-stream
 * failure is surfaced to the caller instead of restarting the reply.
 */
export async function callGeminiStream(
  userId: string,
  messages: Array<{ role: string; content: string }>,
  options: { temperature?: number; max_tokens?: number },
  client: any,
  onChunk: (text: string) => void
): Promise<string> {
  const apiKey = await resolveGeminiKey(userId, client);
  const model = getGeminiModel();
  const contents = toGeminiContents(messages);

  const generationConfig: Record<string, any> = {};
  if (options?.temperature !== undefined) {
    generationConfig.temperature = options.temperature;
  }
  if (options?.max_tokens !== undefined) {
    generationConfig.maxOutputTokens = options.max_tokens;
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents,
      ...(Object.keys(generationConfig).length > 0 ? { generationConfig } : {}),
    }),
  };

  for (let attempt = 1; attempt <= GEMINI_MAX_ATTEMPTS; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, init);
    } catch (networkError: any) {
      if (attempt < GEMINI_MAX_ATTEMPTS) {
        const delay = retryDelayMs(attempt, null);
        console.error(`[gemini-stream] attempt ${attempt} network error model=${model}:`, networkError?.message || String(networkError), `retrying in ${delay}ms`);
        await sleep(delay);
        continue;
      }
      throw createError({
        statusCode: 502,
        statusMessage: "Gemini request failed (network). Please try again in a moment.",
      });
    }

    if (!res.ok) {
      const errorText = await res.text();

      if (res.status === 429) {
        throw createError({
          statusCode: 429,
          statusMessage:
            "Gemini quota is full for this key right now. Please wait a moment and try again, or add a different Gemini key in Settings.",
        });
      }

      if (GEMINI_RETRYABLE_STATUSES.has(res.status) && attempt < GEMINI_MAX_ATTEMPTS) {
        const delay = retryDelayMs(attempt, res.headers.get("retry-after"));
        console.error(`[gemini-stream] attempt ${attempt} failed model=${model} status=${res.status}:`, errorText.slice(0, 500), `retrying in ${delay}ms`);
        await sleep(delay);
        continue;
      }

      console.error(`[gemini-stream] request failed model=${model} status=${res.status}:`, errorText.slice(0, 500));
      let hint = "";
      if (res.status === 404) {
        hint =
          " The configured Gemini model was not found. It may have been retired by Google. Set GEMINI_MODEL to a currently supported model such as gemini-3.5-flash-lite.";
      } else if (res.status === 503) {
        hint =
          " Google's AI service is temporarily busy. Please try again in a moment.";
      } else if (res.status === 400 && /api key|api_key|invalid/i.test(errorText)) {
        hint =
          " The Gemini key was rejected. Check the key in Settings and make sure it is a Google AI Studio Gemini key.";
      }
      throw createError({
        statusCode: res.status >= 400 && res.status < 600 ? res.status : 502,
        statusMessage: `Gemini request failed (${res.status}).${hint}`,
      });
    }

    // Stream SSE chunks: each "data: {...}" line carries candidate text.
    const reader = res.body?.getReader();
    if (!reader) {
      throw createError({
        statusCode: 502,
        statusMessage: "Gemini returned an empty response. Please try again.",
      });
    }

    const decoder = new TextDecoder();
    let buffer = "";
    let fullText = "";

    const handleLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) return;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") return;
      try {
        const parsed = JSON.parse(payload);
        const chunkText = parsed?.candidates?.[0]?.content?.parts?.[0]?.text || "";
        if (chunkText) {
          fullText += chunkText;
          onChunk(chunkText);
        }
      } catch {
        // Partial JSON split across network packets — ignore this line;
        // the next complete line carries the next chunk.
      }
    };

    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) handleLine(line);
      }
      if (buffer) handleLine(buffer);
    } catch (streamError: any) {
      if (fullText) {
        // Already delivered a partial reply — return what we have rather
        // than discarding it or restarting the stream.
        console.error(`[gemini-stream] stream interrupted model=${model}:`, streamError?.message || String(streamError));
        return fullText;
      }
      throw streamError;
    }

    if (!fullText) {
      throw createError({
        statusCode: 502,
        statusMessage: "Gemini returned an empty response. Please try again.",
      });
    }
    return fullText;
  }

  throw createError({
    statusCode: 502,
    statusMessage: "Gemini request failed. Please try again in a moment.",
  });
}

/** Lightweight check used when a user saves a new Gemini key. */
export async function verifyGeminiKey(apiKey: string): Promise<{ ok: boolean; message: string }> {
  const key = (apiKey || "").trim();
  if (!key) return { ok: false, message: "Paste your Gemini API key first." };
  try {
    const model = getGeminiModel();
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: "Reply with the word ready." }] }],
          generationConfig: { maxOutputTokens: 8 },
        }),
      }
    );
    if (res.ok) return { ok: true, message: "Gemini key verified." };
    if (res.status === 404) {
      console.error(`[gemini] verify failed model=${model} status=404`);
      return {
        ok: false,
        message:
          "Google could not find the configured Gemini model (it may have been retired). Set GEMINI_MODEL to a supported model such as gemini-3.5-flash-lite, then try again.",
      };
    }
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return {
        ok: false,
        message:
          "Google rejected this key. Copy a fresh Gemini key from Google AI Studio and paste it again.",
      };
    }
    if (res.status === 429) {
      return {
        ok: true,
        message: "Key accepted, but Google says the quota is busy right now. It should work shortly.",
      };
    }
    return { ok: false, message: `Google returned an error (${res.status}). Please try again.` };
  } catch {
    return { ok: false, message: "Could not reach Google to check the key. Please try again." };
  }
}
