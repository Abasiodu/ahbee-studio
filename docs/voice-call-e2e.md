# Ahbee AI voice-call end-to-end verification

This is a manual verification plan, not a record of tests already run. Production two-way-audio verification is still blocked on a configured TURN service and access to separate authenticated test accounts. For TURN provisioning and Vercel setup, see [Set up TURN for Ahbee AI voice calls](./voice-turn-setup.md).

## Required setup

- A confirmed admin account whose email passes `is_chat_admin_verified()` (`info@ahbeeagency.com`).
- Two separate confirmed member accounts, A and B, with access to a private test channel. For the unauthorized test, use a separate confirmed account C that is not a member.
- HTTPS app origin, microphone permissions, and two real audio endpoints. Use headphones to avoid feedback. Two browser contexts on one computer can verify signaling, but independent devices/networks are preferable for network-path coverage.
- A coturn-compatible TURN service configured with REST authentication. Set server-only deployment variables:
  - `NITRO_TURN_URLS=turn:<host>:3478?transport=udp,turns:<host>:5349?transport=tcp` (replace with the provider's actual UDP/TCP/TLS endpoints)
  - `NITRO_TURN_SHARED_SECRET=<coturn static-auth-secret>`
  Never use a `VITE_` prefix for the shared secret. Coturn must enable `use-auth-secret` and use that same `static-auth-secret`; configure its public `realm`, TLS certificate for `turns:`, external IP, and an allowed relay port range. Open UDP 3478, TCP/TLS 5349, and the chosen relay range in the provider firewall. The server endpoint returns one-hour HMAC-SHA1 REST credentials per authorized user after checking active-call membership.

Without those server variables, clients use the configured Google STUN server only. Direct connections can work, but restrictive NAT/firewall networks may fail; that is not production-grade connectivity.

## Two-user audio checks

1. Sign in as the admin in client A and as a channel member in client B. Confirm B is already a member before the call.
2. From A, start a call for the private channel. Confirm B receives the in-app incoming-call UI and the user's saved Classic/Gentle/Bright ringtone.
3. Answer in B and grant microphone permission. Confirm both clients show the same channel, elapsed duration, two participants, participant display names, and a connected status.
4. Speak into A and confirm B hears it; then speak into B and confirm A hears it. Record each direction independently.
5. Mute B, speak from B, and confirm A no longer hears B. Unmute and confirm audio resumes. Toggle speaker output and verify received audio pauses/resumes where the browser supports it.
6. While A remains connected, have a third authorized member join several minutes later from the channel call banner or Calls history. Confirm all participants receive audio and the displayed count/names update.
7. Have B leave. Confirm A's participant list and count update and the call remains active. Rejoin B and verify negotiation recovers.
8. As admin A, select **End for everyone**. Confirm B's microphone/audio UI terminates, all clients show ended state, and the Calls list no longer reports an ongoing call.
9. Before the call, set B's ringtone to each of Classic, Gentle, and Bright in turn; trigger a fresh call each time and verify its distinct tone. Dismiss/answer/end each call and confirm no ringtone continues and a second call does not overlap it.

## Authorization check

1. Sign in as C, who is not a member of the private channel. Attempt to open the call ID through the UI and request `/api/voice/turn?callId=<active-call-id>` with C's bearer session.
2. Expected result: the credential endpoint returns HTTP 403 and C cannot subscribe to `voice-call:room:<channel-id>` or exchange offers/ICE candidates.
3. Repeat with C added as a channel member. The request should become eligible while the call remains ongoing, subject to the channel's membership policy.

Capture browser console/network output and each participant's visible connection state for every run. A successful UI transition alone is not evidence of two-way audio; both speech directions must be heard and documented.
