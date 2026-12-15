import { defineHandler } from "nitro";
import { readBody, createError } from "nitro/h3";
import { verifyUserWithClient } from "../../utils/integrations";
import { consumeFreeAiUsage, getUserPlan } from "../../utils/plans";
import { callGemini } from "../../utils/gemini";

/**
 * Single AI endpoint for the assistant, content generator, email writer,
 * reports and website copy. Gemini does the work. The server verifies the
 * session, checks the plan quota, then calls Gemini with the user own key
 * when one is saved, otherwise the platform key.
 */
export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const plan = await getUserPlan(userId, supabase);
  await consumeFreeAiUsage(userId, plan, supabase);

  const body = await readBody<{
    messages: Array<{ role: string; content: string }>;
    temperature?: number;
    max_tokens?: number;
  }>(event);

  if (!body?.messages || !Array.isArray(body.messages) || body.messages.length === 0) {
    throw createError({
      statusCode: 400,
      statusMessage: "messages array is required",
    });
  }

  const messages = body.messages
    .filter((m) => m && typeof m.content === "string" && m.content.trim().length > 0)
    .slice(-30)
    .map((m) => ({
      role: m.role === "assistant" || m.role === "system" ? m.role : "user",
      content: m.content.slice(0, 12000),
    }));

  if (messages.length === 0) {
    throw createError({ statusCode: 400, statusMessage: "messages array is required" });
  }

  const temperature =
    typeof body.temperature === "number" && Number.isFinite(body.temperature)
      ? Math.min(1.5, Math.max(0, body.temperature))
      : 0.7;
  const maxTokens =
    typeof body.max_tokens === "number" && Number.isFinite(body.max_tokens)
      ? Math.min(4096, Math.max(64, Math.floor(body.max_tokens)))
      : 1200;

  const text = await callGemini(userId, messages, { temperature, max_tokens: maxTokens }, supabase);
  return { content: text, choices: [{ message: { content: text } }] };
});
