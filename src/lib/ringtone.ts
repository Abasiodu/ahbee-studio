type RingtoneName = "classic" | "gentle" | "bright";

let context: AudioContext | null = null;
let activeNodes: OscillatorNode[] = [];
let loopTimer: number | undefined;
let playbackVersion = 0;

const patterns: Record<RingtoneName, { frequencies: number[]; duration: number; gap: number }> = {
  classic: { frequencies: [440, 480], duration: 0.42, gap: 0.18 },
  gentle: { frequencies: [392, 523], duration: 0.32, gap: 0.26 },
  bright: { frequencies: [659, 784], duration: 0.24, gap: 0.12 },
};

function getContext() {
  if (!context) context = new AudioContext();
  return context;
}

function playBurst(name: RingtoneName) {
  if (!context || context.state !== "running") return;
  const pattern = patterns[name] || patterns.classic;
  const start = context.currentTime + 0.03;
  pattern.frequencies.forEach((frequency, index) => {
    const oscillator = context!.createOscillator();
    const gain = context!.createGain();
    const at = start + index * (pattern.duration + pattern.gap);
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.12, at + 0.025);
    gain.gain.setValueAtTime(0.12, at + pattern.duration - 0.04);
    gain.gain.linearRampToValueAtTime(0, at + pattern.duration);
    oscillator.connect(gain).connect(context!.destination);
    oscillator.start(at);
    oscillator.stop(at + pattern.duration);
    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
      activeNodes = activeNodes.filter((node) => node !== oscillator);
    };
    activeNodes.push(oscillator);
  });
}

export async function unlockRingtoneAudio() {
  const audio = getContext();
  if (audio.state !== "running") await audio.resume();
}

export async function previewRingtone(name: string) {
  stopRingtone();
  const version = playbackVersion;
  await unlockRingtoneAudio();
  if (version === playbackVersion) playBurst(name as RingtoneName);
}

export async function startRingtone(name: string) {
  stopRingtone();
  const version = playbackVersion;
  try {
    await unlockRingtoneAudio();
    if (version !== playbackVersion) return false;
    playBurst(name as RingtoneName);
    loopTimer = window.setInterval(() => {
      if (version === playbackVersion) playBurst(name as RingtoneName);
    }, 2300);
    return true;
  } catch {
    return false;
  }
}

export function stopRingtone() {
  playbackVersion += 1;
  if (loopTimer !== undefined) window.clearInterval(loopTimer);
  loopTimer = undefined;
  activeNodes.forEach((node) => {
    try { node.stop(); } catch { /* already stopped */ }
  });
  activeNodes = [];
}
