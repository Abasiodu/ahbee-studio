import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { verifyUser } from "../../utils/gsc";
import { consumeFreeAiUsage, getUserPlan } from "../../utils/plans";
import { callGemini } from "../../utils/gemini";

export default defineHandler(async (event) => {
  // AI usage is plan-gated server-side: Free gets a limited monthly quota,
  // Growth/Business Pro are unlimited. The plan comes only from the
  // webhook-written subscriptions row — never from the client.
  const userId = await verifyUser(event);
  const plan = await getUserPlan(userId);
  await consumeFreeAiUsage(userId, plan);

  const body = await readBody<{
    messages: Array<{ role: string; content: string }>;
    model?: string;
    temperature?: number;
    max_tokens?: number;
  }>(event);

  if (!body?.messages || !Array.isArray(body.messages)) {
    throw createError({
      statusCode: 400,
      statusMessage: "messages array is required",
    });
  }

  const openrouterApiKey = process.env.OPENROUTER_API_KEY;
  const defaultModel = process.env.OPENROUTER_MODEL || "openrouter/auto";

  // Gemini is the primary provider when configured; OpenRouter is the fallback.
  let lastError: any = null;

  // 1) Try Gemini first.
  if (process.env.GEMINI_API_KEY) {
    try {
      const text = await callGemini(body.messages, {
        temperature: body.temperature ?? 0.7,
        max_tokens: body.max_tokens ?? 1000,
      });
      return { choices: [{ message: { content: text } }] };
    } catch (err: any) {
      lastError = err;
      // 429 = quota exceeded — fall through to OpenRouter. Other errors also fall back.
    }
  }

  // 2) Fall back to OpenRouter.
  if (!openrouterApiKey) {
    throw createError({
      statusCode: 500,
      statusMessage:
        "No AI provider configured. Set GEMINI_API_KEY or OPENROUTER_API_KEY on the server.",
    });
  }

  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openrouterApiKey}`,
        "HTTP-Referer": "https://ahbeeagency.com",
        "X-Title": "Ahbee AI",
      },
      body: JSON.stringify({
        model: body.model || defaultModel,
        messages: body.messages,
        temperature: body.temperature ?? 0.7,
        max_tokens: body.max_tokens ?? 1000,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw createError({
        statusCode: response.status,
        statusMessage: `OpenRouter API error: ${errorText}`,
      });
    }

    const data = await response.json();
    return data;
  } catch (err: any) {
    if (err.statusCode) throw err;
    // If both providers failed, surface the Gemini error (quota) for clarity.
    if (lastError?.statusCode === 429) {
      throw createError({
        statusCode: 503,
        statusMessage:
          "AI quota exceeded on Gemini and OpenRouter request failed. Please try again later.",
      });
    }
    throw createError({
      statusCode: 500,
      statusMessage: err.message || "Failed to call AI provider",
    });
  }
});
