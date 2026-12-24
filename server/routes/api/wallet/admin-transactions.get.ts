import { defineHandler } from "nitro";
import { createError } from "nitro/h3";
import { verifyUser, getServiceClient } from "../../../utils/gsc";

export default defineHandler(async (event) => {
  const userId = await verifyUser(event);
  const service = getServiceClient();
  const [{ data: admin }, { data: userData }] = await Promise.all([
    service.from("admin_users").select("user_id").eq("user_id", userId).maybeSingle(),
    service.auth.admin.getUserById(userId),
  ]);
  if (!admin || !userData.user?.email_confirmed_at || userData.user.email?.toLowerCase() !== "info@ahbeeagency.com") {
    throw createError({ statusCode: 403, statusMessage: "Administrator access required." });
  }
  const { data, error } = await service.from("wallet_transactions")
    .select("id,user_id,reference,kind,amount_kobo,status,description,created_at,processed_at")
    .order("created_at", { ascending: false }).limit(250);
  if (error) throw createError({ statusCode: 503, statusMessage: "Could not load wallet transactions." });
  return { transactions: data ?? [] };
});
