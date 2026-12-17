import { createClient } from "@supabase/supabase-js";
import { createError } from "nitro/h3";
import { publishedWebsite } from "./published-website";

export const publicSitesClient = createClient(
  process.env.VITE_SUPABASE_URL || "https://urkazogwcbpdolklwezk.supabase.co",
  process.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_dzY9tahuip82T-VObt1FCA_RLLozKcq",
  { auth: { persistSession: false, autoRefreshToken: false } },
);

export async function getPublishedWebsite(slug: string | undefined) {
  if (!slug || !/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/.test(slug)) throw createError({ statusCode: 404, statusMessage: "Website not found" });
  const { data, error } = await publicSitesClient.rpc("get_published_website", { site_slug: slug });
  if (error) throw createError({ statusCode: 503, statusMessage: "Website temporarily unavailable" });
  const parsed = publishedWebsite.safeParse(data);
  if (!parsed.success) throw createError({ statusCode: 404, statusMessage: "Website not found" });
  return parsed.data;
}
