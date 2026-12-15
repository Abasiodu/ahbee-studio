import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { verifyUserWithClient } from "../../utils/integrations";
import { consumeFreeAiUsage, getUserPlan } from "../../utils/plans";
import { callGemini } from "../../utils/gemini";
import { callOpenRouter, getOpenRouterKey } from "../../utils/openrouter";

export type AiMode = "assistant" | "content" | "email" | "report" | "website";

/**
 * Server-side system prompts per feature. The client may still send its own
 * system messages (for example Search Console context in the assistant);
 * those are kept after the mode prompt.
 */
const MODE_SYSTEM_PROMPTS: Record<AiMode, string> = {
  assistant:
    "You are Ahbee AI, a helpful marketing assistant for small agencies and business owners. Answer questions about marketing strategy, SEO, content, advertising, email and social media in clear, practical language. Be concise unless the user asks for detail. Use the conversation history to stay consistent with earlier answers.",
  content:
    "You are an expert digital marketing copywriter inside Ahbee AI. When the user asks you to create content, return only the finished content for the requested platform, in the requested tone and length, with relevant hashtags where appropriate. When the user asks you to refine, shorten, expand, rewrite or change the tone of earlier content, treat the most recent content in this conversation as the current draft and return the full revised draft only, without commentary, explanations or preamble. Preserve the facts, offer and call to action unless the user asks to change them.",
  email:
    "You are an expert email copywriter. Write clear, engaging email content with a greeting, body and call to action, matched to the requested tone.",
  report:
    "You are a marketing analyst. Explain performance data in clear, actionable terms based only on the figures provided.",
  website:
    "You are an expert website copywriter. Create compelling, conversion-focused website copy that is short and clear.",
};

function normalizeMode(value: unknown): AiMode {
  if (
    value === "assistant" ||
    value === "content" ||
    value === "email" ||
    value === "report" ||
    value === "website"
  ) {
    return value;
  }
  return "assistant";
}

/**
 * Single shared AI endpoint for the assistant, content generator, email
 * writer, reports and website copy. The server verifies the session,
 * checks the plan quota once, applies the feature system prompt for the
 * requested mode, then calls Gemini. If Gemini fails and an OpenRouter key
 * is configured, the same request falls back to OpenRouter once.
 */
export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const plan = await getUserPlan(userId, supabase);
  await consumeFreeAiUsage(userId, plan, supabase);

  const body = await readBody<{
    messages: Array<{ role: string; content: string }>;
    temperature?: number;
    max_tokens?: number;
    mode?: string;
  }>(event);

  if (!body?.messages || !Array.isArray(body.messages) || body.messages.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: "messages array is required",
    });
  }

  const mode = normalizeMode(body.mode);

  const clientMessages = body.messages
    .filter((m) => m && typeof m.content === "string" && m.content.trim().length > 0)
    .slice(-30)
    .map((m) => ({
      role: m.role === "assistant" || m.role === "system" ? m.role : "user",
      content: m.content.slice(0, 12000),
    }));

  if (clientMessages.length === 0) {
    throw createError({ statusCode: 400, statusMessage: "messages array is required" });
  }

  // Mode prompt first, then any client system messages, then the conversation.
  const messages = [
    { role: "system", content: MODE_SYSTEM_PROMPTS[mode] },
    ...clientMessages,
  ];

  const temperature =
    typeof body.temperature === "number" && Number.isFinite(body.temperature)
      ? Math.min(1.5, Math.max(0, body.temperature))
      : 0.7;
  const maxTokens =
    typeof body.max_tokens === "number" && Number.isFinite(body.max_tokens)
      ? Math.min(4096, Math.max(64, Math.floor(body.max_tokens)))
      : 1200;

  let text: string;
  let provider: "gemini" | "openrouter" = "gemini";
  try {
    text = await callGemini(userId, messages, { temperature, max_tokens: maxTokens }, supabase);
  } catch (geminiError: any) {
    if (!getOpenRouterKey()) {
      throw geminiError;
    }
    console.error(
      "[ai] Gemini failed, falling back to OpenRouter:",
      geminiError?.statusMessage || geminiError?.message || String(geminiError)
    );
    try {
      text = await callOpenRouter(messages, { temperature, max_tokens: maxTokens });
      provider = "openrouter";
    } catch {
      // Surface the original Gemini error so the user sees the primary
      // provider problem rather than a secondary fallback failure.
      throw geminiError;
    }
  }

  return { content: text, provider, choices: [{ message: { content: text } }] };
});
