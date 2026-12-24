import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { getServiceClient, verifyUserWithClient } from "../../../utils/gsc";

export default defineHandler(async (event) => {
  const { supabase: userClient } = await verifyUserWithClient(event);
  const { data: isAdmin, error: adminError } = await userClient.rpc("is_chat_admin_verified");
  if (adminError || isAdmin !== true) throw createError({ statusCode: 403, statusMessage: "Administrator access required." });
  const { data, error } = await getServiceClient().from("wallet_transactions")
    .select("user_id,reference,kind,amount_kobo,status,description,created_at,processed_at")
    .in("status", ["pending", "failed"]).order("created_at", { ascending: false }).limit(100);
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not load wallet payment reviews." });
  return { transactions: data || [] };
});
