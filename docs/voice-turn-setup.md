# ICE setup for Ahbee AI voice calls

Voice calls use the existing authenticated `/api/voice/turn` endpoint to return configured ICE servers to authorized participants. The endpoint retains the call, channel/DM participant, block, and rate-limit checks.

## Optional coturn configuration

To provide relay connectivity, configure the Nitro server with:

```text
NITRO_TURN_URLS=turn:<host>:3478?transport=udp,turns:<host>:5349?transport=tcp
NITRO_TURN_SHARED_SECRET=<coturn static-auth-secret>
```

The coturn server must use REST shared-secret authentication with the same secret. Configure its realm, TLS certificate for `turns:`, external IP, relay port range, and firewall. These settings stay server-side. The server generates temporary credentials for the authenticated participant; only those temporary WebRTC credentials are returned to the browser.

When these settings are absent or invalid, the endpoint returns no TURN entries and the client uses its existing Google STUN server. Direct connectivity can work, but restrictive NAT/firewall networks may require a TURN relay.

## Verification

An ICE configuration response alone does not prove that media is relayed or audible. For relay checks, make an authorized call on a network that requires TURN and inspect the selected candidate pair for a `relay` candidate. Verify audio bytes increase in both directions and confirm participants can hear one another.

The opt-in two-account DM Playwright test is `e2e-tests/voice-call.spec.ts`; its required test variables and setup are documented in `docs/voice-call-e2e.md`. It checks RTP packet exchange, mute/unmute, and call ending using a synthetic microphone. It does not prove intelligible audio or relay selection on real devices.

No database changes are required for ICE configuration. The existing incoming-call, ringtone, missed-call, call-history, and Supabase signaling flows remain unchanged.
