import { createHmac } from "node:crypto";
import { defineHandler } from "nitro";
import { createError, getQuery } from "nitro/h3";
import { verifyUserWithClient } from "../../../utils/integrations";

type IceServer = {
  urls: string | string[];
  username?: string;
  credential?: string;
};

function isValidIceUrl(value: string) {
  if (!/^(stun|stuns|turn|turns):/i.test(value)) return false;
  try {
    const url = new URL(`https://${value.replace(/^(stun|stuns|turn|turns):/i, "")}`);
    return Boolean(url.hostname) && !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}

function configuredTurnCredentials(urlsValue: string, secretValue: string, userId: string) {
  const urls = urlsValue.split(",").map((value) => value.trim()).filter(Boolean);
  const secret = secretValue.trim();
  if (!urls.length || !secret || urls.some((url) => !/^turns?:/i.test(url) || !isValidIceUrl(url))) return null;

  const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60;
  const username = `${expiresAt}:${userId}`;
  const credential = createHmac("sha1", secret).update(username).digest("base64");
  return [{ urls, username, credential }];
}

export default defineHandler(async (event) => {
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

  const { data: withinLimit, error: rateLimitError } = await supabase.rpc("consume_voice_turn_credential_request", { p_user_id: userId });
  if (rateLimitError) {
    throw createError({ statusCode: 503, statusMessage: "TURN credential service is unavailable." });
  }
  if (withinLimit !== true) {
    throw createError({ statusCode: 429, statusMessage: "Too many TURN credential requests. Try again shortly." });
  }

  const cloudflareEnv = (event.context as { cloudflare?: { env?: Record<string, unknown> } }).cloudflare?.env;
  const nodeEnv = typeof process !== "undefined" ? process.env : undefined;
  const turnUrls = String(cloudflareEnv?.NITRO_TURN_URLS ?? nodeEnv?.NITRO_TURN_URLS ?? "");
  const turnSecret = String(cloudflareEnv?.NITRO_TURN_SHARED_SECRET ?? nodeEnv?.NITRO_TURN_SHARED_SECRET ?? "");
  const turnServers = configuredTurnCredentials(turnUrls, turnSecret, userId);
  return { iceServers: turnServers || [], turnConfigured: Boolean(turnServers) };
});
