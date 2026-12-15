import { createError } from "nitro/h3";

/**
 * OpenRouter fallback client. Server side only.
 *
 * Used by /api/ai only when the primary Gemini call fails (retired model
 * 404, quota 429, upstream 5xx, or network error) and an OPENROUTER_API_KEY
 * is configured. When no key is configured this helper is never called, so
 * behaviour is identical to Gemini-only operation.
 */

export function getOpenRouterKey(): string | null {
  const key = (process.env.OPENROUTER_API_KEY || "").trim();
  if (!key || key.length < 20) return null;
  return key;
}

export function getOpenRouterModel(): string {
  const model = (process.env.OPENROUTER_MODEL || "").trim();
  return model || "google/gemini-2.5-flash";
}

export async function callOpenRouter(
  messages: Array<{ role: string; content: string }>,
  options?: { temperature?: number; max_tokens?: number }
): Promise<string> {
  const apiKey = getOpenRouterKey();
  if (!apiKey) {
    throw createError({
      statusCode: 503,
      statusMessage: "OpenRouter fallback is not configured.",
    });
  }
  const model = getOpenRouterModel();

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages,
      ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
      ...(options?.max_tokens !== undefined ? { max_tokens: options.max_tokens } : {}),
    }),
  });

  if (!res.ok) {
    const errorText = await res.text();
    console.error(`[openrouter] request failed model=${model} status=${res.status}:`, errorText.slice(0, 500));
    throw createError({
      statusCode: res.status >= 400 && res.status < 600 ? res.status : 502,
      statusMessage: `OpenRouter request failed (${res.status}).`,
    });
  }

  const data: any = await res.json().catch(() => ({}));
  const text = data?.choices?.[0]?.message?.content || null;
  if (!text) {
    throw createError({
      statusCode: 502,
      statusMessage: "OpenRouter returned an empty response. Please try again.",
    });
  }
  return text;
}
