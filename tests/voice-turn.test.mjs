import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { createHmac } from "node:crypto";
import vm from "node:vm";

// Run the actual route with mocked Nitro and Supabase; never contact production.
async function handlerFor({ userId = "a", callStatus = "ongoing", blocks = [], rate = true, config = {}, env = {}, auth = true, room = false } = {}) {
  const context = vm.createContext({ URL, Date, Headers, process: { env } });
  const queried = [];
  const call = { id: "call", caller_id: "a", participants: ["a", "b"], channel_id: room ? "room" : null, direct_message_conversation_id: room ? null : "dm" };
  const createError = ({ statusCode, statusMessage }) => Object.assign(new Error(statusMessage), { statusCode });
  const supabase = {
    from(table) {
      queried.push(table);
      const result = {
        select() { return result; }, eq() { return result; }, in() { return result; },
        async maybeSingle() {
          if (table === "call_history") return { data: callStatus === "ongoing" ? call : null };
          if (table === "chat_room_members") return { data: userId === "b" ? { user_id: "b" } : null };
          if (table === "chat_rooms") return { data: { visibility: "private" } };
          return { data: null };
        },
        then(resolve, reject) {
          const data = table === "direct_message_participants" ? [{ user_id: "a" }, { user_id: "b" }] : blocks;
          return Promise.resolve({ data }).then(resolve, reject);
        }
      };
      return result;
    },
    async rpc(name) {
      queried.push(name);
      return { data: rate };
    }
  };
  const imports = {
    "node:crypto": { createHmac },
    "nitro": { defineHandler: (fn) => fn },
    "nitro/runtime-config": { useRuntimeConfig: () => config },
    "nitro/h3": { createError, getQuery: () => ({ callId: "call" }) },
    "../../../utils/integrations": { verifyUserWithClient: async () => {
      if (!auth) throw createError({ statusCode: 401, statusMessage: "Unauthorized" });
      return { userId, supabase };
    } }
  };
  const source = stripTypeScriptTypes(readFileSync(new URL("../server/routes/api/voice/turn.get.ts", import.meta.url), "utf8"));
  const mod = new vm.SourceTextModule(source, { context });
  await mod.link((specifier) => {
    const values = imports[specifier];
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    }, { context });
  });
  await mod.evaluate();
  const headers = new Headers();
  return { run: () => mod.namespace.default({ res: { headers } }), queried, headers };
}
const config = { turnUrls: "turn:relay.example.com:3478?transport=udp", turnSharedSecret: "test-only-secret" };

test("configured relay: authorized user receives a short-lived per-user HMAC, not the shared secret", async () => {
  const { run, queried, headers } = await handlerFor({ config });
  const output = await run();
  assert.equal(headers.get("Cache-Control"), "private, no-store");
  assert.equal(output.turnConfigured, true);
  const server = output.iceServers[0];
  const [expiry, user] = server.username.split(":");
  assert.equal(user, "a");
  assert.ok(Number(expiry) > Date.now()/1000 && Number(expiry) <= Date.now()/1000 + 3600);
  assert.equal(server.credential, createHmac("sha1", config.turnSharedSecret).update(server.username).digest("base64"));
  assert.ok(!JSON.stringify(output).includes(config.turnSharedSecret));
  assert.ok(queried.includes("consume_voice_turn_credential_request"));
});

test("Metered credentials are returned directly without coturn HMAC derivation", async () => {
  const metered = {
    meteredTurnUrls: "turn:global.relay.metered.ca:80?transport=udp,turns:global.relay.metered.ca:443?transport=tcp",
    meteredTurnUsername: "metered-test-user",
    meteredTurnPassword: "metered-test-password",
  };
  const { run, queried } = await handlerFor({ config: metered });
  const output = await run();
  assert.equal(output.turnConfigured, true);
  assert.deepEqual(output.iceServers, [{
    urls: ["turn:global.relay.metered.ca:80?transport=udp", "turns:global.relay.metered.ca:443?transport=tcp"],
    username: metered.meteredTurnUsername,
    credential: metered.meteredTurnPassword,
  }]);
  assert.ok(queried.includes("consume_voice_turn_credential_request"));
});

test("NITRO Metered variables are read when Nitro runtime config has no values", async () => {
  const { run, headers } = await handlerFor({ env: {
    NITRO_METERED_TURN_USERNAME: "env-metered-user",
    NITRO_METERED_TURN_PASSWORD: "env-metered-password",
    NITRO_METERED_TURN_URLS: "turn:global.relay.metered.ca:80?transport=udp",
  } });
  const output = await run();
  assert.deepEqual(output.iceServers[0], {
    urls: ["turn:global.relay.metered.ca:80?transport=udp"],
    username: "env-metered-user",
    credential: "env-metered-password",
  });
  assert.equal(headers.get("X-Metered-Turn-Username-Present"), "true");
  assert.equal(headers.get("X-Metered-Turn-Password-Present"), "true");
  assert.equal(headers.get("X-Metered-Turn-Urls-Present"), "true");
});

test("partial Metered configuration is rejected instead of falling back to a different credential format", async () => {
  const { run, headers } = await handlerFor({ config: { meteredTurnUsername: "metered-test-user" } });
  await assert.rejects(run, { statusCode: 503 });
  assert.equal(headers.get("X-Metered-Turn-Username-Present"), "true");
  assert.equal(headers.get("X-Metered-Turn-Password-Present"), "false");
  assert.equal(headers.get("X-Metered-Turn-Urls-Present"), "false");
});

test("unauthenticated, unrelated, blocked and ended calls are denied", async () => {
  for (const [options, statusCode] of [
    [{ auth: false }, 401],
    [{ userId: "c" }, 403],
    [{ blocks: [{ blocker_id: "a", blocked_id: "b" }] }, 403],
    [{ callStatus: "ended" }, 403],
    [{ userId: "c", room: true }, 403],
  ]) {
    const { run } = await handlerFor({ config, ...options });
    await assert.rejects(run, { statusCode });
  }
});

test("authorized channel member receives relay credentials; rate-limit rejection remains enforced", async () => {
  const { run } = await handlerFor({ config, userId: "b", room: true });
  assert.equal((await run()).turnConfigured, true);
  const limited = await handlerFor({ config, rate: false });
  await assert.rejects(limited.run, { statusCode: 429 });
});

test("missing configuration returns STUN fallback; partial or invalid config is rejected", async () => {
  const missing = await handlerFor();
  assert.equal((await missing.run()).turnConfigured, false);
  for (const bad of [{ turnUrls: config.turnUrls }, { ...config, turnUrls: "turn:relay.example.com/path" }]) {
    const { run } = await handlerFor({ config: bad });
    await assert.rejects(run, { statusCode: 503 });
  }
});
