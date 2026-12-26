/** Helpers shared by the voice component and the isolated regression tests. */
export function isTurnUrl(value: unknown): value is string {
  if (typeof value !== "string" || !/^turns?:/i.test(value)) return false;
  try {
    const url = new URL(`https://${value.replace(/^turns?:/i, "")}`);
    return Boolean(url.hostname) && !url.username && !url.password
      && url.pathname === "/" && !url.hash && !/\s/.test(value)
      && (!url.search || /^\?transport=(udp|tcp)$/i.test(url.search));
  } catch {
    return false;
  }
}

export function readTurnServers(response: unknown): RTCIceServer[] {
  if (!response || typeof response !== "object") return [];
  const { iceServers, turnConfigured } = response as { iceServers?: unknown; turnConfigured?: unknown };
  if (turnConfigured !== true || !Array.isArray(iceServers)) return [];
  const servers: RTCIceServer[] = [];
  for (const entry of iceServers) {
    if (!entry || typeof entry !== "object") continue;
    const { urls, username, credential } = entry as RTCIceServer;
    const entries = Array.isArray(urls) ? urls : [urls];
    if (entries.length && entries.every(isTurnUrl)
      && typeof username === "string" && username.trim()
      && typeof credential === "string" && credential.trim()) {
      servers.push({ urls: entries, username, credential });
    }
  }
  return servers;
}

/** Apply an early trickle-ICE queue only after setting the remote description. */
export async function flushRemoteCandidates(
  peer: Pick<RTCPeerConnection, "remoteDescription" | "addIceCandidate">,
  pending: Map<string, RTCIceCandidateInit[]>,
  peerId: string,
): Promise<{ applied: number; failed: number }> {
  if (!peer.remoteDescription) return { applied: 0, failed: 0 };
  let applied = 0;
  let failed = 0;
  // Remove each batch before awaiting so new arrivals cannot be discarded.
  while (pending.get(peerId)?.length) {
    const queued = pending.get(peerId)!;
    pending.delete(peerId);
    for (const candidate of queued) {
      try {
        await peer.addIceCandidate(candidate);
        applied++;
      } catch {
        // A duplicate/stale candidate must not prevent subsequent valid ones.
        failed++;
      }
    }
  }
  return { applied, failed };
}
