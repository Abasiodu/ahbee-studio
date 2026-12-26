import { test } from "node:test";
import assert from "node:assert/strict";
import { flushRemoteCandidates, readTurnServers } from "../src/lib/voice-ice.ts";

const good = { urls: ["turn:relay.example.com:3478?transport=udp", "turns:relay.example.com:443?transport=tcp"], username: "temp", credential: "test-only" };

test("valid TURN response is preserved, including UDP and TLS fallback", () => {
  assert.deepEqual(readTurnServers({ turnConfigured: true, iceServers: [good] }), [good]);
});

test("missing config, malformed data, and STUN-only results fall back to direct connectivity", () => {
  for (const response of [null, {}, { turnConfigured: false, iceServers: [good] }, { turnConfigured: true, iceServers: "oops" }, { turnConfigured: true, iceServers: [{ urls: "stun:example.com" }] }]) {
    assert.deepEqual(readTurnServers(response), []);
  }
});

test("invalid TURN entries cannot reach the peer constructor, but valid entries survive", () => {
  const bad = [
    { ...good, credential: "" },
    { ...good, urls: "turn:relay.example.com/path" },
    { ...good, urls: "turn:relay.example.com?transport=invalid" },
    { ...good, urls: "turn:abc:password@relay.example.com" },
    { ...good, urls: "turn:relay.example.com#anchor" },
  ];
  assert.deepEqual(readTurnServers({ turnConfigured: true, iceServers: [...bad, good] }), [good]);
});

for (const type of ["offer", "answer"]) {
  test(`early ICE is retained until remote ${type} then applied exactly once`, async () => {
    const pending = new Map([["peer", [{ candidate: "early-1" }, { candidate: "early-2" }]], ["other", [{ candidate: "untouched" }]]]);
    const seen = [];
    const peer = { remoteDescription: null, async addIceCandidate(value) { seen.push(value.candidate); } };
    assert.deepEqual(await flushRemoteCandidates(peer, pending, "peer"), { applied: 0, failed: 0 });
    assert.equal(pending.get("peer").length, 2);
    peer.remoteDescription = { type, sdp: "stub" };
    assert.deepEqual(await flushRemoteCandidates(peer, pending, "peer"), { applied: 2, failed: 0 });
    assert.deepEqual(seen, ["early-1", "early-2"]);
    assert.equal(pending.has("peer"), false);
    assert.equal(pending.get("other").length, 1);
    assert.deepEqual(await flushRemoteCandidates(peer, pending, "peer"), { applied: 0, failed: 0 });
  });
}

test("one rejected candidate and a new queued arrival do not discard subsequent valid ICE", async () => {
  const pending = new Map([["peer", [{ candidate: "bad" }, { candidate: "good" }]]]);
  const seen = [];
  const peer = { remoteDescription: { type: "answer" }, async addIceCandidate(value) {
    if (value.candidate === "bad") {
      pending.set("peer", [{ candidate: "later" }]);
      throw new Error("stale");
    }
    seen.push(value.candidate);
  } };
  assert.deepEqual(await flushRemoteCandidates(peer, pending, "peer"), { applied: 2, failed: 1 });
  assert.deepEqual(seen, ["good", "later"]);
  assert.equal(pending.has("peer"), false);
});
