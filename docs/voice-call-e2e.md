# Ahbee AI voice-call verification

This document is a verification plan, not a claim that the listed scenarios have passed. Real two-way audio and authorization still need to be confirmed with separate authenticated users and real devices/networks. For TURN provisioning and Vercel setup, see [Set up TURN for Ahbee AI voice calls](./voice-turn-setup.md).

## Automated browser smoke test

`e2e-tests/voice-call.spec.ts` is an opt-in Playwright test. It signs in two separate accounts, starts a DM call, answers it, checks that both peers send and receive audio RTP packets, toggles mute/unmute, and ends the call. The Playwright browser uses a synthetic microphone; packet exchange verifies the WebRTC media path, not that a person can hear intelligible sound.

Provide these test-only variables to enable it:

- `DYAD_VOICE_CALLER_EMAIL`
- `DYAD_VOICE_CALLER_PASSWORD`
- `DYAD_VOICE_CALLEE_EMAIL`
- `DYAD_VOICE_CALLEE_PASSWORD`
- `DYAD_VOICE_CALLEE_USERNAME`

The accounts must be confirmed, separate users with an existing two-person DM conversation. Use dedicated test accounts and an isolated test conversation; a call created by this test is ended when the test succeeds.

## Required manual setup

- A confirmed admin account whose email passes `is_chat_admin_verified()` (`info@ahbeeagency.com`), two separate confirmed member accounts A and B, and a third confirmed account C for unauthorized-access checks.
- A private test channel with A and B as members. Use a DM conversation containing exactly A and B for DM tests.
- HTTPS app origin, microphone permissions, and two real audio endpoints. Use headphones to avoid feedback. Two browser contexts on one computer verify signaling, but independent devices and networks are needed for meaningful NAT/firewall coverage.
- A coturn-compatible TURN service using REST authentication. Configure server-only deployment variables:
  - `NITRO_TURN_URLS=turn:<host>:3478?transport=udp,turns:<host>:5349?transport=tcp` (replace with the provider's actual endpoints)
  - `NITRO_TURN_SHARED_SECRET=<coturn static-auth-secret>`

Never use a `VITE_` prefix for the shared secret. Coturn must enable `use-auth-secret` and use the same `static-auth-secret`; configure its realm, TLS certificate for `turns:`, external IP, relay port range, and firewall. The permanent secret stays on the server. Temporary per-user credentials are intentionally returned to the authorized browser because direct browser-to-TURN WebRTC authentication requires them there; they expire one hour after issuance and are not suitable for long-term storage.

Without those server variables, clients use the configured STUN server only. Direct connections can work, but restrictive NAT/firewall networks may fail; STUN-only results are not production-grade connectivity.

## Channel-call checks

1. Sign in as admin A and member B. Start a call in the private channel from A; verify B receives an incoming notification and the saved Classic, Gentle, or Bright ringtone.
2. Answer in B. Speak in both directions, verifying that B hears A and A hears B. Confirm both clients show the channel, active connection status, participants, and elapsed duration.
3. Mute B, speak from B, and verify A no longer hears B. Unmute and verify audio resumes. Toggle speaker output where supported.
4. While A and B remain connected, have a third authorized channel member join several minutes later from the channel call banner or Calls history. Verify all participants receive audio and counts/names update.
5. Have B leave and rejoin. Verify the call remains active and negotiation recovers.
6. As admin A, end the call for everyone. Verify audio and microphone capture stop for B and the call is no longer ongoing.

## DM-call checks

1. Sign in as A and B in separate browser sessions and open their existing two-person DM. Start a voice call from A; B must receive the incoming-call overlay and configured ringtone without navigating to the conversation first.
2. Answer in B. Verify two-way speech on real devices, then mute/unmute each direction and check connection status. Verify the DM call does not appear as a channel call.
3. Reject an incoming DM call and verify the caller sees it end and call history records rejection. Repeat and dismiss as missed; also leave a call unanswered for 45 seconds while the caller remains connected to the app and verify it becomes `no_answer`/missed.
4. End an active call from either authorized DM participant. Verify the other peer sees the call end and both stop microphone capture.
5. Attempt to start a call after either user blocks the other; the database must reject it. Verify only the two current DM participants can answer, join, exchange signaling, and request TURN credentials.

## Server-side missed-call expiration

The database runs `public.expire_pending_dm_voice_calls()` from the `pg_cron` job named `expire-pending-dm-voice-calls`, scheduled once per minute. The function only selects unanswered, ongoing DM calls whose start time is at least 45 seconds old. It locks candidate call rows with `SKIP LOCKED`, marks the pending recipient `missed`, and changes the call to `no_answer`. Answered, rejected, ended, and already completed calls are excluded. The function is not executable by `anon`, `authenticated`, or `service_role`; the job is owned by the database `postgres` role. It uses the existing call tables and is safe to run repeatedly.

The minute schedule means the 45-second threshold is the earliest eligible time; the database sweep runs on the first cron tick at or after that threshold (normally within one additional minute). The caller's existing browser timer may still update the UI sooner, but the database job does not depend on either browser remaining open. Channel calls are intentionally not expired by this DM-only job. Direct DM recipient and call-history updates are restricted to the participant-checking RPCs; existing channel recipient updates remain available.

Verify the schedule and recent executions in the Supabase SQL Editor:

```sql
SELECT jobid, jobname, schedule, active, username, command
FROM cron.job
WHERE jobname = 'expire-pending-dm-voice-calls';

SELECT status, start_time, end_time, return_message
FROM cron.job_run_details
WHERE jobid = (
  SELECT jobid FROM cron.job
  WHERE jobname = 'expire-pending-dm-voice-calls'
)
ORDER BY start_time DESC
LIMIT 10;
```

For an end-to-end check, use a dedicated two-account test DM: start a call, leave it unanswered, close both sessions, then wait until after 45 seconds and the next cron tick. Query that call's `call_history` row and `call_recipients` row; expect `no_answer` and `missed`, respectively. Repeat in separate test calls where the recipient answers, rejects, or a participant ends the call before the threshold; those calls must keep their completed outcome after later cron runs. On a dedicated stale test call, invoking the protected function once as the database owner should expire it; a second invocation should return zero and make no further changes. Do not invoke the sweep against production data solely for testing.

## TURN and authorization checks

1. With an ongoing private channel call, request `/api/voice/turn?callId=<active-call-id>` as A/B. Verify the response contains temporary credentials for the signed-in user only. Repeat during an ongoing DM call for both DM participants.
2. Sign in as nonmember C and request credentials for the private channel call and the DM call. Both must return HTTP 403. Also try after the call ends; requests must be denied.
3. Inspect only in a controlled test session: each temporary TURN username has an expiry no more than one hour ahead and includes that session's user ID. Verify two authorized users receive different usernames. Never copy credentials into tickets, screenshots, logs, or shared traces.
4. Verify a new allocation using an expired temporary credential is rejected by coturn. While the call remains active, a new authorized request may issue a fresh short-lived credential. The endpoint is rate limited to 10 requests per user per 60 seconds; the 11th authorized request in a window should return HTTP 429. Use a dedicated test account for this check.
5. Confirm server and browser logs contain neither `NITRO_TURN_SHARED_SECRET` nor temporary credential values.

## Desktop and mobile browser matrix

Repeat the answer, two-way audio, mute/unmute, and end checks on desktop Chromium, Firefox, and Safari, plus Android Chrome and iOS Safari. On mobile, check permission prompts, screen lock/background behavior, speaker routing, safe-area layout, and that dismissing or ending the call stops vibration and ringtone. A browser UI status alone does not prove audio; confirm real speech is heard in both directions on independent devices.

Record browser/version, device/network, TURN-vs-STUN path, the observed result for each step, and any console/network errors. Do not mark voice calling complete until real two-way audio and participant authorization have both been verified.
