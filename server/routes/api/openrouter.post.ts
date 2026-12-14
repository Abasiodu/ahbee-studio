import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { verifyUser } from "../../utils/gsc";
import { consumeFreeAiUsage, getUserPlan } from "../../utils/plans";

export default defineHandler(async (event) => {
  // AI usage is plan-gated server-side: Free gets a limited monthly quota,
  // Growth/Business Pro are unlimited. The plan comes only from the
  // webhook-written subscriptions row — never from the client.
  const userId = await verifyUser(event);
  const plan = await getUserPlan(userId);
  await consumeFreeAiUsage(userId, plan);

  const apiKey = process.env.OPENROUTER_API_KEY;
  // Single source of truth for the AI model. Set OPENROUTER_MODEL in the
  // server environment (e.g. a ":free" model for testing, or a paid model
  // later) — no code change needed to switch. Falls back to openrouter/auto.
  const defaultModel = process.env.OPENROUTER_MODEL || "openrouter/auto";

  if (!apiKey) {
    throw createError({
      statusCode: 500,
      statusMessage: "OpenRouter API key not configured on the server",
    });
  }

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

  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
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
    throw createError({
      statusCode: 500,
      statusMessage: err.message || "Failed to call OpenRouter API",
    });
  }
});