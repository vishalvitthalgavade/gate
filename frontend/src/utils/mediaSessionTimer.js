import { isMobileNotificationSupported } from "./timerNotification";

/*
 * MediaSession integration for music-player-style lock screen & notification
 * shade controls (Play / Pause / Stop + live progress bar) on mobile devices.
 */

let silentAudio = null;
let silentAudioUrl = null;
let lastMetadataSignature = "";
let handlersBound = false;
let pendingPlayOnGesture = false;

function createSilentWavUrl() {
  if (silentAudioUrl) return silentAudioUrl;
  const sampleRate = 8000;
  const numSamples = sampleRate; // 1 second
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

function getSilentAudio() {
  if (typeof window === "undefined" || typeof Audio === "undefined") {
    return null;
  }

  if (!silentAudio) {
    silentAudio = new Audio(createSilentWavUrl());
    silentAudio.loop = true;
    silentAudio.volume = 0.01;
    silentAudio.preload = "auto";
    silentAudio.setAttribute("playsinline", "true");
  }

  return silentAudio;
}

function tryPlaySilentAudio() {
  const audio = getSilentAudio();
  if (!audio) return;

  if (!audio.paused) {
    pendingPlayOnGesture = false;
    return;
  }

  const playPromise = audio.play();
  if (playPromise && typeof playPromise.catch === "function") {
    playPromise
      .then(() => {
        pendingPlayOnGesture = false;
      })
      .catch(() => {
        // Browsers block audio.play() after a page reload until the user taps/clicks.
        pendingPlayOnGesture = true;
      });
  }
}

export function resumeMediaSessionOnGesture() {
  if (!pendingPlayOnGesture) return;
  tryPlaySilentAudio();
}

export function bindMediaSessionHandlers({ onPlay, onPause, onStop }) {
  if (!isMobileNotificationSupported()) {
    return;
  }
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
    return;
  }

  try {
    navigator.mediaSession.setActionHandler("play", onPlay || null);
    navigator.mediaSession.setActionHandler("pause", onPause || null);
    navigator.mediaSession.setActionHandler("stop", onStop || null);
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

  const audio = getSilentAudio();

  if (!active) {
    pendingPlayOnGesture = false;
    lastMetadataSignature = "";
    if (audio && !audio.paused) {
      audio.pause();
      try {
        audio.currentTime = 0;
      } catch {
        // Ignore seek failures.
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
    if (audio && !audio.paused) {
      audio.pause();
    }
  }

  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
    return;
  }

  try {
    navigator.mediaSession.playbackState = running ? "playing" : "paused";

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

    if (typeof navigator.mediaSession.setPositionState === "function") {
      const safeDuration = Math.max(1, Number(durationSeconds) || 3600);
      const safePosition = Math.min(safeDuration, Math.max(0, Number(positionSeconds) || 0));
      navigator.mediaSession.setPositionState({
        duration: safeDuration,
        playbackRate: running ? 1 : 0,
        position: safePosition,
      });
    }
  } catch {
    // Some browsers reject setPositionState or metadata updates transiently.
  }
}
