import { createHmac } from "node:crypto";
import { defineHandler, useRuntimeConfig } from "nitro";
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

function hasValidTurnCredentials(value: unknown): value is IceServer[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  let hasTurnServer = false;
  const valid = value.every((server) => {
    if (!server || typeof server !== "object") return false;
    const item = server as IceServer;
    const urls = Array.isArray(item.urls) ? item.urls : [item.urls];
    if (!urls.length || !urls.every((url) => typeof url === "string" && isValidIceUrl(url))) return false;
    if (!urls.some((url) => /^(turn|turns):/i.test(url))) return true;
    if (typeof item.username !== "string" || !item.username.length
      || typeof item.credential !== "string" || !item.credential.length) return false;
    hasTurnServer = true;
    return true;
  });
  return valid && hasTurnServer;
}

function legacyTurnCredentials(urlsValue: string, secretValue: string, userId: string) {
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

  const config = useRuntimeConfig(event);
  const turnixToken = (process.env.TURNIX_API_TOKEN || config.turnixApiToken || "").trim();
  console.info("[voice-turn] Turnix token configuration", { configured: Boolean(turnixToken) });
  let turnixFailed = false;

  if (turnixToken) {
    try {
      const response = await fetch("https://turnix.io/api/v1/credentials/ice", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${turnixToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ ttl: 3600 }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        console.error("[voice-turn] Turnix rejected credential request", {
          status: response.status,
          contentType: response.headers.get("content-type"),
        });
        turnixFailed = true;
      } else {
        try {
          const result = await response.json() as { iceServers?: unknown } | null;
          const servers = result?.iceServers;
          if (hasValidTurnCredentials(servers)) {
            console.info("[voice-turn] Turnix credentials validated", { serverCount: servers.length });
            return { iceServers: servers, turnConfigured: true };
          }
          console.error("[voice-turn] Turnix returned an invalid ICE server shape", {
            iceServersIsArray: Array.isArray(servers),
            serverCount: Array.isArray(servers) ? servers.length : 0,
          });
          turnixFailed = true;
        } catch (error) {
          console.error("[voice-turn] Could not parse Turnix JSON response", {
            errorType: error instanceof Error ? error.name : "unknown",
          });
          turnixFailed = true;
        }
      }
    } catch (error) {
      console.error("[voice-turn] Turnix request failed", {
        errorType: error instanceof Error ? error.name : "unknown",
      });
      turnixFailed = true;
    }
  } else {
    console.warn("[voice-turn] Turnix token is not configured in the server runtime");
  }

  const fallback = legacyTurnCredentials(String(config.turnUrls || ""), String(config.turnSharedSecret || ""), userId);
  if (fallback) {
    console.warn("[voice-turn] Returning legacy TURN fallback after Turnix was unavailable", { turnixFailed });
    return { iceServers: fallback, turnConfigured: true };
  }
  if (!turnixToken) return { iceServers: [], turnConfigured: false };

  throw createError({
    statusCode: turnixFailed ? 502 : 503,
    statusMessage: "Valid TURN credentials could not be obtained.",
  });
});
