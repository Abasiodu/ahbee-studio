import { createHmac } from "node:crypto";
import { defineHandler } from "nitro";
import { useRuntimeConfig } from "nitro/runtime-config";
import { createError, getQuery } from "nitro/h3";
import { verifyUserWithClient } from "../../../utils/integrations";

function isValidTurnUrl(value: string) {
  if (!/^turns?:/i.test(value)) return false;
  try {
    const url = new URL(`https://${value.replace(/^turns?:/i, "")}`);
    return Boolean(url.hostname) && !url.username && !url.password && url.pathname === "/" && !url.hash
      && !/\s/.test(value) && (!url.search || /^\?transport=(udp|tcp)$/i.test(url.search));
  } catch {
    return false;
  }
}

export default defineHandler(async (event) => {
  event.res.headers.set("Cache-Control", "private, no-store");
  const { userId, supabase } = await verifyUserWithClient(event);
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
      const [{ data: member }, { data: room }] = await Promise.all([
        supabase.from("chat_room_members").select("user_id").eq("room_id", call.channel_id).eq("user_id", userId).maybeSingle(),
        supabase.from("chat_rooms").select("visibility, membership_policy").eq("id", call.channel_id).maybeSingle(),
      ]);
      authorized = Boolean(member || (room?.visibility === "public" && room?.membership_policy === "open"));
    }
  } else if (call.direct_message_conversation_id) {
    const { data: members, error: membersError } = await supabase.from("direct_message_participants")
      .select("user_id").eq("conversation_id", call.direct_message_conversation_id);
    const memberIds = (members || []).map((member) => member.user_id).sort();
    const callParticipantIds = [...(call.participants || [])].sort();
    if (!membersError && memberIds.length === 2 && memberIds.includes(userId)
      && callParticipantIds.length === 2 && memberIds.every((memberId, index) => memberId === callParticipantIds[index])) {
      const { data: blocks, error: blockError } = await supabase.from("user_blocks").select("blocker_id, blocked_id")
        .in("blocker_id", memberIds).in("blocked_id", memberIds);
      authorized = !blockError && (blocks || []).length === 0;
    }
  }

  if (!authorized) {
    throw createError({ statusCode: 403, statusMessage: "You are not a participant in this call." });
  }

  const config = useRuntimeConfig();
  const environment = typeof process === "undefined" ? {} : process.env;
  const meteredUrls = String(config.meteredTurnUrls || environment.NITRO_METERED_TURN_URLS || "").split(",").map((value) => value.trim()).filter(Boolean);
  const meteredUsername = String(config.meteredTurnUsername || environment.NITRO_METERED_TURN_USERNAME || "").trim();
  const meteredPassword = String(config.meteredTurnPassword || environment.NITRO_METERED_TURN_PASSWORD || "").trim();
  const meteredPresence = {
    username: Boolean(meteredUsername),
    password: Boolean(meteredPassword),
    urls: Boolean(meteredUrls.length),
  };
  event.res.headers.set("X-Metered-Turn-Username-Present", String(meteredPresence.username));
  event.res.headers.set("X-Metered-Turn-Password-Present", String(meteredPresence.password));
  event.res.headers.set("X-Metered-Turn-Urls-Present", String(meteredPresence.urls));
  const hasMeteredConfig = Boolean(meteredUrls.length || meteredUsername || meteredPassword);
  let iceServers: Array<{ urls: string[]; username: string; credential: string }>;

  if (hasMeteredConfig) {
    if (!meteredUrls.length || !meteredUsername || !meteredPassword) {
      throw createError({ statusCode: 503, statusMessage: "Metered TURN configuration is incomplete." });
    }
    if (meteredUrls.some((url) => !isValidTurnUrl(url))) {
      throw createError({ statusCode: 503, statusMessage: "Metered TURN configuration is invalid." });
    }
    iceServers = [{ urls: meteredUrls, username: meteredUsername, credential: meteredPassword }];
  } else {
    const urls = String(config.turnUrls || "").split(",").map((value) => value.trim()).filter(Boolean);
    const secret = String(config.turnSharedSecret || "").trim();
    if (!urls.length && !secret) return { iceServers: [], turnConfigured: false };
    if (!urls.length || !secret) {
      throw createError({ statusCode: 503, statusMessage: "TURN service configuration is incomplete." });
    }
    if (urls.some((url) => !isValidTurnUrl(url))) {
      throw createError({ statusCode: 503, statusMessage: "TURN service configuration is invalid." });
    }
    const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60;
    const username = `${expiresAt}:${userId}`;
    const credential = createHmac("sha1", secret).update(username).digest("base64");
    iceServers = [{ urls, username, credential }];
  }

  const { data: withinLimit, error: rateLimitError } = await supabase.rpc("consume_voice_turn_credential_request", { p_user_id: userId });
  if (rateLimitError) {
    throw createError({ statusCode: 503, statusMessage: "TURN credential service is unavailable." });
  }
  if (withinLimit !== true) {
    throw createError({ statusCode: 429, statusMessage: "Too many TURN credential requests. Try again shortly." });
  }

  return { iceServers, turnConfigured: true };
});
