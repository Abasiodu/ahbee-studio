# Set up TURN for Ahbee AI voice calls

## Important: browser-visible temporary credentials

`NITRO_TURN_SHARED_SECRET` is read by the Nitro server and is never included in the client bundle. The server uses it to create a short-lived TURN username and password for an authorized, active call.

The current direct WebRTC implementation then sends those temporary credentials in the authenticated `/api/voice/turn` response so the browser can pass them to `RTCPeerConnection`. They are therefore visible to that signed-in caller in browser developer tools and to the browser itself. That is necessary for a browser to authenticate directly to a TURN server. The permanent shared secret is not sent to the browser, but the stricter requirement “do not expose generated TURN credentials in browser responses” cannot be met by this direct-browser TURN design. Do not configure TURN if that stricter requirement is mandatory; a different media architecture would be needed.

## What to obtain

This app expects a coturn-compatible service using TURN REST shared-secret authentication. The straightforward option is a small, always-on VPS (for example, a DigitalOcean Droplet) running coturn. Vercel hosts the app/API but is not a TURN server and cannot replace the VPS for UDP media relay.

Obtain or configure:

1. A VPS with a public, stable IPv4 address and firewall controls.
2. A domain or subdomain such as `turn.example.com`, with an A record pointing to that public IP.
3. A TLS certificate whose name matches that domain. A certificate from Let's Encrypt is suitable.
4. A high-entropy shared secret for coturn REST authentication. Configure the same value in coturn and Vercel. Keep it out of source code, `VITE_*` variables, public settings, and logs.
5. The TURN URLs for that host. With the ports below, the app format is:

   ```text
   turn:turn.example.com:3478?transport=udp,turns:turn.example.com:5349?transport=tcp
   ```

   The current server code splits `NITRO_TURN_URLS` on commas and returns the resulting URL list as one `RTCIceServer` entry.

## Configure coturn and the network

Set coturn to use REST shared-secret authentication (`use-auth-secret`) and set `static-auth-secret` to the shared secret from step 4. Also configure the public realm, the server's external IP, the certificate and private-key paths, and a fixed relay port range. For example, the relevant coturn settings could look like this (replace all example values and paths):

```text
realm=turn.example.com
listening-port=3478
tls-listening-port=5349
use-auth-secret
static-auth-secret=<same secret configured in Vercel>
external-ip=<VPS public IPv4>
min-port=49160
max-port=49200
cert=/etc/letsencrypt/live/turn.example.com/fullchain.pem
pkey=/etc/letsencrypt/live/turn.example.com/privkey.pem
```

Open these ports in **both** the VPS provider firewall and the operating-system firewall:

- UDP 3478 for the configured `turn:` URL.
- TCP 5349 for the configured TLS `turns:` URL.
- UDP 49160–49200 for relayed media, matching `min-port` and `max-port` above.

Keep coturn and the certificate renewed and monitored. If your VPS is behind NAT, use coturn's documented public/private `external-ip` format for that provider instead of guessing the mapping.

## Add the values in Vercel

1. Open the Ahbee AI project in Vercel.
2. Go to **Settings → Environment Variables**.
3. Add `NITRO_TURN_URLS` with the comma-separated TURN URLs, for example:

   ```text
   turn:turn.example.com:3478?transport=udp,turns:turn.example.com:5349?transport=tcp
   ```

4. Add `NITRO_TURN_SHARED_SECRET` with the exact coturn `static-auth-secret` value. Do not add a `VITE_` prefix.
5. Select the environments where calls should work (Production; Preview too if you will test preview deployments), save, and create a fresh deployment so Nitro receives the values.

Do not add these values to frontend/public environment settings or commit them to the repository. The TURN URLs are not credentials, but the shared secret is sensitive.

## How Ahbee AI creates credentials

For an authenticated user requesting TURN settings for an ongoing call they are allowed to join, the server creates:

- Username: `<expiry-unix-seconds>:<authenticated-user-id>`
- Password: Base64-encoded HMAC-SHA1 of that username, keyed by `NITRO_TURN_SHARED_SECRET`
- Expiration: one hour after issuance

This matches coturn's REST shared-secret mechanism. The client uses the returned short-lived values with the WebRTC ICE server list alongside the existing Google STUN server. The API does not log the shared secret or generated credential. The short-lived credential is still browser-visible as explained above.

## Local two-user testing

Local two-user testing is feasible if the app is running, Supabase is reachable, and you have two separate confirmed test accounts with an existing two-person DM or access to the same channel. Use two isolated browser contexts/profiles or separate devices so each has its own Supabase session. On localhost, browsers generally permit microphone access; on other origins use HTTPS. Grant microphone permission in both sessions and use headphones.

A local call may connect through STUN without TURN, so that only tests direct connectivity. To test TURN, configure the Nitro server process with the same server-only `NITRO_TURN_URLS` and `NITRO_TURN_SHARED_SECRET` values and test across networks that require relay. Never put the shared secret in React code or a `VITE_*` variable. Verify a successful call and the selected relay path in browser WebRTC diagnostics; do not copy temporary credentials into reports or logs.

An opt-in two-account Playwright DM smoke test is in `e2e-tests/voice-call.spec.ts`. It requires two separate confirmed accounts and an existing two-person DM, configured with `DYAD_VOICE_CALLER_EMAIL`, `DYAD_VOICE_CALLER_PASSWORD`, `DYAD_VOICE_CALLEE_EMAIL`, `DYAD_VOICE_CALLEE_PASSWORD`, and `DYAD_VOICE_CALLEE_USERNAME`. See `docs/voice-call-e2e.md` for its scope and the manual channel, rejection/missed, authorization, TURN-expiry, and browser-compatibility checks.

## Current implementation boundary

Channel calls retain the existing Supabase Realtime signaling and WebRTC mesh path. Direct Message calls now use that path too, with a persistent call record, a two-user recipient row, current two-person membership checks, block checks, and answer/reject/missed/end transitions. TURN credentials are only added when the Nitro server has TURN URLs and the shared secret; otherwise a call can attempt STUN-only connectivity. Neither the automated smoke test nor a real-device two-way audio run has been executed in this audit, so production audio connectivity remains unverified.
