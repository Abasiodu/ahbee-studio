import { createClient } from "@supabase/supabase-js";
import { createError } from "nitro/h3";
import { getSupabasePublishableKey } from "./integrations";
import { publishedWebsite } from "./published-website";

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "https://urkazogwcbpdolklwezk.supabase.co";
const publishableKey = getSupabasePublishableKey() || "sb_publishable_dzY9tahuip82T-VObt1FCA_RLLozKcq";

export const publicSitesClient = createClient(supabaseUrl, publishableKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export async function getPublishedWebsite(slug: string | undefined) {
  if (!slug || !/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/.test(slug)) throw createError({ statusCode: 404, statusMessage: "Website not found" });
  const { data, error } = await publicSitesClient.rpc("get_published_website", { site_slug: slug });
  if (error) throw createError({ statusCode: 503, statusMessage: "Website temporarily unavailable" });
  const parsed = publishedWebsite.safeParse(data);
  if (!parsed.success) throw createError({ statusCode: 404, statusMessage: "Website not found" });
  return parsed.data;
}
