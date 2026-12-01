import { isMobileNotificationSupported } from "./timerNotification";

/*
 * MediaSession integration for a zero-delay, live music-player-style
 * notification & lock-screen control bar on mobile devices.
 */

let silentAudio = null;
let silentAudioUrl = null;
let lastMetadataSignature = "";
let lastPlaybackState = "none";
let lastPositionSync = null;
let handlersBound = false;
let pendingPlayOnGesture = false;
let activeAudioListenersBound = false;

const SILENT_AUDIO_SECONDS = 600; // 10 minutes at 8kHz mono (~4.8 MB) prevents 1s loop resets

function createSilentWavUrl() {
  if (silentAudioUrl) return silentAudioUrl;
  const sampleRate = 8000;
  const numSamples = sampleRate * SILENT_AUDIO_SECONDS;
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // Byte rate
  view.setUint16(32, 1, true); // Block align
  view.setUint16(34, 8, true); // Bits per sample
  writeStr(36, "data");
  view.setUint32(40, numSamples, true);

  // 8-bit unsigned PCM silence is 128 (0x80)
  const samples = new Uint8Array(buffer, 44);
  samples.fill(128);

  const blob = new Blob([buffer], { type: "audio/wav" });
  silentAudioUrl = URL.createObjectURL(blob);
  return silentAudioUrl;
}

function applyLatestPositionState() {
  if (
    !lastPositionSync ||
    typeof navigator === "undefined" ||
    !("mediaSession" in navigator) ||
    typeof navigator.mediaSession.setPositionState !== "function"
  ) {
    return;
  }

  const { duration, playbackRate, position, syncedAt } = lastPositionSync;
  const elapsedSinceSync =
    playbackRate > 0 ? Math.max(0, (Date.now() - syncedAt) / 1000) : 0;
  const livePosition = Math.min(duration, Math.max(0, position + elapsedSinceSync));

  try {
    navigator.mediaSession.setPositionState({
      duration,
      playbackRate,
      position: livePosition,
    });
  } catch {
    // Ignore transient MediaSession state errors.
  }
}

function getSilentAudio() {
  if (!isMobileNotificationSupported()) {
    return null;
  }
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    return null;
  }

  const wavUrl = createSilentWavUrl();

  if (!silentAudio) {
    silentAudio = new Audio(wavUrl);
    silentAudio.loop = true;
    silentAudio.volume = 0.01;
    silentAudio.preload = "auto";
    silentAudio.setAttribute("playsinline", "true");
  } else if (!silentAudio.getAttribute("src")) {
    silentAudio.src = wavUrl;
  }

  if (!activeAudioListenersBound) {
    activeAudioListenersBound = true;
    const resync = () => {
      // Re-apply custom positionState whenever the underlying <audio> starts
      // playing or loops so the OS music bar never snaps back to 0:00.
      if (lastPlaybackState !== "none") {
        window.setTimeout(applyLatestPositionState, 50);
      }
    };
    silentAudio.addEventListener("playing", resync);
    silentAudio.addEventListener("seeked", resync);
  }

  return silentAudio;
}

function tryPlaySilentAudio() {
  const audio = getSilentAudio();
  if (!audio) return false;

  if (!audio.paused) {
    pendingPlayOnGesture = false;
    return true;
  }

  try {
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === "function") {
      playPromise
        .then(() => {
          pendingPlayOnGesture = false;
          applyLatestPositionState();
        })
        .catch(() => {
          pendingPlayOnGesture = true;
        });
    }
    return true;
  } catch {
    pendingPlayOnGesture = true;
    return false;
  }
}

export function isMediaSessionActiveAndPlaying() {
  return Boolean(
    isMobileNotificationSupported() &&
      typeof navigator !== "undefined" &&
      "mediaSession" in navigator &&
      silentAudio &&
      !silentAudio.paused
  );
}

/*
 * Call synchronously inside Start/Resume click handlers before any async work
 * so mobile browsers keep the user-gesture activation token for audio.play().
 */
export function primeMediaSessionForGesture() {
  if (!isMobileNotificationSupported()) return;
  tryPlaySilentAudio();
}

export function resumeMediaSessionOnGesture() {
  if (!pendingPlayOnGesture || !isMobileNotificationSupported()) return;
  tryPlaySilentAudio();
}

export function bindMediaSessionHandlers({ onPlay, onPause }) {
  if (!isMobileNotificationSupported()) {
    return;
  }
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
    return;
  }

  try {
    navigator.mediaSession.setActionHandler("play", onPlay || null);
    navigator.mediaSession.setActionHandler("pause", onPause || null);
    // Keep stop bound to pause so lock-screen controls never accidentally discard unsaved time.
    navigator.mediaSession.setActionHandler("stop", onPause || null);
    handlersBound = true;
  } catch {
    // Ignore unsupported action handlers.
  }
}

export function clearMediaSessionHandlers() {
  if (!handlersBound || typeof navigator === "undefined" || !("mediaSession" in navigator)) {
    return;
  }

  try {
    navigator.mediaSession.setActionHandler("play", null);
    navigator.mediaSession.setActionHandler("pause", null);
    navigator.mediaSession.setActionHandler("stop", null);
  } catch {
    // Ignore cleanup failures.
  }
  handlersBound = false;
}

export function updateMediaSessionState({
  active,
  running,
  title,
  artist,
  album = "GATE CSE Study Tracker",
  durationSeconds = 0,
  positionSeconds = 0,
}) {
  if (!isMobileNotificationSupported()) {
    return;
  }

  if (!active) {
    pendingPlayOnGesture = false;
    lastMetadataSignature = "";
    lastPlaybackState = "none";
    lastPositionSync = null;
    if (silentAudio) {
      silentAudio.pause();
      silentAudio.removeAttribute("src");
      try {
        silentAudio.load();
      } catch {
        // Ignore teardown failures.
      }
    }
    if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
      try {
        navigator.mediaSession.playbackState = "none";
        navigator.mediaSession.metadata = null;
      } catch {
        // Ignore unsupported browsers.
      }
    }
    return;
  }

  if (running) {
    tryPlaySilentAudio();
  } else {
    pendingPlayOnGesture = false;
    if (silentAudio && !silentAudio.paused) {
      silentAudio.pause();
    }
  }

  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
    return;
  }

  try {
    const nextPlaybackState = running ? "playing" : "paused";
    const playbackChanged = nextPlaybackState !== lastPlaybackState;
    lastPlaybackState = nextPlaybackState;
    navigator.mediaSession.playbackState = nextPlaybackState;

    const signature = `${title}|||${artist}|||${album}`;
    if (signature !== lastMetadataSignature && typeof MediaMetadata !== "undefined") {
      lastMetadataSignature = signature;
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist,
        album,
        artwork: [
          { src: `${origin}/gate-192.png`, sizes: "192x192", type: "image/png" },
          { src: `${origin}/gate-512.png`, sizes: "512x512", type: "image/png" },
        ],
      });
    }

    const safeDuration = Math.max(1, Number(durationSeconds) || 3600);
    const safePosition = Math.min(safeDuration, Math.max(0, Number(positionSeconds) || 0));
    const nextRate = running ? 1 : 0;

    // Only push setPositionState on state/duration changes or when drift exceeds 2s,
    // so the OS music bar ticks smoothly at 60fps without 1s seekbar jitter.
    const expectedCurrent = lastPositionSync
      ? lastPositionSync.position +
        (lastPositionSync.playbackRate > 0
          ? (Date.now() - lastPositionSync.syncedAt) / 1000
          : 0)
      : -1;
    const drifted = Math.abs(expectedCurrent - safePosition) > 2;

    if (
      !lastPositionSync ||
      playbackChanged ||
      lastPositionSync.duration !== safeDuration ||
      drifted
    ) {
      lastPositionSync = {
        duration: safeDuration,
        playbackRate: nextRate,
        position: safePosition,
        syncedAt: Date.now(),
      };
      applyLatestPositionState();
    }
  } catch {
    // Some browsers reject setPositionState or metadata updates transiently.
  }
}
