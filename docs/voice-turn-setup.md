# TURN setup for Ahbee AI voice calls

Ahbee AI uses Turnix to request temporary WebRTC ICE credentials from the server-side `/api/voice/turn` endpoint. See the [Turnix ICE credentials API](https://turnix.io/docs/api-reference/credentials) and [authentication documentation](https://turnix.io/docs/api-reference/authentication).

## Vercel configuration

Add the server environment variable to the Ahbee AI Vercel project and redeploy:

```text
TURNIX_API_TOKEN=<your Turnix API token>
```

The endpoint also reads Nitro's mapped runtime variable `NITRO_TURNIX_API_TOKEN`; either name is server-only. The Turnix route logs only whether a token is configured, the provider HTTP status/content type, and whether the ICE response passed validation. It never logs the token, response body, or temporary credentials.

Do not use a `VITE_` prefix or put the token in client code. The server sends it as a Bearer token to `https://turnix.io/api/v1/credentials/ice` with `{ "ttl": 3600 }`. Only validated temporary `iceServers` are returned to an authenticated, authorized call participant. The browser needs those temporary usernames and credentials to configure WebRTC; the long-lived Turnix API token is never returned.

The endpoint preserves the existing ongoing-call, channel-membership, DM-participant, block, and rate-limit checks. Turnix requests time out after 10 seconds. Missing configuration, provider errors, and invalid ICE responses do not produce a successful Turnix result.

## Legacy coturn fallback

Until Turnix has been confirmed with a real relay call, the existing coturn shared-secret fallback remains available. It uses the optional server-side `NITRO_TURN_URLS` and `NITRO_TURN_SHARED_SECRET` settings. Remove those only after Turnix has been verified. No database changes are required for Turnix.

## Verification

A successful API response and valid ICE server data confirm credential retrieval, not that media is using a relay. Confirm a real call and inspect WebRTC candidate-pair statistics to verify a `relay` candidate was selected. The Turnix API token must not appear in browser network responses or logs.

For the existing two-account call test plan, see [voice-call-e2e.md](./voice-call-e2e.md). Real relay connectivity has not been claimed until tested with a real call and a network that requires TURN.

For comparison, Ahbee AI's legacy coturn-style credentials use the shared-secret REST mechanism. Keep that fallback only as long as required; it should not be confused with Turnix's API-token credential flow.

## Temporary credential visibility

WebRTC browsers must receive temporary TURN usernames and credentials to authenticate to a TURN server. Those temporary values are visible to the authorized browser. The permanent Turnix API token remains server-only.

## Calling behavior

DM calls and channel calls retain the existing Supabase authorization, signaling, incoming-call notifications, ringtone preferences, and admin controls. The client requests fresh TURN credentials immediately before creating each new peer connection and uses valid returned ICE server entries alongside the existing Google STUN server. If valid TURN credentials cannot be obtained, the current warning remains visible and the call may still attempt direct STUN connectivity.

Turnix operation and relay selection must be verified with an authorized real call; this document does not claim that a relay call has passed.

## Local and browser testing

An opt-in two-account Playwright DM smoke test is in `e2e-tests/voice-call.spec.ts`. It requires the test credentials listed in `docs/voice-call-e2e.md` and checks signaling/audio packet exchange, mute, and ending. It does not by itself prove that Turnix relay candidates were selected. Use separate authorized accounts and a restrictive network for relay verification, then inspect WebRTC candidate-pair stats without copying temporary credentials into logs or reports.

The Vercel variable must be available to the Nitro server in the deployment environment being tested. Never expose it in frontend environment variables or commit it to the repository.

## Legacy coturn configuration details

The optional fallback requires a coturn-compatible service using REST shared-secret authentication, `NITRO_TURN_URLS`, and the matching `NITRO_TURN_SHARED_SECRET`. Those settings are not required for Turnix when its credential API is operating. Remove the fallback configuration only after Turnix has been proven with a real relay call.

The direct WebRTC implementation returns temporary credentials to the authorized browser. That is required for browser-to-TURN authentication; the permanent provider token and coturn shared secret remain server-only.

## Test prerequisites

For real call verification, use two separate confirmed accounts, an existing two-person DM or channel membership, HTTPS (or localhost), microphone permission, and independent audio endpoints. To verify relay use rather than direct connectivity, test on networks that require TURN and confirm the selected candidate pair is relayed. Do not mark the integration as working based only on a successful credentials response.

The optional previous coturn variables are server-only and remain supported as fallback until Turnix is verified. No new database tables or signaling paths are part of this integration.

## Turnix API contract used by the endpoint

- `POST https://turnix.io/api/v1/credentials/ice`
- `Authorization: Bearer <TURNIX_API_TOKEN>`
- JSON body `{ "ttl": 3600 }`
- Response must contain an `iceServers` array with at least one valid TURN URL and its temporary username and credential. STUN entries may also be returned.

The endpoint validates this shape before marking TURN configured. If the response is malformed or the provider fails, it attempts the existing coturn fallback; if neither source provides valid credentials, the client keeps the warning visible.

