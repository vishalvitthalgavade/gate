function getTimerNotificationTag(ownerId) {
  return `gate-study-timer-${ownerId || "default"}`;
}

export function isMobileNotificationSupported() {
  if (typeof navigator === "undefined") return false;
  if (navigator.userAgentData?.mobile === true) return true;
  const ua = navigator.userAgent || "";
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua)) {
    return true;
  }
  // iPadOS Safari reports MacIntel with multi-touch points.
  if (navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua)) {
    return true;
  }
  return false;
}

const notificationVersions = new Map();
let lastDesktopState = null;

function nextNotificationVersion(tag) {
  const next = (notificationVersions.get(tag) || 0) + 1;
  notificationVersions.set(tag, next);
  return next;
}

export async function requestTimerNotificationPermission() {
  if (!isMobileNotificationSupported()) return false;
  if (typeof Notification === "undefined") return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission !== "default") return false;

  try {
    return (await Notification.requestPermission()) === "granted";
  } catch {
    return false;
  }
}

async function getServiceWorkerRegistration() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }

  try {
    // Wait briefly for an active service worker without hanging indefinitely in dev mode.
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing?.active) return existing;
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => window.setTimeout(() => resolve(null), 1200)),
    ]);
  } catch {
    return null;
  }
}

export async function showTimerNotification({
  title,
  body,
  state,
  ownerId,
  timestamp,
  canSave = false,
}) {
  if (!isMobileNotificationSupported()) {
    return;
  }

  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    return;
  }

  const registration = await getServiceWorkerRegistration();
  const tag = getTimerNotificationTag(ownerId);
  const version = nextNotificationVersion(tag);
  const actions = [
    state === "running"
      ? { action: "pause", title: "⏸ Pause" }
      : { action: "resume", title: "▶ Resume" },
    canSave
      ? { action: "save", title: "⏹ Save & Stop" }
      : { action: "reset", title: "↺ Reset" },
  ];

  const options = {
    body,
    tag,
    icon: "/gate-192.png",
    badge: "/gate-192.png",
    actions,
    renotify: false,
    requireInteraction: state === "running",
    silent: true,
    timestamp: Number(timestamp) || Date.now(),
    data: { url: "/timer", state, ownerId },
  };

  try {
    if (registration?.showNotification) {
      if (notificationVersions.get(tag) !== version) return;
      try {
        await registration.showNotification(title, options);
      } catch {
        const basicOptions = { ...options };
        delete basicOptions.actions;
        await registration.showNotification(title, basicOptions);
      }
      return;
    }

    // Without a service worker (e.g., dev mode), only notify on state changes
    // so desktop browsers don't flicker a new toast every few seconds.
    if (
      typeof window !== "undefined" &&
      !/iPhone|iPad|iPod/i.test(navigator.userAgent) &&
      lastDesktopState !== state
    ) {
      if (notificationVersions.get(tag) !== version) return;
      lastDesktopState = state;
      window.__gateTimerNotifications ||= {};
      const previous = window.__gateTimerNotifications[ownerId || "default"];
      previous?.close();
      const windowOptions = { ...options };
      delete windowOptions.actions;
      const notif = new Notification(title, windowOptions);
      notif.onclick = () => {
        window.focus();
      };
      window.__gateTimerNotifications[ownerId || "default"] = notif;
    }
  } catch {
    // Notification support varies by browser and installed-app mode.
  }
}

export async function closeTimerNotification(ownerId) {
  const tag = getTimerNotificationTag(ownerId);
  nextNotificationVersion(tag);
  lastDesktopState = null;
  const registration = await getServiceWorkerRegistration();
  try {
    const notifications = registration?.getNotifications
      ? await registration.getNotifications({ tag })
      : [];
    notifications?.forEach((notification) => notification.close());
    if (typeof window !== "undefined") {
      const key = ownerId || "default";
      window.__gateTimerNotifications?.[key]?.close();
      if (window.__gateTimerNotifications) {
        delete window.__gateTimerNotifications[key];
      }
    }
  } catch {
    // Closing a notification is best-effort on unsupported browsers.
  }
}
