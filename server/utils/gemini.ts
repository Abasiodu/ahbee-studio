import { createError } from "nitro/h3";

/** Google Gemini API client — server-side only. Never expose the key to the frontend. */
export function getGeminiConfig() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw createError({
      statusCode: 503,
      statusMessage:
        "Gemini is not configured on the server. Set GEMINI_API_KEY environment variable.",
    });
  }
  const model = process.env.GEMINI_MODEL || "gemini-1.5-flash";
  return { apiKey, model };
}

/**
 * Convert OpenRouter-style messages to Gemini contents format.
 * Gemini expects: [{ role: "user"|"model", parts: [{ text: string }] }]
 * System messages are prepended to the first user message.
 */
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
    systemText = ""; // only prepend once
    contents.push({ role, parts: [{ text }] });
  }

  // If there were only system messages, send a single user turn with the system text.
  if (contents.length === 0 && systemText) {
    contents.push({ role: "user", parts: [{ text: systemText }] });
  }

  return contents;
}

export async function callGemini(
  messages: Array<{ role: string; content: string }>,
  options?: { temperature?: number; max_tokens?: number }
): Promise<string> {
  const { apiKey, model } = getGeminiConfig();
  const contents = toGeminiContents(messages);

  const generationConfig: Record<string, any> = {};
  if (options?.temperature !== undefined) {
    generationConfig.temperature = options.temperature;
  }
  if (options?.max_tokens !== undefined) {
    generationConfig.maxOutputTokens = options.max_tokens;
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents,
        ...(Object.keys(generationConfig).length > 0
          ? { generationConfig }
          : {}),
      }),
    }
  );

  // 429 = quota exceeded — caller should fall back to OpenRouter.
  if (res.status === 429) {
    const err = createError({
      statusCode: 429,
      statusMessage: "Gemini quota exceeded",
    });
    // Mark it as a quota error so the caller knows to fall back.
    (err as any).isQuotaError = true;
    throw err;
  }

  if (!res.ok) {
    const errorText = await res.text();
    throw createError({
      statusCode: res.status,
      statusMessage: `Gemini API error: ${errorText}`,
    });
  }

  const data = await responseJson(res);
  const text =
    data?.candidates?.[0]?.content?.parts?.[0]?.text || null;
  if (!text) {
    throw createError({
      statusCode: 502,
      statusMessage: "Gemini returned an empty response.",
    });
  }
  return text;
}

async function responseJson(res: Response): Promise<any> {
  return res.json().catch(() => ({}));
}
