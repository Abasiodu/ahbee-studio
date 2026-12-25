# Ahbee AI voice-call verification plan

This is a test procedure, not a record of completed tests. No two-user audio or authorization run is claimed. For TURN provisioning and Vercel variables, see [Set up TURN for Ahbee AI voice calls](./voice-turn-setup.md).

## Accounts and devices

- Account A: confirmed chat admin for channel-call and admin-termination checks.
- Account B: confirmed user and member of the private test channel; also the other participant in a two-person DM with A.
- Account C: confirmed user who is neither a member of the private channel nor a participant in the DM.
- Use separate browser profiles or devices to keep A and B sessions separate. Grant microphone permission, use headphones, and test both directions. For mobile compatibility use a real iOS Safari or Android Chrome device; desktop Chrome/Firefox/Safari should be checked separately.

## Channel call

1. Sign in as A and B in separate sessions. From A, start a call in a private channel containing B. Confirm B receives the incoming call UI and the saved Classic, Gentle, or Bright ringtone.
2. Answer in B. Confirm both show a connected state and the expected participants. Speak first from A and confirm B hears it, then speak from B and confirm A hears it.
3. Mute B and confirm A no longer hears B. Unmute and confirm audio resumes.
4. While A and B remain connected, have another authorized channel member join later. Confirm the new participant connects and participant names/count update for everyone.
5. Have B leave. Confirm B's microphone stops and A's participant list updates. If B rejoins, verify audio negotiation recovers.
6. As admin A, use **End for everyone**. Confirm B's call stops, the call history changes out of ongoing status, and no microphone tracks remain active.
7. Let another incoming channel call ring without answering, then use **Dismiss as missed**. Confirm B's recipient history reports missed. Also test the 30-second unanswered timeout.

## Direct Message call

1. Open the existing two-person DM as A and confirm the **Call** action is available. Start the call; B should receive the same incoming UI and their selected ringtone.
2. Answer in B. Confirm the call uses only A and B, both show connected, and each can hear the other.
3. Test mute/unmute in both directions. Have B leave and confirm A remains in the call; have the caller A end the call and confirm both sides close.
4. Start another DM call and reject it from B. Confirm the caller sees the call end and history reports rejected.
5. Start another call and do not answer for 30 seconds. Confirm it becomes a no-answer/missed record and no incoming notification remains.
6. Attempt an overlapping call in the same DM while one is ongoing. Confirm the unique active-call constraint rejects the second call cleanly.

## Authorization and TURN

1. With a live private channel call, sign in as C and request `/api/voice/turn?callId=<call-id>` using C's own session. Expected: HTTP 403. Attempt to subscribe to the room call's private Realtime topic; it must not become `SUBSCRIBED`.
2. Repeat against a live A–B DM call. C must receive HTTP 403 and must not subscribe to `voice-call:dm:<conversation-id>`. A user who is not one of those two DM participants must not receive call notifications or WebRTC signals.
3. For a valid caller or recipient, verify the endpoint returns TURN settings only while that call is ongoing. Once the call ends, a new request must fail authorization. Verify eleven credential requests inside one minute for one user: the first ten may proceed and the next must return HTTP 429 with `Retry-After: 60`. Do not copy, log, or share the temporary credential value.
4. Verify the TURN username's expiry timestamp is about one hour after issuance. Confirm coturn accepts it before expiry and rejects a fresh allocation using it after expiry. Keep this check in staging; do not wait an hour in a production call just to test expiry.
5. With TURN configured, inspect WebRTC stats to verify a relay candidate/path on a network that requires relay. STUN-only connectivity is not a TURN test. The permanent `NITRO_TURN_SHARED_SECRET` must never appear in browser assets, browser responses, or logs. Short-lived generated credentials do appear in the authenticated response because direct browser-to-TURN authentication requires them.

## Browser compatibility and reporting

Repeat the basic A↔B channel and DM audio checks on desktop Chrome, Firefox, and Safari where available, then on iOS Safari and Android Chrome. Check microphone permission prompts, incoming ringtone, answer/reject, mute, speaker output, leave/end, background/foreground behavior, and whether autoplay needs a user gesture. Record browser/OS, network type, candidate type, and pass/fail for each direction, but never record tokens or TURN passwords.

A UI status of **Connected** is not proof of audio. A successful two-way test requires both users to hear speech from the other. The current repository has no automated WebRTC voice-call Playwright spec; this procedure must be run with two actual authenticated sessions and audio devices before calling voice calling complete.

## Local testing notes

Two-account testing can run locally on `localhost` with separate browser profiles and two existing authenticated Supabase users who share the channel or DM. The local app must be running and microphone access granted. Without configured TURN, the test exercises STUN/direct connectivity only. To exercise TURN locally, set the server-only `NITRO_TURN_URLS` and `NITRO_TURN_SHARED_SECRET` for the Nitro dev process and restart that process; never put the shared secret in `VITE_*` or frontend code.

The Playwright project currently has a single-user sign-in fixture and no call-specific test data/setup. It does not automatically create two isolated authenticated sessions or prove two-way audio.

## Current behavior boundary

Channel calls retain the existing admin start/end behavior. DM calls use the same WebRTC component and private Realtime signaling with the existing `call_history` and `call_recipients` records; no second calling table is introduced. DM call launch, notification, recipient response, and scope authorization are implemented in code, but require the tests above before they can be considered verified.

The `/api/voice/turn` endpoint rate-limits authenticated users to ten credential requests per minute and issues one-hour, per-user coturn REST credentials only after confirming an ongoing call and authorized membership. Those temporary credentials necessarily reach the calling browser; the permanent shared secret stays server-only.

This is a test plan only. Do not report any scenario as passed until it has actually been performed.
