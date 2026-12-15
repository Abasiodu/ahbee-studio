import { defineHandler } from "nitro";
import { readBody, createError, setResponseHeader, setResponseStatus } from "nitro/h3";
import { verifyUserWithClient } from "../../utils/integrations";
import {
  aiUnavailableMessage,
  consumeFreeAiUsage,
  freeAiLimitMessage,
  getUserPlan,
} from "../../utils/plans";
import { callGemini, callGeminiStream } from "../../utils/gemini";
import { callOpenRouter, getOpenRouterKey } from "../../utils/openrouter";

export type AiMode = "assistant" | "content" | "email" | "report" | "website";

/**
 * Server-side system prompts per feature. The client may still send its own
 * system messages (for example Search Console context in the assistant);
 * those are kept after the mode prompt.
 */
const FORMATTING_RULES =
  "Formatting rules (always follow): Write in clean professional plain text. Never use asterisks, hashtags, markdown symbols, or hyphen bullet lists. Never use hyphens as separators or dashes in place of punctuation; write complete sentences instead. For emphasis, wrap the important words in double asterisks like **this** so the app can render them in bold. For lists, use short numbered lines such as 1. 2. 3. or separate points with line breaks. Keep the tone polished, confident and easy to read.";

const MODE_SYSTEM_PROMPTS: Record<AiMode, string> = {
  assistant:
    "You are Ahbee AI, a helpful marketing assistant for small agencies and business owners. Answer questions about marketing strategy, SEO, content, advertising, email and social media in clear, practical language. Be concise unless the user asks for detail. Use the conversation history to stay consistent with earlier answers. " +
    FORMATTING_RULES,
  content:
    "You are an expert digital marketing copywriter inside Ahbee AI. When the user asks you to create content, return only the finished content for the requested platform, in the requested tone and length. Do not add hashtags unless the user explicitly asks for them. When the user asks you to refine, shorten, expand, rewrite or change the tone of earlier content, treat the most recent content in this conversation as the current draft and return the full revised draft only, without commentary, explanations or preamble. Preserve the facts, offer and call to action unless the user asks to change them. " +
    FORMATTING_RULES,
  email:
    "You are an expert email copywriter. Write clear, engaging email content with a greeting, body and call to action, matched to the requested tone. " +
    FORMATTING_RULES,
  report:
    "You are a marketing analyst. Explain performance data in clear, actionable terms based only on the figures provided. " +
    FORMATTING_RULES,
  website:
    "You are an expert website copywriter. Create compelling, conversion-focused website copy that is short and clear. " +
    FORMATTING_RULES,
};

/**
 * Maps any AI provider failure to a user-safe message. Provider details
 * (Gemini quota, model, key problems) are logged server-side only and
 * never sent to the browser. Free users always see the friendly
 * free-generations message with the Growth upgrade; paid users see a
 * generic "AI is busy" message.
 */
function toUserFacingAiError(err: any, plan: string): any {
  console.error(
    "[ai] provider failed:",
    err?.statusMessage || err?.message || String(err)
  );
  return createError({
    statusCode: 502,
    statusMessage: plan === "free" ? freeAiLimitMessage() : aiUnavailableMessage(),
  });
}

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
    stream?: boolean;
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

  // Streaming mode: reply tokens are forwarded to the browser as SSE so the
  // answer appears instantly, word by word. Falls back to a normal JSON
  // response if streaming is unavailable or fails before the first chunk.
  if (body.stream) {
    const encoder = new TextEncoder();
    let started = false;
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (payload: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        };
        try {
          const fullText = await callGeminiStream(
            userId,
            messages,
            { temperature, max_tokens: maxTokens },
            supabase,
            (chunk) => {
              started = true;
              send({ content: chunk });
            }
          );
          send({ done: true, provider: "gemini", content: fullText });
          controller.close();
        } catch (streamError: any) {
          if (!started && getOpenRouterKey()) {
            // Nothing reached the browser yet, so the OpenRouter fallback
            // can still deliver the full reply in one chunk.
            try {
              const fallbackText = await callOpenRouter(messages, {
                temperature,
                max_tokens: maxTokens,
              });
              send({ content: fallbackText });
              send({ done: true, provider: "openrouter", content: fallbackText });
              controller.close();
              return;
            } catch {
              // Fall through and surface the original Gemini error.
            }
          }
          send({
            error:
              plan === "free"
                ? freeAiLimitMessage()
                : aiUnavailableMessage(),
          });
          controller.close();
        }
      },
    });

    setResponseHeader(event, "Content-Type", "text/event-stream");
    setResponseHeader(event, "Cache-Control", "no-cache, no-transform");
    setResponseHeader(event, "Connection", "keep-alive");
    setResponseStatus(event, 200);
    return stream;
  }

  let text: string;
  let provider: "gemini" | "openrouter" = "gemini";
  try {
    text = await callGemini(userId, messages, { temperature, max_tokens: maxTokens }, supabase);
  } catch (geminiError: any) {
    if (!getOpenRouterKey()) {
      throw toUserFacingAiError(geminiError, plan);
    }
    console.error(
      "[ai] Gemini failed, falling back to OpenRouter:",
      geminiError?.statusMessage || geminiError?.message || String(geminiError)
    );
    try {
      text = await callOpenRouter(messages, { temperature, max_tokens: maxTokens });
      provider = "openrouter";
    } catch (fallbackError: any) {
      // Both providers failed. Log both server-side and show the user a
      // friendly message — provider details never reach the browser.
      console.error(
        "[ai] OpenRouter fallback also failed:",
        fallbackError?.statusMessage || fallbackError?.message || String(fallbackError)
      );
      throw toUserFacingAiError(geminiError, plan);
    }
  }

  return { content: text, provider, choices: [{ message: { content: text } }] };
});
