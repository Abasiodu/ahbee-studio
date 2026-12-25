import { createHmac } from "node:crypto";
import { defineHandler, useRuntimeConfig } from "nitro";
import { createError, getQuery } from "nitro/h3";
import { verifyUserWithClient } from "../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const callId = getQuery(event).callId;
  if (typeof callId !== "string") {
    throw createError({ statusCode: 400, statusMessage: "A call ID is required." });
  }

  const { data: call, error } = await supabase
    .from("call_history")
    .select("id, channel_id, caller_id")
    .eq("id", callId)
    .eq("status", "ongoing")
    .maybeSingle();
  if (error || !call || !call.channel_id) {
    throw createError({ statusCode: 403, statusMessage: "This call is unavailable." });
  }

  let authorized = call.caller_id === userId;
  if (!authorized) {
    const [{ data: recipient }, { data: member }, { data: room }] = await Promise.all([
      supabase.from("call_recipients").select("user_id").eq("call_id", callId).eq("user_id", userId).maybeSingle(),
      supabase.from("chat_room_members").select("user_id").eq("room_id", call.channel_id).eq("user_id", userId).maybeSingle(),
      supabase.from("chat_rooms").select("visibility, membership_policy").eq("id", call.channel_id).maybeSingle(),
    ]);
    authorized = Boolean(recipient || member || (room?.visibility === "public" && room?.membership_policy === "open"));
  }
  if (!authorized) {
    throw createError({ statusCode: 403, statusMessage: "You are not a member of this channel." });
  }

  const config = useRuntimeConfig();
  const urls = String(config.turnUrls || "").split(",").map((value) => value.trim()).filter(Boolean);
  const secret = String(config.turnSharedSecret || "");
  if (!urls.length || !secret) return { iceServers: [], turnConfigured: false };

  const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60;
  const username = `${expiresAt}:${userId}`;
  const credential = createHmac("sha1", secret).update(username).digest("base64");
  return {
    iceServers: [{ urls, username, credential }],
    turnConfigured: true,
  };
});
