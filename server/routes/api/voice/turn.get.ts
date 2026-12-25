import { createHmac } from "node:crypto";
import { defineHandler, useRuntimeConfig } from "nitro";
import { createError, getQuery, setResponseHeader } from "nitro/h3";
import { verifyUserWithClient } from "../../../utils/integrations";

export default defineHandler(async (event) => {
  const { userId, supabase } = await verifyUserWithClient(event);
  const { data: withinLimit, error: limitError } = await supabase.rpc("consume_voice_turn_credential_request");
  if (limitError) {
    throw createError({ statusCode: 503, statusMessage: "TURN credentials are temporarily unavailable." });
  }
  if (!withinLimit) {
    setResponseHeader(event, "Retry-After", "60");
    throw createError({ statusCode: 429, statusMessage: "Too many TURN credential requests." });
  }

  const callId = getQuery(event).callId;
  if (typeof callId !== "string") {
    throw createError({ statusCode: 400, statusMessage: "A call ID is required." });
  }

  const { data: call, error } = await supabase
    .from("call_history")
    .select("id, channel_id, direct_message_conversation_id, caller_id, participants")
    .eq("id", callId)
    .eq("status", "ongoing")
    .maybeSingle();
  if (error || !call) {
    throw createError({ statusCode: 403, statusMessage: "This call is unavailable." });
  }

  let authorized = false;
  if (call.channel_id) {
    authorized = call.caller_id === userId;
    if (!authorized) {
      const [{ data: recipient }, { data: member }, { data: room }] = await Promise.all([
        supabase.from("call_recipients").select("user_id").eq("call_id", callId).eq("user_id", userId).maybeSingle(),
        supabase.from("chat_room_members").select("user_id").eq("room_id", call.channel_id).eq("user_id", userId).maybeSingle(),
        supabase.from("chat_rooms").select("visibility, membership_policy").eq("id", call.channel_id).maybeSingle(),
      ]);
      authorized = Boolean(recipient || member || (room?.visibility === "public" && room?.membership_policy === "open"));
    }
  } else if (call.direct_message_conversation_id && call.participants?.includes(userId)) {
    const [{ data: dmParticipant }, { data: recipient }] = await Promise.all([
      supabase
        .from("direct_message_participants")
        .select("user_id")
        .eq("conversation_id", call.direct_message_conversation_id)
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("call_recipients")
        .select("user_id")
        .eq("call_id", callId)
        .eq("user_id", userId)
        .maybeSingle(),
    ]);
    authorized = Boolean(dmParticipant && (call.caller_id === userId || recipient));
  }

  if (!authorized) {
    throw createError({ statusCode: 403, statusMessage: "You are not an authorized participant in this call." });
  }

  const config = useRuntimeConfig(event);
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
