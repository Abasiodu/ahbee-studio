import { supabase } from "@/lib/supabase";

export async function callOpenRouter(
  messages: Array<{ role: string; content: string }>,
  options?: { model?: string; temperature?: number; max_tokens?: number }
) {
  // The server verifies the session, derives the plan from the
  // subscriptions row, and enforces the Free monthly AI limit.
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) {
    throw new Error("Your session has expired. Please sign in again.");
  }
  const response = await fetch("/api/openrouter", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      messages,
      // Model is chosen server-side via OPENROUTER_MODEL; only send one
      // if the caller explicitly provides it.
      ...(options?.model ? { model: options.model } : {}),
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.max_tokens ?? 1000,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenRouter API error: ${response.status} ${errorText}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || "No response from AI.";
}