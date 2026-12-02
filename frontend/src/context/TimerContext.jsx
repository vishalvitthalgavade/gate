import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useAuth } from "./AuthContext";
import { useStudy } from "./useStudy";
import {
  closeTimerNotification,
  isMobileNotificationSupported,
  requestTimerNotificationPermission,
  showTimerNotification,
} from "../utils/timerNotification";
import {
  bindMediaSessionHandlers,
  clearMediaSessionHandlers,
  isMediaSessionActiveAndPlaying,
  primeMediaSessionForGesture,
  resumeMediaSessionOnGesture,
  updateMediaSessionState,
} from "../utils/mediaSessionTimer";

const TimerContext = createContext(null);
const TimerControlContext = createContext(null);
const TimerTickContext = createContext(null);

const TIMER_STORAGE_KEY = "gate-timer-state";
const TIMER_OWNER_KEY = "gate-timer-owner-id";
const TIMER_PENDING_STOP_KEY = "gate-timer-pending-stop";
export const MAX_SESSION_SECONDS = 10 * 60 * 60;

function getTimerOwnerId() {
  try {
    const existing = sessionStorage.getItem(TIMER_OWNER_KEY);
    if (existing) return existing;
    const params = new URLSearchParams(window.location.search);
    const notificationOwner = params.get("timerOwner");
    const timerAction = params.get("timerAction");
    if (
      ["pause", "resume", "save", "reset"].includes(timerAction) &&
      notificationOwner
    ) {
      sessionStorage.setItem(TIMER_OWNER_KEY, notificationOwner);
      return notificationOwner;
    }
    const id = crypto?.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    sessionStorage.setItem(TIMER_OWNER_KEY, id);
    return id;
  } catch {
    return `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

function getTimerOwnerLabel() {
  try {
    const ua = navigator.userAgent || "";
    const uaData = navigator.userAgentData;
    const isMobile =
      typeof uaData?.mobile === "boolean"
        ? uaData.mobile
        : /Android|iPhone|iPad|iPod|Mobile/i.test(ua);

    let os = "Device";
    if (/Android/i.test(ua) || uaData?.platform === "Android") os = "Android";
    else if (/iPhone|iPad|iPod/i.test(ua)) os = /iPad/i.test(ua) ? "iPad" : "iPhone";
    else if (/Windows/i.test(ua) || uaData?.platform === "Windows") os = "Windows";
    else if (/Mac/i.test(ua) || uaData?.platform === "macOS") os = "Mac";
    else if (/Linux/i.test(ua) || uaData?.platform === "Linux") os = "Linux";

    let browser = "Browser";
    if (/Edg\//i.test(ua)) browser = "Edge";
    else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = "Opera";
    else if (/Chrome\//i.test(ua) || /CriOS\//i.test(ua)) browser = "Chrome";
    else if (/Firefox\//i.test(ua) || /FxiOS\//i.test(ua)) browser = "Firefox";
    else if (/Safari/i.test(ua)) browser = "Safari";

    return `${isMobile ? "📱" : "💻"} ${os} ${isMobile ? "Mobile" : "PC"} (${browser})`;
  } catch {
    return "💻 Browser tab";
  }
}

function withSyncTimestamp(study) {
  if (!study) return null;
  const elapsedSeconds = Math.min(
    MAX_SESSION_SECONDS,
    Math.max(0, Number(study.elapsedSeconds ?? study.accumulatedSeconds ?? 0) || 0)
  );
  return {
    ...study,
    elapsedSeconds,
    syncedAtMs: Date.now(),
  };
}

export function getRemoteElapsedSeconds(study, nowMs = Date.now()) {
  if (!study) return 0;
  const base = Number(study.elapsedSeconds ?? study.accumulatedSeconds ?? 0) || 0;
  if (!study.isRunning || !study.syncedAtMs) {
    return Math.min(MAX_SESSION_SECONDS, Math.max(0, base));
  }
  const delta = Math.max(0, Math.floor((nowMs - study.syncedAtMs) / 1000));
  return Math.min(MAX_SESSION_SECONDS, base + delta);
}

function loadSavedTimer(userId, ownerId) {
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);

    if (!raw) {
      return null;
    }

    const saved = JSON.parse(raw);

    if (saved?.userId && saved.userId !== userId) {
      return null;
    }

    if (saved?.ownerId && saved.ownerId !== ownerId) {
      return null;
    }

    return saved;
  } catch {
    return null;
  }
}

function persistTimer(state) {
  try {
    localStorage.setItem(
      TIMER_STORAGE_KEY,
      JSON.stringify(state)
    );
  } catch {
    // Ignore storage failures.
  }
}

function setPendingServerStop(userId, ownerId) {
  try {
    localStorage.setItem(
      TIMER_PENDING_STOP_KEY,
      JSON.stringify({ userId, ownerId, at: Date.now() })
    );
  } catch {
    // Ignore storage failures.
  }
}

function getPendingServerStop(userId, ownerId) {
  try {
    const raw = localStorage.getItem(TIMER_PENDING_STOP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.userId && parsed.userId !== userId) return null;
    if (parsed?.ownerId && parsed.ownerId !== ownerId) return null;
    return parsed;
  } catch {
    return null;
  }
}

function clearPendingServerStop() {
  try {
    localStorage.removeItem(TIMER_PENDING_STOP_KEY);
  } catch {
    // Ignore storage failures.
  }
}

function formatNotificationTime(totalSeconds) {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

function getNotificationLabel(value) {
  if (typeof value !== "string") return "";
  const label = value.trim();
  if (!label || /^(undefined|null|no subject|no topic)$/i.test(label)) return "";
  return label;
}

function truncateNotificationLabel(value, maxLength = 42) {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1).trimEnd()}…`;
}

function playBrowserBeep() {
  try {
    const AudioContext =
      window.AudioContext || window.webkitAudioContext;

    if (!AudioContext) {
      return;
    }

    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.frequency.value = 800;
    oscillator.type = "sine";
    gain.gain.value = 0.15;

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();

    window.setTimeout(() => {
      oscillator.stop();
      context.close();
    }, 500);
  } catch {
    console.log("Sound unavailable");
  }
}

function playNotificationSound() {
  try {
    const audio = new Audio("/notification.mp3");
    audio.volume = 0.8;
    audio.play().catch(playBrowserBeep);
  } catch {
    playBrowserBeep();
  }
}

/*
====================================================
SYNCHRONOUS LOCAL HYDRATION
====================================================

These run at mount time (no network round-trip)
so the timer keeps counting seamlessly across a
page refresh instead of freezing at 0/paused while
we wait on the server. The server is reconciled
with in the background afterwards.
====================================================
*/

function computeSimpleHydration(saved) {
  const savedSeconds = Number(saved?.simpleSeconds || 0);

  if (saved?.simpleRunning && saved?.simpleStartedAt) {
    /*
     * `simpleSeconds` is the live display value that was last persisted.
     * It is NOT the base value for the current running segment. Adding the
     * full time since `simpleStartedAt` to it after a refresh double-counts
     * time that has already been included in `simpleSeconds`.
     *
     * Persist the actual segment base when available. For older saved state,
     * infer it safely: an active timer that has never been paused has the
     * same session and segment start; a resumed timer has different values.
     */
    const inferredBase =
      saved?.simpleBase != null
        ? Number(saved.simpleBase)
        : saved?.simpleSessionStartedAt &&
            saved?.simpleStartedAt &&
            Number(saved.simpleSessionStartedAt) !== Number(saved.simpleStartedAt)
          ? savedSeconds
          : 0;

    const extra = Math.max(
      0,
      Math.floor((Date.now() - Number(saved.simpleStartedAt)) / 1000)
    );

    const seconds = inferredBase + extra;

    if (seconds > MAX_SESSION_SECONDS) {
      return {
        seconds: 0,
        running: false,
        base: 0,
        startedAt: null,
        autoResetExceeded: true,
      };
    }

    return {
      seconds,
      running: true,
      base: inferredBase,
      startedAt: Number(saved.simpleStartedAt),
      autoResetExceeded: false,
    };
  }

  if (savedSeconds > MAX_SESSION_SECONDS) {
    return {
      seconds: 0,
      running: false,
      base: 0,
      startedAt: null,
      autoResetExceeded: true,
    };
  }

  return {
    seconds: savedSeconds,
    running: false,
    base: savedSeconds,
    startedAt: null,
    autoResetExceeded: false,
  };
}

function computePomodoroHydration(saved, defaultStudySeconds) {
  const mode = saved?.pomodoroMode || "study";

  if (saved?.pomodoroRunning && saved?.pomodoroEndAt) {
    const remaining = Math.max(
      0,
      Math.ceil((saved.pomodoroEndAt - Date.now()) / 1000)
    );

    if (remaining > 0) {
      return {
        mode,
        seconds: remaining,
        running: true,
        endAt: Date.now() + remaining * 1000,
        completedImmediately: false,
      };
    }

    // The countdown fully elapsed while the tab was
    // closed/refreshed. Let the caller run completion
    // logic once, after mount.
    return {
      mode,
      seconds: 0,
      running: false,
      endAt: null,
      completedImmediately: true,
    };
  }

  const seconds =
    saved?.pomodoroSeconds != null
      ? Number(saved.pomodoroSeconds)
      : defaultStudySeconds;

  return {
    mode,
    seconds,
    running: false,
    endAt: null,
    completedImmediately: false,
  };
}

export function TimerProvider({ children }) {
  const { authFetch, isAuthenticated, user } = useAuth();
  const { addSession, pomodoroSettings, refreshFromServer } = useStudy();

  const userId = user?.id || null;
  const timerOwnerIdRef = useRef(getTimerOwnerId());
  const timerOwnerLabelRef = useRef(getTimerOwnerLabel());
  const notificationLaunchActionRef = useRef(null);
  if (!notificationLaunchActionRef.current) {
    const params = new URLSearchParams(window.location.search);
    const action = params.get("timerAction");
    if (["pause", "resume", "save", "reset"].includes(action)) {
      notificationLaunchActionRef.current = {
        action,
        ownerId: params.get("timerOwner"),
      };
    }
  }

  /*
   * Computed exactly once, on the first render, from
   * whatever is already in localStorage. Using a ref
   * (instead of re-deriving on every render) means a
   * later change to `userId` or `pomodoroSettings`
   * can't accidentally re-run this initial hydration.
   */
  const initRef = useRef(null);

  if (initRef.current === null) {
    const hasPendingStop = userId
      ? Boolean(getPendingServerStop(userId, timerOwnerIdRef.current))
      : false;
    const savedState =
      userId && !hasPendingStop
        ? loadSavedTimer(userId, timerOwnerIdRef.current)
        : null;

    initRef.current = {
      saved: savedState,
      simple: computeSimpleHydration(savedState),
      pomodoro: computePomodoroHydration(
        savedState,
        pomodoroSettings.study * 60
      ),
    };
  }

  const init = initRef.current;

  const [timerMode, setTimerMode] = useState(
    init.saved?.timerMode || "simple"
  );
  const [selectedSubject, setSelectedSubject] = useState(
    init.saved?.selectedSubject || ""
  );
  const [selectedTopic, setSelectedTopic] = useState(
    init.saved?.selectedTopic || ""
  );

  const [simpleSeconds, setSimpleSeconds] = useState(
    init.simple.seconds
  );
  const [simpleRunning, setSimpleRunning] = useState(
    init.simple.running
  );
  const [simplePausedAt, setSimplePausedAt] = useState(() => {
    if (init.simple.running || !init.saved?.simpleSessionStartedAt) return null;
    return Number(init.saved.simplePausedAt) || Date.now();
  });

  const [pomodoroMode, setPomodoroMode] = useState(
    init.pomodoro.mode
  );
  const [pomodoroSeconds, setPomodoroSeconds] = useState(
    init.pomodoro.seconds
  );
  const [pomodoroRunning, setPomodoroRunning] = useState(
    init.pomodoro.running
  );
  const [pomodoroPausedAt, setPomodoroPausedAt] = useState(() => {
    if (init.pomodoro.running || !init.saved?.pomodoroSessionStartedAt) return null;
    return Number(init.saved.pomodoroPausedAt) || Date.now();
  });
  const [timerNotificationActive, setTimerNotificationActive] = useState(
    Boolean(
      init.simple.running || init.pomodoro.running ||
      init.saved?.simpleSessionStartedAt ||
      init.saved?.pomodoroSessionStartedAt ||
      init.saved?.simplePausedAt ||
      init.saved?.pomodoroPausedAt
    )
  );
  const [timerNotificationsAllowed, setTimerNotificationsAllowed] = useState(
    () =>
      isMobileNotificationSupported() &&
      typeof Notification !== "undefined" &&
      Notification.permission === "granted"
  );
  const [notificationActionSequence, setNotificationActionSequence] = useState(0);
  const timerNotificationActiveRef = useRef(timerNotificationActive);
  const [completedPomodoros, setCompletedPomodoros] = useState(
    init.saved?.completedPomodoros || 0
  );

  /*
   * `restoring` is now purely informational (a small
   * "syncing" note) - it never blocks the Start/Pause
   * buttons, since the state above is already correct
   * the moment the app mounts.
   */
  const [restoring, setRestoring] = useState(
    Boolean(userId && !init.saved && (typeof navigator === "undefined" || navigator.onLine))
  );
  const [timerConflict, setTimerConflict] = useState(null);
  const [remoteActiveStudy, setRemoteActiveStudy] = useState(null);
  const [ownershipLostNotice, setOwnershipLostNotice] = useState(null);
  const [autoResetNotice, setAutoResetNotice] = useState(
    Boolean(init.simple.autoResetExceeded)
  );

  const simpleBaseRef = useRef(init.simple.base);
  const simpleStartedAtRef = useRef(init.simple.startedAt);
  const simpleSessionStartedAtRef = useRef(
    init.saved?.simpleSessionStartedAt || init.simple.startedAt
  );

  const pomodoroEndAtRef = useRef(init.pomodoro.endAt);
  const pomodoroSessionStartedAtRef = useRef(
    init.saved?.pomodoroSessionStartedAt || null
  );
  const pomodoroModeRef = useRef(pomodoroMode);
  const pomodoroRunningRef = useRef(pomodoroRunning);
  const simpleRunningRef = useRef(simpleRunning);
  const simplePausedAtRef = useRef(simplePausedAt);
  const pomodoroPausedAtRef = useRef(pomodoroPausedAt);
  const completedPomodorosRef = useRef(completedPomodoros);
  const selectedSubjectRef = useRef(selectedSubject);
  const selectedTopicRef = useRef(selectedTopic);
  const timerModeRef = useRef(timerMode);
  const simpleSecondsRef = useRef(simpleSeconds);
  const pomodoroSecondsRef = useRef(pomodoroSeconds);
  const restoredRef = useRef(false);
  const simpleStartInFlightRef = useRef(false);
  const timerEpochRef = useRef(0);
  const autoSaveInFlightRef = useRef(null);
  const timerChannelRef = useRef(null);
  const remoteActiveStudyRef = useRef(null);
  const timerConflictRef = useRef(null);
  const remoteSyncInFlightRef = useRef(false);
  const lastRemoteSyncAtRef = useRef(0);
  const handleOwnershipLostRef = useRef(null);

  pomodoroModeRef.current = pomodoroMode;
  pomodoroRunningRef.current = pomodoroRunning;
  simpleRunningRef.current = simpleRunning;
  simplePausedAtRef.current = simplePausedAt;
  pomodoroPausedAtRef.current = pomodoroPausedAt;
  completedPomodorosRef.current = completedPomodoros;
  selectedSubjectRef.current = selectedSubject;
  selectedTopicRef.current = selectedTopic;
  timerModeRef.current = timerMode;
  timerNotificationActiveRef.current = timerNotificationActive;
  simpleSecondsRef.current = simpleSeconds;
  pomodoroSecondsRef.current = pomodoroSeconds;
  remoteActiveStudyRef.current = remoteActiveStudy;
  timerConflictRef.current = timerConflict;

  const activeStudyRequest = useCallback(
    async (endpoint, body = {}, method = "POST", extraOptions = {}) => {
      try {
        const requestOptions = {
          method,
          ...extraOptions,
        };

        if (method !== "GET") {
          requestOptions.body = JSON.stringify(body);
        }

        const response = await authFetch(
          endpoint,
          requestOptions
        );

        let data = null;

        try {
          data = await response.json();
        } catch {
          data = null;
        }

        return {
          ok: response.ok,
          status: response.status,
          response,
          data,
        };
      } catch (error) {
        console.warn(
          `Active study request error: ${endpoint}`,
          error
        );

        return {
          ok: false,
          status: null,
          response: null,
          data: null,
          error,
        };
      }
    },
    [authFetch]
  );

  const getSimpleElapsedSeconds = useCallback(() => {
    if (!simpleRunningRef.current || !simpleStartedAtRef.current) {
      return simpleBaseRef.current;
    }

    const elapsed = Math.floor(
      (Date.now() - simpleStartedAtRef.current) / 1000
    );

    return simpleBaseRef.current + Math.max(0, elapsed);
  }, []);

  const getPomodoroElapsedSeconds = useCallback(() => {
    if (pomodoroModeRef.current !== "study") {
      return 0;
    }

    const totalStudySeconds = pomodoroSettings.study * 60;
    const remaining =
      pomodoroRunningRef.current && pomodoroEndAtRef.current
        ? Math.max(
            0,
            Math.ceil(
              (pomodoroEndAtRef.current - Date.now()) / 1000
            )
          )
        : pomodoroSecondsRef.current;

    return Math.max(0, totalStudySeconds - remaining);
  }, [pomodoroSettings.study]);

  const broadcastTimerSync = useCallback((payload) => {
    try {
      timerChannelRef.current?.postMessage({
        type: "TIMER_OWNERSHIP_SYNC",
        senderOwnerId: timerOwnerIdRef.current,
        senderOwnerLabel: timerOwnerLabelRef.current,
        ...payload,
      });
    } catch {
      // Ignore BroadcastChannel failures.
    }
  }, []);

  const startActiveSimpleStudy = useCallback(async () => {
    const result = await activeStudyRequest(
      "/sessions/active/start",
      {
        subject: selectedSubjectRef.current || "No subject",
        topic: selectedTopicRef.current || "No topic",
        type: "Regular Timer",
        accumulatedSeconds: simpleBaseRef.current,
        startedAt: simpleSessionStartedAtRef.current
          ? new Date(simpleSessionStartedAtRef.current).toISOString()
          : null,
        ownerId: timerOwnerIdRef.current,
        ownerLabel: timerOwnerLabelRef.current,
      }
    );

    if (!result.ok && result.status === 409 && result.data?.code === "TIMER_ALREADY_RUNNING") {
      const syncedRemote = withSyncTimestamp(result.data.activeStudy);
      setRemoteActiveStudy(syncedRemote);
      setTimerConflict({ mode: "simple", activeStudy: syncedRemote });
    } else if (!result.ok && result.status === 409 && result.data?.code === "MAX_SESSION_DURATION_EXCEEDED") {
      autoResetExceededTimerRef.current?.(false);
    }

    return result;
  }, [activeStudyRequest]);

  const startActivePomodoroStudy = useCallback(async () => {
    const result = await activeStudyRequest(
      "/sessions/active/start",
      {
        subject: selectedSubjectRef.current || "No subject",
        topic: selectedTopicRef.current || "No topic",
        type: "Pomodoro",
        accumulatedSeconds: getPomodoroElapsedSeconds(),
        startedAt: pomodoroSessionStartedAtRef.current
          ? new Date(pomodoroSessionStartedAtRef.current).toISOString()
          : null,
        ownerId: timerOwnerIdRef.current,
        ownerLabel: timerOwnerLabelRef.current,
      }
    );

    if (!result.ok && result.status === 409 && result.data?.code === "TIMER_ALREADY_RUNNING") {
      const syncedRemote = withSyncTimestamp(result.data.activeStudy);
      setRemoteActiveStudy(syncedRemote);
      setTimerConflict({ mode: "pomodoro", activeStudy: syncedRemote });
    } else if (!result.ok && result.status === 409 && result.data?.code === "MAX_SESSION_DURATION_EXCEEDED") {
      autoResetExceededTimerRef.current?.(false);
    }

    return result;
  }, [activeStudyRequest, getPomodoroElapsedSeconds]);

  const heartbeatActiveStudy = useCallback(async () => {
    // Do not heartbeat before the initial Start request has registered the timer.
    // Otherwise a slow first request can race the heartbeat and make a newly
    // started timer look missing/unauthorized, causing it to stop immediately.
    if (simpleStartInFlightRef.current) {
      return;
    }

    const epoch = timerEpochRef.current;

    if (simpleRunningRef.current) {
      const result = await activeStudyRequest(
        "/sessions/active/heartbeat",
        {
          subject: selectedSubjectRef.current || "No subject",
          topic: selectedTopicRef.current || "No topic",
          type: "Regular Timer",
          accumulatedSeconds: getSimpleElapsedSeconds(),
          ownerId: timerOwnerIdRef.current,
          ownerLabel: timerOwnerLabelRef.current,
        }
      );

      if (timerEpochRef.current !== epoch) {
        return;
      }

      if (!result.ok && result.status === 409 && result.data?.code === "MAX_SESSION_DURATION_EXCEEDED") {
        autoResetExceededTimerRef.current?.(false);
        return;
      }
      if (!result.ok && result.status === 409 && result.data?.code === "TIMER_OWNERSHIP_LOST") {
        handleOwnershipLostRef.current?.(result.data?.activeStudy || null);
        await refreshFromServer();
        return;
      }
      if (!result.ok && result.status === 404) {
        handleOwnershipLostRef.current?.(null);
        await refreshFromServer();
        return;
      }

      return;
    }

    if (
      pomodoroRunningRef.current &&
      pomodoroModeRef.current === "study"
    ) {
      const result = await activeStudyRequest(
        "/sessions/active/heartbeat",
        {
          subject: selectedSubjectRef.current || "No subject",
          topic: selectedTopicRef.current || "No topic",
          type: "Pomodoro",
          accumulatedSeconds: getPomodoroElapsedSeconds(),
          ownerId: timerOwnerIdRef.current,
          ownerLabel: timerOwnerLabelRef.current,
        }
      );

      if (timerEpochRef.current !== epoch) {
        return;
      }

      if (!result.ok && result.status === 409 && result.data?.code === "MAX_SESSION_DURATION_EXCEEDED") {
        autoResetExceededTimerRef.current?.(false);
        return;
      }
      if (!result.ok && result.status === 409 && result.data?.code === "TIMER_OWNERSHIP_LOST") {
        handleOwnershipLostRef.current?.(result.data?.activeStudy || null);
        await refreshFromServer();
        return;
      }
      if (!result.ok && result.status === 404) {
        handleOwnershipLostRef.current?.(null);
        await refreshFromServer();
        return;
      }
    }
  }, [
    activeStudyRequest,
    getPomodoroElapsedSeconds,
    getSimpleElapsedSeconds,
    refreshFromServer,
  ]);

  const pauseActiveStudy = useCallback(
    async (seconds) => {
      const result = await activeStudyRequest(
        "/sessions/active/pause",
        {
          accumulatedSeconds: seconds,
          ownerId: timerOwnerIdRef.current,
        },
        "POST",
        { keepalive: true }
      );
      if (!result.ok && result.status === 409 && result.data?.code === "TIMER_OWNERSHIP_LOST") {
        handleOwnershipLostRef.current?.(result.data?.activeStudy || null);
        await refreshFromServer();
      }
    },
    [activeStudyRequest, refreshFromServer]
  );

  const stopActiveStudy = useCallback(async ({ save = false, duration = 0, type = "Regular Timer", startedAt = null } = {}) => {
    const clientId = crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const subject = selectedSubjectRef.current || "No subject";
    const topic = selectedTopicRef.current || "No topic";
    const result = await activeStudyRequest(
      "/sessions/active/stop",
      {
        ownerId: timerOwnerIdRef.current,
        saveSession: save,
        duration,
        type,
        subject,
        topic,
        startedAt,
        clientId,
      },
      "POST",
      { keepalive: true }
    );

    if (result.ok || result.status === 404) {
      clearPendingServerStop();
    }

    // Preserve completed time locally when a transient stop failure prevents
    // the server from saving it. Reusing the request id makes retry safe.
    const blockedByAccessOrOwnership =
      !result.ok && [401, 403, 409].includes(result.status);
    const serverDidNotReturnSavedSession =
      result.ok && !result.data?.session;

    if (
      save && Number(duration) > 0 && !blockedByAccessOrOwnership &&
      (!result.ok || serverDidNotReturnSavedSession)
    ) {
      try {
        const localSession = await addSession(
          duration,
          type,
          subject,
          topic,
          startedAt,
          clientId
        );
        return { ...result, savedLocally: Boolean(localSession) };
      } catch (error) {
        console.error("Could not save the completed timer locally:", error);
      }
    }

    return result;
  }, [activeStudyRequest, addSession]);

  const persistSnapshotNow = useCallback(
    (overrides = {}) => {
      if (!userId) return;
      persistTimer({
        userId,
        ownerId: timerOwnerIdRef.current,
        timerMode: overrides.timerMode ?? timerModeRef.current,
        selectedSubject: overrides.selectedSubject ?? selectedSubjectRef.current,
        selectedTopic: overrides.selectedTopic ?? selectedTopicRef.current,
        simpleSeconds: overrides.simpleSeconds ?? simpleSecondsRef.current,
        simpleRunning: overrides.simpleRunning ?? simpleRunningRef.current,
        pomodoroMode: overrides.pomodoroMode ?? pomodoroModeRef.current,
        pomodoroSeconds: overrides.pomodoroSeconds ?? pomodoroSecondsRef.current,
        pomodoroRunning: overrides.pomodoroRunning ?? pomodoroRunningRef.current,
        completedPomodoros:
          overrides.completedPomodoros ?? completedPomodorosRef.current,
        simpleBase: overrides.simpleBase ?? simpleBaseRef.current,
        simpleStartedAt:
          overrides.simpleStartedAt !== undefined
            ? overrides.simpleStartedAt
            : simpleStartedAtRef.current,
        simpleSessionStartedAt:
          overrides.simpleSessionStartedAt !== undefined
            ? overrides.simpleSessionStartedAt
            : simpleSessionStartedAtRef.current,
        simplePausedAt:
          overrides.simplePausedAt !== undefined
            ? overrides.simplePausedAt
            : simplePausedAtRef.current,
        pomodoroEndAt:
          overrides.pomodoroEndAt !== undefined
            ? overrides.pomodoroEndAt
            : pomodoroEndAtRef.current,
        pomodoroSessionStartedAt:
          overrides.pomodoroSessionStartedAt !== undefined
            ? overrides.pomodoroSessionStartedAt
            : pomodoroSessionStartedAtRef.current,
        pomodoroPausedAt:
          overrides.pomodoroPausedAt !== undefined
            ? overrides.pomodoroPausedAt
            : pomodoroPausedAtRef.current,
      });
    },
    [userId]
  );

  const handleOwnershipLost = useCallback(
    (remoteStudy = null, fallbackLabel = "") => {
      timerEpochRef.current += 1;
      simpleStartInFlightRef.current = false;
      clearPendingServerStop();

      setTimerNotificationActive(false);
      updateMediaSessionState({ active: false });
      void closeTimerNotification(timerOwnerIdRef.current);

      simpleRunningRef.current = false;
      setSimpleRunning(false);
      simpleStartedAtRef.current = null;
      simpleSessionStartedAtRef.current = null;
      simpleBaseRef.current = 0;
      setSimpleSeconds(0);
      setSimplePausedAt(null);

      pomodoroRunningRef.current = false;
      setPomodoroRunning(false);
      pomodoroEndAtRef.current = null;
      pomodoroSessionStartedAtRef.current = null;
      setPomodoroPausedAt(null);
      setPomodoroMode("study");
      const defaultPomodoroSeconds = pomodoroSettings.study * 60;
      setPomodoroSeconds(defaultPomodoroSeconds);

      persistSnapshotNow({
        simpleRunning: false,
        simpleSeconds: 0,
        simpleBase: 0,
        simpleStartedAt: null,
        simpleSessionStartedAt: null,
        simplePausedAt: null,
        pomodoroMode: "study",
        pomodoroRunning: false,
        pomodoroSeconds: defaultPomodoroSeconds,
        pomodoroEndAt: null,
        pomodoroSessionStartedAt: null,
        pomodoroPausedAt: null,
      });

      const normalizedRemote =
        remoteStudy && remoteStudy.ownerId !== timerOwnerIdRef.current
          ? withSyncTimestamp(remoteStudy)
          : null;
      setRemoteActiveStudy(normalizedRemote);

      setOwnershipLostNotice({
        ownerLabel:
          normalizedRemote?.ownerLabel ||
          fallbackLabel ||
          "Another tab or device",
        at: Date.now(),
      });
    },
    [persistSnapshotNow, pomodoroSettings.study]
  );

  handleOwnershipLostRef.current = handleOwnershipLost;

  const dismissOwnershipLostNotice = useCallback(() => {
    setOwnershipLostNotice(null);
  }, []);

  const startSimpleTimer = useCallback(async () => {
    if (autoSaveInFlightRef.current) {
      try {
        await autoSaveInFlightRef.current;
      } catch {
        // A save failure should not prevent the user from starting again.
      }
    }

    if (simpleRunningRef.current) {
      return;
    }

    if (pomodoroRunningRef.current) {
      return;
    }

    clearPendingServerStop();
    setOwnershipLostNotice(null);
    if (isMobileNotificationSupported()) {
      primeMediaSessionForGesture();
    }

    // This runs directly from the Start gesture so browsers can show the
    // notification permission prompt before the app is backgrounded.
    void requestTimerNotificationPermission().then((allowed) => {
      if (allowed) setTimerNotificationsAllowed(true);
    });

    const base = simpleBaseRef.current;
    const hadExistingSession = Boolean(simpleSessionStartedAtRef.current);
    const prevPausedAt = simplePausedAtRef.current;
    const startedAt = Date.now();
    const startEpoch = ++timerEpochRef.current;

    simpleStartInFlightRef.current = true;

    simpleBaseRef.current = base;
    simpleStartedAtRef.current = startedAt;
    simpleRunningRef.current = true;
    setSimplePausedAt(null);
    if (!simpleSessionStartedAtRef.current) {
      simpleSessionStartedAtRef.current = startedAt;
    }
    setTimerMode("simple");
    setTimerNotificationActive(true);
    setSimpleRunning(true);

    persistSnapshotNow({
      timerMode: "simple",
      simpleRunning: true,
      simpleSeconds: base,
      simpleBase: base,
      simpleStartedAt: startedAt,
      simpleSessionStartedAt: simpleSessionStartedAtRef.current,
      simplePausedAt: null,
    });

    try {
      let result = await startActiveSimpleStudy();

      if (timerEpochRef.current !== startEpoch) {
        if (result.ok) {
          void stopActiveStudy({ save: false });
        }
        return false;
      }

      if (!result.ok && result.status !== 409) {
        await new Promise((resolve) => window.setTimeout(resolve, 800));
        if (timerEpochRef.current !== startEpoch) {
          return false;
        }
        if (simpleRunningRef.current) {
          result = await startActiveSimpleStudy();
        }
      }

      if (timerEpochRef.current !== startEpoch) {
        if (result.ok) {
          void stopActiveStudy({ save: false });
        }
        return false;
      }

      if (!result.ok) {
        simpleBaseRef.current = base;
        simpleStartedAtRef.current = null;
        if (!hadExistingSession) {
          simpleSessionStartedAtRef.current = null;
        }
        simpleRunningRef.current = false;
        setSimpleSeconds(base);
        setSimpleRunning(false);
        setSimplePausedAt(hadExistingSession ? prevPausedAt : null);
        setTimerNotificationActive(hadExistingSession && base > 0);
        if (!hadExistingSession || base <= 0) {
          void closeTimerNotification(timerOwnerIdRef.current);
        }
        persistSnapshotNow({
          simpleRunning: false,
          simpleSeconds: base,
          simpleBase: base,
          simpleStartedAt: null,
          simpleSessionStartedAt: simpleSessionStartedAtRef.current,
          simplePausedAt: hadExistingSession ? prevPausedAt : null,
        });
        return false;
      }

      setRemoteActiveStudy(null);
      broadcastTimerSync({
        active: true,
        activeStudy: result.data?.activeStudy || {
          ownerId: timerOwnerIdRef.current,
          ownerLabel: timerOwnerLabelRef.current,
          subject: selectedSubjectRef.current || "No subject",
          topic: selectedTopicRef.current || "No topic",
          type: "Regular Timer",
          accumulatedSeconds: base,
          elapsedSeconds: base,
          isRunning: true,
        },
      });
      return true;
    } finally {
      simpleStartInFlightRef.current = false;
    }
  }, [broadcastTimerSync, persistSnapshotNow, startActiveSimpleStudy, stopActiveStudy]);

  const pauseSimpleTimer = useCallback(() => {
    if (!simpleRunningRef.current) {
      return;
    }

    const elapsed = getSimpleElapsedSeconds();
    const pausedAt = Date.now();
    simpleBaseRef.current = elapsed;
    simpleStartedAtRef.current = null;
    simpleRunningRef.current = false;

    setSimpleSeconds(elapsed);
    setSimpleRunning(false);
    setSimplePausedAt(pausedAt);
    persistSnapshotNow({
      simpleRunning: false,
      simpleSeconds: elapsed,
      simpleBase: elapsed,
      simpleStartedAt: null,
      simplePausedAt: pausedAt,
    });
    broadcastTimerSync({
      active: true,
      activeStudy: {
        ownerId: timerOwnerIdRef.current,
        ownerLabel: timerOwnerLabelRef.current,
        subject: selectedSubjectRef.current || "No subject",
        topic: selectedTopicRef.current || "No topic",
        type: "Regular Timer",
        accumulatedSeconds: elapsed,
        elapsedSeconds: elapsed,
        isRunning: false,
      },
    });
    void pauseActiveStudy(elapsed);
  }, [broadcastTimerSync, getSimpleElapsedSeconds, pauseActiveStudy, persistSnapshotNow]);

  const stopSimpleTimer = useCallback(async () => {
    if (!simpleRunningRef.current && !simpleSessionStartedAtRef.current) {
      return;
    }

    timerEpochRef.current += 1;
    const finalSeconds = simpleRunningRef.current
      ? getSimpleElapsedSeconds()
      : simpleBaseRef.current;

    const sessionStartedAt = simpleSessionStartedAtRef.current;
    simpleSessionStartedAtRef.current = null;
    simpleRunningRef.current = false;
    setSimplePausedAt(null);
    setTimerNotificationActive(false);
    void closeTimerNotification(timerOwnerIdRef.current);
    setSimpleRunning(false);
    simpleStartedAtRef.current = null;
    simpleBaseRef.current = 0;
    setSimpleSeconds(0);
    setPendingServerStop(userId, timerOwnerIdRef.current);
    persistSnapshotNow({
      simpleRunning: false,
      simpleSeconds: 0,
      simpleBase: 0,
      simpleStartedAt: null,
      simpleSessionStartedAt: null,
      simplePausedAt: null,
    });
    broadcastTimerSync({ active: false });
    const stopResult = await stopActiveStudy({
      save: true,
      duration: finalSeconds,
      type: "Regular Timer",
      startedAt: sessionStartedAt
        ? new Date(sessionStartedAt).toISOString()
        : null,
    });
    if (stopResult?.ok) await refreshFromServer();
    return stopResult;
  }, [broadcastTimerSync, getSimpleElapsedSeconds, persistSnapshotNow, refreshFromServer, stopActiveStudy, userId]);

  const resetSimpleTimer = useCallback(() => {
    timerEpochRef.current += 1;
    simpleStartInFlightRef.current = false;
    setTimerNotificationActive(false);
    void closeTimerNotification(timerOwnerIdRef.current);
    simpleRunningRef.current = false;
    setSimpleRunning(false);
    simpleStartedAtRef.current = null;
    simpleSessionStartedAtRef.current = null;
    setSimplePausedAt(null);
    simpleBaseRef.current = 0;
    setSimpleSeconds(0);
    setPendingServerStop(userId, timerOwnerIdRef.current);
    persistSnapshotNow({
      simpleRunning: false,
      simpleSeconds: 0,
      simpleBase: 0,
      simpleStartedAt: null,
      simpleSessionStartedAt: null,
      simplePausedAt: null,
    });
    broadcastTimerSync({ active: false });
    void stopActiveStudy({ save: false });
  }, [broadcastTimerSync, persistSnapshotNow, stopActiveStudy, userId]);

  const autoResetExceededTimer = useCallback(
    (notifyServer = true) => {
      timerEpochRef.current += 1;
      simpleStartInFlightRef.current = false;
      setTimerNotificationActive(false);
      void closeTimerNotification(timerOwnerIdRef.current);
      simpleRunningRef.current = false;
      setSimpleRunning(false);
      simpleStartedAtRef.current = null;
      simpleSessionStartedAtRef.current = null;
      setSimplePausedAt(null);
      simpleBaseRef.current = 0;
      setSimpleSeconds(0);
      setAutoResetNotice(true);
      if (notifyServer) {
        setPendingServerStop(userId, timerOwnerIdRef.current);
      } else {
        clearPendingServerStop();
      }
      persistSnapshotNow({
        simpleRunning: false,
        simpleSeconds: 0,
        simpleBase: 0,
        simpleStartedAt: null,
        simpleSessionStartedAt: null,
        simplePausedAt: null,
      });
      if (notifyServer) {
        broadcastTimerSync({ active: false });
        void stopActiveStudy({ save: false });
      }
    },
    [broadcastTimerSync, persistSnapshotNow, stopActiveStudy, userId]
  );

  const autoResetExceededTimerRef = useRef(autoResetExceededTimer);
  autoResetExceededTimerRef.current = autoResetExceededTimer;

  const dismissAutoResetNotice = useCallback(() => {
    setAutoResetNotice(false);
  }, []);

  const startPomodoro = useCallback(async () => {
    if (autoSaveInFlightRef.current) {
      try {
        await autoSaveInFlightRef.current;
      } catch {
        // A save failure should not prevent the user from starting again.
      }
    }

    if (pomodoroRunningRef.current || simpleRunningRef.current) {
      return;
    }

    clearPendingServerStop();
    setOwnershipLostNotice(null);
    if (isMobileNotificationSupported()) {
      primeMediaSessionForGesture();
    }
    const startEpoch = ++timerEpochRef.current;

    void requestTimerNotificationPermission().then((allowed) => {
      if (allowed) setTimerNotificationsAllowed(true);
    });

    const isStudyPhase = pomodoroModeRef.current === "study";
    const hadExistingSession = Boolean(pomodoroSessionStartedAtRef.current);
    const prevSeconds = pomodoroSecondsRef.current;
    const prevPausedAt = pomodoroPausedAtRef.current;

    if (isStudyPhase && !pomodoroSessionStartedAtRef.current) {
      pomodoroSessionStartedAtRef.current = Date.now();
    }

    const endAt = Date.now() + pomodoroSecondsRef.current * 1000;
    pomodoroEndAtRef.current = endAt;
    pomodoroRunningRef.current = true;

    setTimerMode("pomodoro");
    setPomodoroPausedAt(null);
    setTimerNotificationActive(true);
    setPomodoroRunning(true);
    persistSnapshotNow({
      timerMode: "pomodoro",
      pomodoroRunning: true,
      pomodoroEndAt: endAt,
      pomodoroSessionStartedAt: pomodoroSessionStartedAtRef.current,
      pomodoroPausedAt: null,
    });

    if (isStudyPhase) {
      const result = await startActivePomodoroStudy();
      if (timerEpochRef.current !== startEpoch) {
        if (result.ok) {
          void stopActiveStudy({ save: false });
        }
        return false;
      }
      if (!result.ok && result.status === 409) {
        pomodoroEndAtRef.current = null;
        pomodoroRunningRef.current = false;
        if (!hadExistingSession) {
          pomodoroSessionStartedAtRef.current = null;
        }
        setPomodoroSeconds(prevSeconds);
        setPomodoroRunning(false);
        setPomodoroPausedAt(hadExistingSession ? prevPausedAt : null);
        setTimerNotificationActive(hadExistingSession);
        if (!hadExistingSession) {
          void closeTimerNotification(timerOwnerIdRef.current);
        }
        persistSnapshotNow({
          pomodoroRunning: false,
          pomodoroSeconds: prevSeconds,
          pomodoroEndAt: null,
          pomodoroSessionStartedAt: pomodoroSessionStartedAtRef.current,
          pomodoroPausedAt: hadExistingSession ? prevPausedAt : null,
        });
        return false;
      }
      if (result.ok) {
        const elapsed = Math.max(0, pomodoroSettings.study * 60 - prevSeconds);
        setRemoteActiveStudy(null);
        broadcastTimerSync({
          active: true,
          activeStudy: result.data?.activeStudy || {
            ownerId: timerOwnerIdRef.current,
            ownerLabel: timerOwnerLabelRef.current,
            subject: selectedSubjectRef.current || "No subject",
            topic: selectedTopicRef.current || "No topic",
            type: "Pomodoro",
            accumulatedSeconds: elapsed,
            elapsedSeconds: elapsed,
            isRunning: true,
          },
        });
      }
    }

    return true;
  }, [broadcastTimerSync, persistSnapshotNow, pomodoroSettings.study, startActivePomodoroStudy, stopActiveStudy]);

  const pausePomodoro = useCallback(() => {
    if (!pomodoroRunningRef.current) {
      return;
    }

    const remaining = Math.max(
      0,
      Math.ceil(
        ((pomodoroEndAtRef.current || Date.now()) - Date.now()) /
          1000
      )
    );
    const pausedAt = Date.now();

    pomodoroEndAtRef.current = null;
    pomodoroRunningRef.current = false;
    setPomodoroSeconds(remaining);
    setPomodoroRunning(false);
    setPomodoroPausedAt(pausedAt);
    persistSnapshotNow({
      pomodoroRunning: false,
      pomodoroSeconds: remaining,
      pomodoroEndAt: null,
      pomodoroPausedAt: pausedAt,
    });

    if (pomodoroModeRef.current === "study") {
      const elapsed = Math.max(0, pomodoroSettings.study * 60 - remaining);
      broadcastTimerSync({
        active: true,
        activeStudy: {
          ownerId: timerOwnerIdRef.current,
          ownerLabel: timerOwnerLabelRef.current,
          subject: selectedSubjectRef.current || "No subject",
          topic: selectedTopicRef.current || "No topic",
          type: "Pomodoro",
          accumulatedSeconds: elapsed,
          elapsedSeconds: elapsed,
          isRunning: false,
        },
      });
      void pauseActiveStudy(elapsed);
    }
  }, [broadcastTimerSync, pauseActiveStudy, persistSnapshotNow, pomodoroSettings.study]);

  const resetPomodoro = useCallback(() => {
    timerEpochRef.current += 1;
    setTimerNotificationActive(false);
    void closeTimerNotification(timerOwnerIdRef.current);
    pomodoroRunningRef.current = false;
    setPomodoroRunning(false);
    pomodoroEndAtRef.current = null;
    pomodoroSessionStartedAtRef.current = null;
    setPomodoroPausedAt(null);
    setPomodoroMode("study");
    const defaultSeconds = pomodoroSettings.study * 60;
    setPomodoroSeconds(defaultSeconds);
    setPendingServerStop(userId, timerOwnerIdRef.current);
    persistSnapshotNow({
      pomodoroMode: "study",
      pomodoroRunning: false,
      pomodoroSeconds: defaultSeconds,
      pomodoroEndAt: null,
      pomodoroSessionStartedAt: null,
      pomodoroPausedAt: null,
    });
    broadcastTimerSync({ active: false });
    void stopActiveStudy({ save: false });
  }, [broadcastTimerSync, persistSnapshotNow, pomodoroSettings.study, stopActiveStudy, userId]);

  const completePomodoro = useCallback(async () => {
    timerEpochRef.current += 1;
    setTimerNotificationActive(false);
    setPomodoroPausedAt(null);
    void closeTimerNotification(timerOwnerIdRef.current);
    pomodoroRunningRef.current = false;
    setPomodoroRunning(false);
    pomodoroEndAtRef.current = null;
    const completedMode = pomodoroModeRef.current;
    const startedAtIso = pomodoroSessionStartedAtRef.current
      ? new Date(pomodoroSessionStartedAtRef.current).toISOString()
      : null;
    pomodoroSessionStartedAtRef.current = null;

    let nextMode = "study";
    let nextSeconds = pomodoroSettings.study * 60;
    let nextCount = completedPomodorosRef.current;

    if (completedMode === "study") {
      nextCount = completedPomodorosRef.current + 1;
      completedPomodorosRef.current = nextCount;
      setCompletedPomodoros(nextCount);

      if (nextCount % pomodoroSettings.sessionsBeforeLongBreak === 0) {
        nextMode = "longBreak";
        nextSeconds = pomodoroSettings.longBreak * 60;
      } else {
        nextMode = "shortBreak";
        nextSeconds = pomodoroSettings.shortBreak * 60;
      }
    }

    setPomodoroMode(nextMode);
    setPomodoroSeconds(nextSeconds);
    persistSnapshotNow({
      pomodoroMode: nextMode,
      pomodoroRunning: false,
      pomodoroSeconds: nextSeconds,
      pomodoroEndAt: null,
      pomodoroSessionStartedAt: null,
      pomodoroPausedAt: null,
      completedPomodoros: nextCount,
    });
    playNotificationSound();

    if (completedMode === "study") {
      broadcastTimerSync({ active: false });
      const stopResult = await stopActiveStudy({
        save: true,
        duration: pomodoroSettings.study * 60,
        type: "Pomodoro",
        startedAt: startedAtIso,
      });
      if (stopResult?.ok) {
        await refreshFromServer();
      }
    }
  }, [
    broadcastTimerSync,
    persistSnapshotNow,
    pomodoroSettings.longBreak,
    pomodoroSettings.sessionsBeforeLongBreak,
    pomodoroSettings.shortBreak,
    pomodoroSettings.study,
    refreshFromServer,
    stopActiveStudy,
  ]);

  const completePomodoroRef = useRef(completePomodoro);
  completePomodoroRef.current = completePomodoro;

  const skipPomodoro = useCallback(() => {
    timerEpochRef.current += 1;
    pomodoroRunningRef.current = false;
    setPomodoroRunning(false);
    setPomodoroPausedAt(null);
    pomodoroEndAtRef.current = null;

    if (pomodoroModeRef.current === "study") {
      broadcastTimerSync({ active: false });
      void stopActiveStudy({ save: false });
      pomodoroSessionStartedAtRef.current = null;
      const nextSeconds = pomodoroSettings.shortBreak * 60;
      setPomodoroMode("shortBreak");
      setPomodoroSeconds(nextSeconds);
      persistSnapshotNow({
        pomodoroMode: "shortBreak",
        pomodoroRunning: false,
        pomodoroSeconds: nextSeconds,
        pomodoroEndAt: null,
        pomodoroSessionStartedAt: null,
        pomodoroPausedAt: null,
      });
    } else {
      const nextSeconds = pomodoroSettings.study * 60;
      setPomodoroMode("study");
      setPomodoroSeconds(nextSeconds);
      persistSnapshotNow({
        pomodoroMode: "study",
        pomodoroRunning: false,
        pomodoroSeconds: nextSeconds,
        pomodoroEndAt: null,
        pomodoroPausedAt: null,
      });
    }
  }, [broadcastTimerSync, persistSnapshotNow, pomodoroSettings.shortBreak, pomodoroSettings.study, stopActiveStudy]);

  // Auto-save a session only after it has remained paused for five minutes.
  // Resuming clears the pause timestamp and cancels the pending timeout.
  useEffect(() => {
    if (
      timerMode !== "simple" ||
      simpleRunning ||
      !simplePausedAt ||
      !simpleSessionStartedAtRef.current
    ) return undefined;

    const pauseStartedAt = simplePausedAt;
    const sessionStartedAt = simpleSessionStartedAtRef.current;
    const delay = Math.max(0, 5 * 60 * 1000 - (Date.now() - pauseStartedAt));
    const timeout = window.setTimeout(() => {
      if (
        simpleRunningRef.current ||
        simplePausedAtRef.current !== pauseStartedAt ||
        simpleSessionStartedAtRef.current !== sessionStartedAt ||
        autoSaveInFlightRef.current
      ) return;

      const savePromise = stopSimpleTimer();
      autoSaveInFlightRef.current = savePromise;
      void savePromise.then(
        () => { if (autoSaveInFlightRef.current === savePromise) autoSaveInFlightRef.current = null; },
        () => { if (autoSaveInFlightRef.current === savePromise) autoSaveInFlightRef.current = null; }
      );
    }, delay);

    return () => window.clearTimeout(timeout);
  }, [simplePausedAt, simpleRunning, stopSimpleTimer, timerMode]);

  useEffect(() => {
    if (
      timerMode !== "pomodoro" ||
      pomodoroRunning ||
      !pomodoroPausedAt
    ) return undefined;

    const pauseStartedAt = pomodoroPausedAt;
    const delay = Math.max(0, 5 * 60 * 1000 - (Date.now() - pauseStartedAt));
    const timeout = window.setTimeout(() => {
      if (
        pomodoroRunningRef.current ||
        pomodoroPausedAtRef.current !== pauseStartedAt ||
        autoSaveInFlightRef.current
      ) return;

      const pausedMode = pomodoroModeRef.current;
      const remaining = pomodoroSecondsRef.current;
      const sessionStartedAt = pomodoroSessionStartedAtRef.current;
      const studiedSeconds = pausedMode === "study"
        ? Math.max(0, pomodoroSettings.study * 60 - remaining)
        : 0;

      setPomodoroPausedAt(null);
      setPomodoroRunning(false);
      pomodoroEndAtRef.current = null;
      pomodoroSessionStartedAtRef.current = null;
      setTimerNotificationActive(false);
      void closeTimerNotification(timerOwnerIdRef.current);
      setPomodoroMode("study");
      setPomodoroSeconds(pomodoroSettings.study * 60);

      const savePromise = Promise.resolve().then(async () => {
        if (pausedMode === "study" && studiedSeconds > 0) {
          const result = await stopActiveStudy({
            save: true,
            duration: studiedSeconds,
            type: "Pomodoro",
            startedAt: sessionStartedAt
              ? new Date(sessionStartedAt).toISOString()
              : null,
          });
          if (result?.ok) await refreshFromServer();
        }
      });
      autoSaveInFlightRef.current = savePromise;
      void savePromise.then(
        () => { if (autoSaveInFlightRef.current === savePromise) autoSaveInFlightRef.current = null; },
        () => { if (autoSaveInFlightRef.current === savePromise) autoSaveInFlightRef.current = null; }
      );
    }, delay);

    return () => window.clearTimeout(timeout);
  }, [
    pomodoroPausedAt,
    pomodoroRunning,
    pomodoroSettings.study,
    refreshFromServer,
    stopActiveStudy,
    timerMode,
  ]);

  const handleSubjectChange = useCallback((subject) => {
    setSelectedSubject(subject);
    setSelectedTopic("");
  }, []);

  const changeTimerMode = useCallback(
    (mode) => {
      if (mode === timerModeRef.current) {
        return;
      }

      if (simpleRunningRef.current) {
        pauseSimpleTimer();
      }

      if (pomodoroRunningRef.current) {
        pausePomodoro();
      }

      setTimerMode(mode);
    },
    [pausePomodoro, pauseSimpleTimer]
  );

  useEffect(() => {
    if (typeof window === "undefined" || !userId) return;
    let channel = null;
    try {
      channel = "BroadcastChannel" in window ? new BroadcastChannel("gate-timer-ownership") : null;
      timerChannelRef.current = channel;
      channel?.addEventListener("message", async (event) => {
        const msg = event.data;
        if (!msg) return;
        if (msg.senderOwnerId && msg.senderOwnerId === timerOwnerIdRef.current) {
          return;
        }

        if (msg.type === "TIMER_TAKEN_OVER" || msg.takenOver) {
          const hadLocalSession = Boolean(
            simpleRunningRef.current ||
            pomodoroRunningRef.current ||
            simpleSessionStartedAtRef.current ||
            pomodoroSessionStartedAtRef.current
          );
          if (hadLocalSession) {
            handleOwnershipLostRef.current?.(
              msg.active ? msg.activeStudy || null : null,
              msg.senderOwnerLabel || "Another tab"
            );
          } else {
            setRemoteActiveStudy(
              msg.active && msg.activeStudy ? withSyncTimestamp(msg.activeStudy) : null
            );
          }
          if (!msg.active) {
            setTimerConflict(null);
          }
          await refreshFromServer();
          return;
        }

        if (msg.type === "TIMER_OWNERSHIP_SYNC") {
          const synced = msg.active && msg.activeStudy ? withSyncTimestamp(msg.activeStudy) : null;
          setRemoteActiveStudy(synced);
          if (!msg.active) {
            setTimerConflict(null);
            void refreshFromServer();
          } else if (timerConflictRef.current) {
            setTimerConflict({
              mode: synced?.type === "Pomodoro" ? "pomodoro" : "simple",
              activeStudy: synced,
            });
          }
        }
      });
    } catch {
      // Ignore BroadcastChannel unavailability.
    }
    return () => {
      try { channel?.close(); } catch {}
      timerChannelRef.current = null;
    };
  }, [refreshFromServer, userId]);

  const syncRemoteActiveStudy = useCallback(
    async ({ force = false } = {}) => {
      if (!isAuthenticated || !userId || !restoredRef.current) return null;
      if (typeof navigator !== "undefined" && !navigator.onLine) return null;
      if (
        simpleRunningRef.current ||
        pomodoroRunningRef.current ||
        simpleStartInFlightRef.current
      ) {
        return null;
      }
      if (remoteSyncInFlightRef.current) return null;
      if (!force && Date.now() - lastRemoteSyncAtRef.current < 2500) {
        return null;
      }

      remoteSyncInFlightRef.current = true;
      lastRemoteSyncAtRef.current = Date.now();
      const epoch = timerEpochRef.current;

      try {
        const result = await activeStudyRequest(
          "/sessions/active",
          {},
          "GET",
          { timeout: 4500 }
        );

        if (
          !result.ok ||
          timerEpochRef.current !== epoch ||
          simpleRunningRef.current ||
          pomodoroRunningRef.current
        ) {
          return null;
        }

        if (result.data?.autoResetReason === "MAX_SESSION_DURATION_EXCEEDED") {
          setRemoteActiveStudy(null);
          setTimerConflict(null);
          autoResetExceededTimerRef.current?.(false);
          return null;
        }

        const activeStudy = result.data?.activeStudy;
        if (!activeStudy) {
          if (remoteActiveStudyRef.current || timerConflictRef.current) {
            setRemoteActiveStudy(null);
            setTimerConflict(null);
            void refreshFromServer();
          }
          return null;
        }

        if (activeStudy.ownerId && activeStudy.ownerId !== timerOwnerIdRef.current) {
          const elapsed = Number(
            activeStudy.elapsedSeconds ?? activeStudy.accumulatedSeconds ?? 0
          ) || 0;
          if (elapsed > MAX_SESSION_SECONDS) {
            setRemoteActiveStudy(null);
            setTimerConflict(null);
            return null;
          }

          const normalized = withSyncTimestamp({
            ...activeStudy,
            elapsedSeconds: elapsed,
          });

          // If this tab still holds an orphaned paused local session while another
          // tab/device now owns the server timer, cleanly yield local state.
          if (simpleSessionStartedAtRef.current || pomodoroSessionStartedAtRef.current) {
            handleOwnershipLostRef.current?.(normalized);
            void refreshFromServer();
            return normalized;
          }

          setRemoteActiveStudy(normalized);
          if (timerConflictRef.current) {
            setTimerConflict({
              mode: normalized.type === "Pomodoro" ? "pomodoro" : "simple",
              activeStudy: normalized,
            });
          }
          return normalized;
        }

        return null;
      } finally {
        remoteSyncInFlightRef.current = false;
      }
    },
    [activeStudyRequest, isAuthenticated, refreshFromServer, userId]
  );

  useEffect(() => {
    if (!isAuthenticated || !userId || simpleRunning || pomodoroRunning) {
      return undefined;
    }

    const handleResumeCheck = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      void syncRemoteActiveStudy();
    };

    window.addEventListener("focus", handleResumeCheck);
    document.addEventListener("visibilitychange", handleResumeCheck);

    const pollIntervalMs = timerConflict || remoteActiveStudy ? 4000 : 12000;
    const pollId = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void syncRemoteActiveStudy();
    }, pollIntervalMs);

    return () => {
      window.removeEventListener("focus", handleResumeCheck);
      document.removeEventListener("visibilitychange", handleResumeCheck);
      window.clearInterval(pollId);
    };
  }, [
    isAuthenticated,
    pomodoroRunning,
    remoteActiveStudy,
    simpleRunning,
    syncRemoteActiveStudy,
    timerConflict,
    userId,
  ]);

  const takeOverTimer = useCallback(
    async (options = {}) => {
      const normalizedOptions =
        typeof options === "number"
          ? { action: "restart", studiedSeconds: options, saveFullTime: false }
          : options || {};
      const {
        action = "continue",
        studiedSeconds = 0,
        saveFullTime = false,
      } = normalizedOptions;

      const conflictTarget =
        timerConflictRef.current?.activeStudy || remoteActiveStudyRef.current;
      if (!timerConflictRef.current && !conflictTarget) {
        return { ok: false };
      }

      clearPendingServerStop();
      setOwnershipLostNotice(null);
      if (isMobileNotificationSupported() && action !== "stop_only") {
        primeMediaSessionForGesture();
        void requestTimerNotificationPermission().then((allowed) => {
          if (allowed) setTimerNotificationsAllowed(true);
        });
      }

      const mode =
        timerConflictRef.current?.mode ||
        (conflictTarget?.type === "Pomodoro" ? "pomodoro" : timerModeRef.current);
      const seconds = Math.max(0, Math.round(Number(studiedSeconds) || 0));

      const result = await activeStudyRequest("/sessions/active/takeover", {
        ownerId: timerOwnerIdRef.current,
        ownerLabel: timerOwnerLabelRef.current,
        clientId: crypto?.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        action,
        studiedSeconds: seconds,
        saveFullTime: Boolean(saveFullTime),
        subject: selectedSubjectRef.current || "No subject",
        topic: selectedTopicRef.current || "No topic",
        type: mode === "pomodoro" ? "Pomodoro" : "Regular Timer",
      });

      if (!result.ok) {
        if (
          result.status === 404 ||
          (result.status === 409 &&
            result.data?.code === "MAX_SESSION_DURATION_EXCEEDED")
        ) {
          setTimerConflict(null);
          setRemoteActiveStudy(null);
          if (result.data?.code === "MAX_SESSION_DURATION_EXCEEDED") {
            setAutoResetNotice(true);
          }
          void refreshFromServer();
        }
        return result;
      }

      const returnedActive = result.data?.activeStudy
        ? withSyncTimestamp(result.data.activeStudy)
        : null;

      setTimerConflict(null);
      setRemoteActiveStudy(null);
      setOwnershipLostNotice(null);
      broadcastTimerSync({
        takenOver: true,
        action,
        active: action !== "stop_only",
        activeStudy: returnedActive,
      });

      if (result.data?.completedSession) {
        void refreshFromServer();
      }

      if (action === "stop_only") {
        return result;
      }

      timerEpochRef.current += 1;

      if (action === "continue" && returnedActive) {
        const nextSubject =
          returnedActive.subject === "No subject"
            ? ""
            : returnedActive.subject || "";
        const nextTopic =
          returnedActive.topic === "No topic"
            ? ""
            : returnedActive.topic || "";
        selectedSubjectRef.current = nextSubject;
        selectedTopicRef.current = nextTopic;
        setSelectedSubject(nextSubject);
        setSelectedTopic(nextTopic);

        const elapsed = Number(
          returnedActive.elapsedSeconds ?? returnedActive.accumulatedSeconds ?? 0
        ) || 0;
        const startedAtMs = returnedActive.startedAt
          ? new Date(returnedActive.startedAt).getTime()
          : Date.now();
        const isPomodoroStudy = returnedActive.type === "Pomodoro";

        if (isPomodoroStudy) {
          const totalStudySeconds = pomodoroSettings.study * 60;
          const remaining = Math.max(0, totalStudySeconds - elapsed);
          const endAt = Date.now() + remaining * 1000;

          timerModeRef.current = "pomodoro";
          pomodoroModeRef.current = "study";
          pomodoroEndAtRef.current = endAt;
          pomodoroSessionStartedAtRef.current = startedAtMs;
          pomodoroRunningRef.current = true;
          simpleRunningRef.current = false;
          simpleStartedAtRef.current = null;

          setTimerMode("pomodoro");
          setPomodoroMode("study");
          setPomodoroPausedAt(null);
          setPomodoroSeconds(remaining);
          setSimpleRunning(false);
          setTimerNotificationActive(true);
          setPomodoroRunning(true);

          persistSnapshotNow({
            timerMode: "pomodoro",
            selectedSubject: nextSubject,
            selectedTopic: nextTopic,
            pomodoroMode: "study",
            pomodoroRunning: true,
            pomodoroSeconds: remaining,
            pomodoroEndAt: endAt,
            pomodoroSessionStartedAt: startedAtMs,
            pomodoroPausedAt: null,
            simpleRunning: false,
          });

          if (remaining <= 0) {
            completePomodoroRef.current();
          }
        } else {
          const now = Date.now();
          timerModeRef.current = "simple";
          simpleBaseRef.current = elapsed;
          simpleStartedAtRef.current = now;
          simpleSessionStartedAtRef.current = startedAtMs;
          simpleRunningRef.current = true;
          pomodoroRunningRef.current = false;
          pomodoroEndAtRef.current = null;

          setTimerMode("simple");
          setSimplePausedAt(null);
          setSimpleSeconds(elapsed);
          setPomodoroRunning(false);
          setTimerNotificationActive(true);
          setSimpleRunning(true);

          persistSnapshotNow({
            timerMode: "simple",
            selectedSubject: nextSubject,
            selectedTopic: nextTopic,
            simpleRunning: true,
            simpleSeconds: elapsed,
            simpleBase: elapsed,
            simpleStartedAt: now,
            simpleSessionStartedAt: startedAtMs,
            simplePausedAt: null,
            pomodoroRunning: false,
          });
        }

        return result;
      }

      // action === "restart": start a fresh session on this device
      if (mode === "pomodoro") {
        const studySeconds = pomodoroSettings.study * 60;
        const endAt = Date.now() + studySeconds * 1000;
        const startedAtMs = Date.now();

        timerModeRef.current = "pomodoro";
        pomodoroModeRef.current = "study";
        pomodoroEndAtRef.current = endAt;
        pomodoroSessionStartedAtRef.current = startedAtMs;
        pomodoroRunningRef.current = true;
        simpleRunningRef.current = false;
        simpleStartedAtRef.current = null;

        setTimerMode("pomodoro");
        setPomodoroMode("study");
        setPomodoroPausedAt(null);
        setPomodoroSeconds(studySeconds);
        setSimpleRunning(false);
        setTimerNotificationActive(true);
        setPomodoroRunning(true);

        persistSnapshotNow({
          timerMode: "pomodoro",
          pomodoroMode: "study",
          pomodoroRunning: true,
          pomodoroSeconds: studySeconds,
          pomodoroEndAt: endAt,
          pomodoroSessionStartedAt: startedAtMs,
          pomodoroPausedAt: null,
          simpleRunning: false,
        });
      } else {
        const now = Date.now();
        timerModeRef.current = "simple";
        simpleBaseRef.current = 0;
        simpleStartedAtRef.current = now;
        simpleSessionStartedAtRef.current = now;
        simpleRunningRef.current = true;
        pomodoroRunningRef.current = false;
        pomodoroEndAtRef.current = null;

        setTimerMode("simple");
        setSimplePausedAt(null);
        setSimpleSeconds(0);
        setPomodoroRunning(false);
        setTimerNotificationActive(true);
        setSimpleRunning(true);

        persistSnapshotNow({
          timerMode: "simple",
          simpleRunning: true,
          simpleSeconds: 0,
          simpleBase: 0,
          simpleStartedAt: now,
          simpleSessionStartedAt: now,
          simplePausedAt: null,
          pomodoroRunning: false,
        });
      }

      return result;
    },
    [
      activeStudyRequest,
      broadcastTimerSync,
      persistSnapshotNow,
      pomodoroSettings.study,
      refreshFromServer,
    ]
  );

  const openTimerConflict = useCallback((study = null) => {
    const target = withSyncTimestamp(study || remoteActiveStudyRef.current);
    if (!target) return;
    setTimerConflict({
      mode: target.type === "Pomodoro" ? "pomodoro" : "simple",
      activeStudy: target,
    });
  }, []);

  const dismissTimerConflict = useCallback(() => setTimerConflict(null), []);

  /*
  ====================================================
  TICKING
  ====================================================
  */

  useEffect(() => {
    if (!simpleRunning) {
      return;
    }

    const interval = window.setInterval(() => {
      const elapsed = getSimpleElapsedSeconds();
      if (elapsed > MAX_SESSION_SECONDS) {
        window.clearInterval(interval);
        autoResetExceededTimerRef.current?.(true);
        return;
      }
      setSimpleSeconds(elapsed);
    }, 250);

    return () => window.clearInterval(interval);
  }, [getSimpleElapsedSeconds, simpleRunning]);

  useEffect(() => {
    if (!pomodoroRunning) {
      return;
    }

    const interval = window.setInterval(() => {
      const remaining = Math.max(
        0,
        Math.ceil(
          ((pomodoroEndAtRef.current || Date.now()) - Date.now()) /
            1000
        )
      );

      setPomodoroSeconds(remaining);

      if (remaining <= 0) {
        window.clearInterval(interval);
        completePomodoroRef.current();
      }
    }, 250);

    return () => window.clearInterval(interval);
  }, [pomodoroRunning]);

  // Music-player-style lock screen & notification shade controls via MediaSession
  // + enhanced Service Worker Notification fallback (mobile only).
  useEffect(() => {
    if (!isMobileNotificationSupported()) {
      return undefined;
    }

    const isActive = timerNotificationActive || simpleRunning || pomodoroRunning;

    if (!isActive) {
      updateMediaSessionState({ active: false });
      return undefined;
    }

    const syncMediaSession = () => {
      const isPomodoro = timerModeRef.current === "pomodoro";
      const running = isPomodoro
        ? pomodoroRunningRef.current
        : simpleRunningRef.current;
      const isPomodoroBreak = isPomodoro && pomodoroModeRef.current !== "study";
      const phaseTotal =
        pomodoroModeRef.current === "study"
          ? pomodoroSettings.study * 60
          : pomodoroModeRef.current === "shortBreak"
            ? pomodoroSettings.shortBreak * 60
            : pomodoroSettings.longBreak * 60;
      const elapsedSeconds = isPomodoroBreak
        ? Math.max(
            0,
            phaseTotal -
              (running && pomodoroEndAtRef.current
                ? Math.max(0, Math.ceil((pomodoroEndAtRef.current - Date.now()) / 1000))
                : pomodoroSecondsRef.current)
          )
        : isPomodoro
          ? getPomodoroElapsedSeconds()
          : running
            ? getSimpleElapsedSeconds()
            : simpleBaseRef.current;
      const subject = getNotificationLabel(selectedSubjectRef.current);
      const topic = getNotificationLabel(selectedTopicRef.current);
      const studyLabel = truncateNotificationLabel(
        [subject, topic].filter(Boolean).join(" · ")
      );
      const modeLabel = isPomodoro
        ? pomodoroModeRef.current === "study"
          ? "Pomodoro Focus"
          : pomodoroModeRef.current === "shortBreak"
            ? "Short Break"
            : "Long Break"
        : "Study Timer";
      const statusPrefix = !running
        ? "⏸ Paused"
        : isPomodoroBreak
          ? "☕ On Break"
          : "▶ Studying";

      updateMediaSessionState({
        active: true,
        running,
        title: studyLabel ? `${statusPrefix} · ${studyLabel}` : `${statusPrefix} · ${modeLabel}`,
        // Keep artist stable so Android MediaSession doesn't re-render metadata every second;
        // setPositionState drives the live zero-delay OS seekbar & timer counter.
        artist: `${modeLabel} · GATE CSE`,
        durationSeconds: isPomodoro ? phaseTotal : MAX_SESSION_SECONDS,
        positionSeconds: elapsedSeconds,
      });
    };

    syncMediaSession();
    const isRunningNow = timerMode === "pomodoro" ? pomodoroRunning : simpleRunning;
    if (!isRunningNow) return undefined;

    const handleVisibility = () => {
      if (!document.hidden) {
        syncMediaSession();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    const mediaInterval = window.setInterval(syncMediaSession, 30000);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(mediaInterval);
    };
  }, [
    getPomodoroElapsedSeconds,
    getSimpleElapsedSeconds,
    pomodoroMode,
    pomodoroRunning,
    pomodoroSettings.longBreak,
    pomodoroSettings.shortBreak,
    pomodoroSettings.study,
    selectedSubject,
    selectedTopic,
    simpleRunning,
    timerMode,
    timerNotificationActive,
  ]);

  // Bind hardware/notification-shade MediaSession Play / Pause buttons (mobile only).
  useEffect(() => {
    if (!isMobileNotificationSupported()) {
      return undefined;
    }

    bindMediaSessionHandlers({
      onPlay: () => {
        if (timerModeRef.current === "simple") void startSimpleTimer();
        else void startPomodoro();
      },
      onPause: () => {
        if (timerModeRef.current === "simple") pauseSimpleTimer();
        else pausePomodoro();
      },
    });

    const handleGesture = () => {
      if (simpleRunningRef.current || pomodoroRunningRef.current) {
        resumeMediaSessionOnGesture();
        if (isMediaSessionActiveAndPlaying()) {
          void closeTimerNotification(timerOwnerIdRef.current);
        }
      }
    };

    window.addEventListener("pointerdown", handleGesture, { passive: true });
    window.addEventListener("keydown", handleGesture, { passive: true });

    return () => {
      clearMediaSessionHandlers();
      window.removeEventListener("pointerdown", handleGesture);
      window.removeEventListener("keydown", handleGesture);
    };
  }, [
    pausePomodoro,
    pauseSimpleTimer,
    startPomodoro,
    startSimpleTimer,
  ]);

  const fallbackNotificationShownRef = useRef(false);

  // Fallback Service Worker notification (used only when MediaSession audio isn't playing,
  // e.g., after page reload before first touch gesture, or on browsers without MediaSession).
  useEffect(() => {
    if (!isMobileNotificationSupported() || !timerNotificationActive) {
      fallbackNotificationShownRef.current = false;
      return undefined;
    }

    if (!timerNotificationsAllowed) {
      return undefined;
    }

    const publish = () => {
      if (!timerNotificationActiveRef.current) return;

      if (isMediaSessionActiveAndPlaying()) {
        fallbackNotificationShownRef.current = false;
        void closeTimerNotification(timerOwnerIdRef.current);
        return;
      }

      const isPomodoro = timerModeRef.current === "pomodoro";
      const running = isPomodoro
        ? pomodoroRunningRef.current
        : simpleRunningRef.current;

      // When paused while MediaSession is already displaying the paused player card,
      // don't spawn a duplicate paused notification unless fallback was previously shown.
      if (!running && !fallbackNotificationShownRef.current && "mediaSession" in navigator) {
        return;
      }

      const isPomodoroBreak = isPomodoro && pomodoroModeRef.current !== "study";
      const totalSeconds = isPomodoroBreak
        ? running && pomodoroEndAtRef.current
          ? Math.max(0, Math.ceil((pomodoroEndAtRef.current - Date.now()) / 1000))
          : pomodoroSecondsRef.current
        : isPomodoro
          ? getPomodoroElapsedSeconds()
          : running
            ? getSimpleElapsedSeconds()
            : simpleBaseRef.current;
      const subject = getNotificationLabel(selectedSubjectRef.current);
      const topic = getNotificationLabel(selectedTopicRef.current);
      const studyLabel = truncateNotificationLabel(
        [subject, topic].filter(Boolean).join(" · ")
      );
      const statusTitle = !running
        ? "⏸ GATE CSE · Paused"
        : isPomodoroBreak
          ? "☕ GATE CSE · On Break"
          : isPomodoro
            ? "🎯 GATE CSE · Focus"
            : "⏱ GATE CSE · Studying";
      const state = running ? "running" : "paused";
      const sessionStartedAt = isPomodoro
        ? pomodoroSessionStartedAtRef.current
        : simpleSessionStartedAtRef.current;
      const canSave = !isPomodoro && totalSeconds > 0;

      fallbackNotificationShownRef.current = true;
      void showTimerNotification({
        title: statusTitle,
        body: `${studyLabel || (isPomodoro ? "Pomodoro Session" : "Study Session")}\n${isPomodoroBreak ? "Remaining" : "Elapsed"}: ${formatNotificationTime(totalSeconds)}`,
        state,
        ownerId: timerOwnerIdRef.current,
        timestamp: sessionStartedAt,
        canSave,
      });
    };

    publish();
    const isRunning = timerMode === "pomodoro" ? pomodoroRunning : simpleRunning;
    if (!isRunning) return undefined;

    const handleVisibility = () => {
      if (!document.hidden) publish();
    };

    document.addEventListener("visibilitychange", handleVisibility);
    const interval = window.setInterval(publish, 5000);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(interval);
    };
  }, [
    getSimpleElapsedSeconds,
    getPomodoroElapsedSeconds,
    pomodoroMode,
    pomodoroRunning,
    simpleRunning,
    selectedSubject,
    selectedTopic,
    timerMode,
    timerNotificationsAllowed,
    timerNotificationActive,
    notificationActionSequence,
  ]);

  useEffect(() => {
    const navigateToTimer = () => {
      if (window.location.pathname === "/timer") return;
      window.history.pushState({}, "", "/timer");
      window.dispatchEvent(new PopStateEvent("popstate"));
    };

    const applyNotificationAction = (action, ownerId) => {
      if (ownerId && ownerId !== timerOwnerIdRef.current) return;
      setNotificationActionSequence((sequence) => sequence + 1);

      if (action === "open" || action === "save") {
        navigateToTimer();
      }

      if (action === "pause") {
        if (timerModeRef.current === "simple") pauseSimpleTimer();
        else pausePomodoro();
      } else if (action === "resume") {
        if (timerModeRef.current === "simple") void startSimpleTimer();
        else void startPomodoro();
      } else if (action === "save") {
        if (timerModeRef.current === "simple") void stopSimpleTimer();
      } else if (action === "reset") {
        if (timerModeRef.current === "simple") resetSimpleTimer();
        else resetPomodoro();
      }
    };

    const handleServiceWorkerMessage = (event) => {
      if (event.data?.type !== "GATE_TIMER_NOTIFICATION_ACTION") return;
      applyNotificationAction(event.data.action, event.data.ownerId);
    };

    navigator.serviceWorker?.addEventListener("message", handleServiceWorkerMessage);

    const pendingLaunch = notificationLaunchActionRef.current;
    if (pendingLaunch && !restoring) {
      notificationLaunchActionRef.current = null;
      const cleanUrl = `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState({}, "", cleanUrl);
      applyNotificationAction(pendingLaunch.action, pendingLaunch.ownerId);
    }

    return () => {
      navigator.serviceWorker?.removeEventListener("message", handleServiceWorkerMessage);
    };
  }, [
    pausePomodoro,
    pauseSimpleTimer,
    resetPomodoro,
    resetSimpleTimer,
    restoring,
    startPomodoro,
    startSimpleTimer,
    stopSimpleTimer,
    setNotificationActionSequence,
  ]);

  useEffect(() => {
    if (!simpleRunning && !pomodoroRunning) {
      return;
    }

    heartbeatActiveStudy();

    const handleVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        heartbeatActiveStudy();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    const heartbeatInterval = window.setInterval(() => {
      heartbeatActiveStudy();
    }, 8000);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(heartbeatInterval);
    };
  }, [heartbeatActiveStudy, pomodoroRunning, simpleRunning]);

  /*
  ====================================================
  PERSIST TO LOCAL STORAGE
  ====================================================

  Runs on every relevant state change (several times a
  second while a timer is running), so a hard refresh
  always has a fresh snapshot to hydrate from above.
  ====================================================
  */

  useEffect(() => {
    if (!userId) {
      return;
    }

    persistTimer({
      userId,
      ownerId: timerOwnerIdRef.current,
      timerMode,
      selectedSubject,
      selectedTopic,
      simpleSeconds,
      simpleRunning,
      pomodoroMode,
      pomodoroSeconds,
      pomodoroRunning,
      completedPomodoros,
      simpleBase: simpleBaseRef.current,
      simpleStartedAt: simpleStartedAtRef.current,
      simpleSessionStartedAt: simpleSessionStartedAtRef.current,
      simplePausedAt,
      pomodoroEndAt: pomodoroEndAtRef.current,
      pomodoroSessionStartedAt: pomodoroSessionStartedAtRef.current,
      pomodoroPausedAt,
    });
  }, [
    completedPomodoros,
    pomodoroMode,
    pomodoroRunning,
    pomodoroSeconds,
    selectedSubject,
    selectedTopic,
    simpleRunning,
    simplePausedAt,
    simpleSeconds,
    timerMode,
    userId,
    pomodoroPausedAt,
  ]);

  /*
  ====================================================
  RUN A PENDING POMODORO COMPLETION
  ====================================================

  If the pomodoro countdown fully elapsed while the
  tab was closed/refreshed, run the normal completion
  flow (sound, save session, advance to break) once,
  right after mount.
  ====================================================
  */

  useEffect(() => {
    if (init.simple.autoResetExceeded && userId && isAuthenticated) {
      void stopActiveStudy({ save: false });
    }
    // Intentionally only runs once when auth/init completes on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, userId]);

  useEffect(() => {
    if (init.pomodoro.completedImmediately) {
      completePomodoroRef.current();
    }
    // Intentionally only runs once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
  ====================================================
  KEEP THE DEFAULT POMODORO DURATION IN SYNC
  ====================================================

  Pomodoro settings can finish loading from local
  storage/IndexedDB slightly after this provider
  mounts. If the user doesn't have an in-progress or
  paused pomodoro saved (init.saved.pomodoroSeconds),
  keep the idle countdown matched to whatever the
  settings turn out to be, instead of freezing on
  whatever the default was at first render.
  ====================================================
  */

  useEffect(() => {
    if (pomodoroRunningRef.current) {
      return;
    }

    if (pomodoroModeRef.current !== "study") {
      return;
    }

    if (init.saved?.pomodoroSeconds != null) {
      return;
    }

    setPomodoroSeconds(pomodoroSettings.study * 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pomodoroSettings.study]);

  /*
  ====================================================
  RECONCILE WITH THE SERVER (BACKGROUND)
  ====================================================

  The state above is already correct the instant the
  app mounts, computed from local storage. This effect
  only reconciles with the server afterwards - it never
  blocks or resets the UI, and any failure here just
  means we keep counting locally and retry via the
  heartbeat loop.
  ====================================================
  */

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      setRestoring(false);
      return;
    }

    if (restoredRef.current) {
      return;
    }

    restoredRef.current = true;

    async function reconcileWithServer() {
      const reconcileEpoch = timerEpochRef.current;
      const restoringCapTimer = window.setTimeout(() => {
        setRestoring(false);
      }, 3500);
      try {
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          setRestoring(false);
          return;
        }

        const pendingStop = getPendingServerStop(
          userId,
          timerOwnerIdRef.current
        );

        if (pendingStop) {
          setRestoring(false);
          // A reset or stop occurred right before page reload; ensure the server
          // clears any stale active timer instead of reviving it.
          await stopActiveStudy({ save: false });
          if (timerEpochRef.current !== reconcileEpoch) {
            return;
          }
          clearPendingServerStop();
          return;
        }

        const result = await activeStudyRequest(
          "/sessions/active",
          {},
          "GET",
          { timeout: 5000 }
        );
        setRestoring(false);

        if (timerEpochRef.current !== reconcileEpoch) {
          return;
        }

        if (!result.ok) {
          // Server unreachable right now (cold start,
          // briefly offline, etc). Trust what we already
          // restored locally and try to register it with
          // the server in the background.
          if (simpleRunningRef.current && !simpleStartInFlightRef.current) {
            const retry = await startActiveSimpleStudy();
            if (!retry.ok && timerEpochRef.current === reconcileEpoch) {
              setSimpleRunning(false);
            }
          } else if (
            pomodoroRunningRef.current &&
            pomodoroModeRef.current === "study"
          ) {
            const retry = await startActivePomodoroStudy();
            if (!retry.ok && timerEpochRef.current === reconcileEpoch) {
              setPomodoroRunning(false);
            }
          }

          return;
        }

        // A manual Start/Reset click may have occurred while this initial GET
        // was in flight. Let that newer action win.
        if (
          simpleStartInFlightRef.current ||
          timerEpochRef.current !== reconcileEpoch
        ) {
          return;
        }

        const activeStudy = result.data?.activeStudy;

        if (result.data?.autoResetReason === "MAX_SESSION_DURATION_EXCEEDED") {
          autoResetExceededTimerRef.current?.(false);
          setRestoring(false);
          return;
        }

        if (activeStudy && activeStudy.ownerId && activeStudy.ownerId !== timerOwnerIdRef.current) {
          const elapsed = Number(activeStudy.elapsedSeconds ?? activeStudy.accumulatedSeconds ?? 0) || 0;
          if (elapsed > MAX_SESSION_SECONDS) {
            autoResetExceededTimerRef.current?.(false);
            setRestoring(false);
            return;
          }
          const normalized = withSyncTimestamp({ ...activeStudy, elapsedSeconds: elapsed });
          setRemoteActiveStudy(normalized);
          setTimerConflict({
            mode: normalized.type === "Pomodoro" ? "pomodoro" : "simple",
            activeStudy: normalized,
          });
          setTimerNotificationActive(false);
          updateMediaSessionState({ active: false });
          void closeTimerNotification(timerOwnerIdRef.current);
          simpleRunningRef.current = false;
          pomodoroRunningRef.current = false;
          setSimpleRunning(false);
          setPomodoroRunning(false);
          simpleStartedAtRef.current = null;
          simpleSessionStartedAtRef.current = null;
          simpleBaseRef.current = 0;
          setSimpleSeconds(0);
          setSimplePausedAt(null);
          pomodoroEndAtRef.current = null;
          pomodoroSessionStartedAtRef.current = null;
          setPomodoroPausedAt(null);
          persistSnapshotNow({
            simpleRunning: false,
            simpleSeconds: 0,
            simpleBase: 0,
            simpleStartedAt: null,
            simpleSessionStartedAt: null,
            simplePausedAt: null,
            pomodoroRunning: false,
            pomodoroEndAt: null,
            pomodoroSessionStartedAt: null,
            pomodoroPausedAt: null,
          });
          setRestoring(false);
          return;
        }

        if (activeStudy) {
          setRemoteActiveStudy(null);
          const elapsed =
            Number(
              activeStudy.elapsedSeconds ??
                activeStudy.accumulatedSeconds ??
                0
            ) || 0;

          if (elapsed > MAX_SESSION_SECONDS) {
            autoResetExceededTimerRef.current?.(true);
            setRestoring(false);
            return;
          }

          setSelectedSubject(
            activeStudy.subject === "No subject"
              ? ""
              : activeStudy.subject || ""
          );
          setSelectedTopic(
            activeStudy.topic === "No topic"
              ? ""
              : activeStudy.topic || ""
          );

          const serverStartedAtMs = activeStudy.startedAt
            ? new Date(activeStudy.startedAt).getTime()
            : Date.now();
          const serverPausedAtMs = activeStudy.pausedAt
            ? new Date(activeStudy.pausedAt).getTime()
            : Date.now();

          if (activeStudy.type === "Pomodoro") {
            setTimerMode("pomodoro");
            setPomodoroMode("study");
            pomodoroSessionStartedAtRef.current = serverStartedAtMs;

            const remaining = Math.max(
              0,
              pomodoroSettings.study * 60 - elapsed
            );

            setPomodoroSeconds(remaining);

            if (activeStudy.isRunning && remaining > 0) {
              pomodoroEndAtRef.current =
                Date.now() + remaining * 1000;
              setPomodoroPausedAt(null);
              setPomodoroRunning(true);
              setTimerNotificationActive(true);
            } else {
              pomodoroEndAtRef.current = null;
              setPomodoroPausedAt(serverPausedAtMs);
              setPomodoroRunning(false);
              setTimerNotificationActive(remaining > 0);

              if (remaining <= 0) {
                completePomodoroRef.current();
              }
            }
          } else {
            setTimerMode("simple");
            simpleBaseRef.current = elapsed;
            simpleSessionStartedAtRef.current = serverStartedAtMs;
            setSimpleSeconds(elapsed);

            if (activeStudy.isRunning) {
              simpleStartedAtRef.current = Date.now();
              setSimplePausedAt(null);
              setSimpleRunning(true);
              setTimerNotificationActive(true);
            } else {
              simpleStartedAtRef.current = null;
              setSimplePausedAt(serverPausedAtMs);
              setSimpleRunning(false);
              setTimerNotificationActive(elapsed > 0);
            }
          }

          return;
        }

        // The server has no active session. If we
        // restored a running timer purely from local
        // storage, recreate it server-side now so it
        // isn't lost on the next refresh.
        if (simpleRunningRef.current && !simpleStartInFlightRef.current) {
          const retry = await startActiveSimpleStudy();
          if (!retry.ok && timerEpochRef.current === reconcileEpoch) {
            setSimpleRunning(false);
          }
        } else if (
          pomodoroRunningRef.current &&
          pomodoroModeRef.current === "study"
        ) {
          const retry = await startActivePomodoroStudy();
          if (!retry.ok && timerEpochRef.current === reconcileEpoch) {
            setPomodoroRunning(false);
          }
        }
      } finally {
        window.clearTimeout(restoringCapTimer);
        setRestoring(false);
      }
    }

    reconcileWithServer();
  }, [
    activeStudyRequest,
    isAuthenticated,
    persistSnapshotNow,
    pomodoroSettings.study,
    startActivePomodoroStudy,
    startActiveSimpleStudy,
    stopActiveStudy,
    userId,
  ]);

  useEffect(() => {
    if (userId) {
      return;
    }

    timerEpochRef.current += 1;
    restoredRef.current = false;
    clearPendingServerStop();
    setTimerConflict(null);
    setRemoteActiveStudy(null);
    setOwnershipLostNotice(null);
    setTimerNotificationActive(false);
    updateMediaSessionState({ active: false });
    void closeTimerNotification(timerOwnerIdRef.current);
    setSimpleRunning(false);
    setSimplePausedAt(null);
    setPomodoroRunning(false);
    setPomodoroPausedAt(null);
    simpleStartedAtRef.current = null;
    simpleSessionStartedAtRef.current = null;
    pomodoroEndAtRef.current = null;
    pomodoroSessionStartedAtRef.current = null;
    simpleBaseRef.current = 0;
    setSimpleSeconds(0);
    setPomodoroMode("study");
    setPomodoroSeconds(pomodoroSettings.study * 60);
    setCompletedPomodoros(0);
  }, [pomodoroSettings.study, userId]);

  const displaySeconds =
    timerMode === "simple" ? simpleSeconds : pomodoroSeconds;

  const isRunning = simpleRunning || pomodoroRunning;

  const controlValue = useMemo(
    () => ({
      timerMode,
      changeTimerMode,
      selectedSubject,
      selectedTopic,
      handleSubjectChange,
      setSelectedTopic,
      simpleRunning,
      startSimpleTimer,
      pauseSimpleTimer,
      stopSimpleTimer,
      resetSimpleTimer,
      pomodoroMode,
      pomodoroRunning,
      completedPomodoros,
      startPomodoro,
      pausePomodoro,
      resetPomodoro,
      skipPomodoro,
      restoring,
      isRunning,
      timerConflict,
      remoteActiveStudy,
      openTimerConflict,
      takeOverTimer,
      dismissTimerConflict,
      ownershipLostNotice,
      dismissOwnershipLostNotice,
      autoResetNotice,
      dismissAutoResetNotice,
    }),
    [
      autoResetNotice,
      changeTimerMode,
      completedPomodoros,
      dismissAutoResetNotice,
      dismissOwnershipLostNotice,
      dismissTimerConflict,
      handleSubjectChange,
      isRunning,
      openTimerConflict,
      ownershipLostNotice,
      pausePomodoro,
      pauseSimpleTimer,
      pomodoroMode,
      pomodoroRunning,
      remoteActiveStudy,
      resetPomodoro,
      resetSimpleTimer,
      restoring,
      takeOverTimer,
      timerConflict,
      selectedSubject,
      selectedTopic,
      simpleRunning,
      skipPomodoro,
      startPomodoro,
      startSimpleTimer,
      stopSimpleTimer,
      timerMode,
    ]
  );

  const tickValue = useMemo(
    () => ({
      simpleSeconds,
      pomodoroSeconds,
      displaySeconds,
    }),
    [displaySeconds, pomodoroSeconds, simpleSeconds]
  );

  const value = useMemo(
    () => ({
      ...controlValue,
      ...tickValue,
    }),
    [controlValue, tickValue]
  );

  return (
    <TimerControlContext.Provider value={controlValue}>
      <TimerTickContext.Provider value={tickValue}>
        <TimerContext.Provider value={value}>
          {children}
        </TimerContext.Provider>
      </TimerTickContext.Provider>
    </TimerControlContext.Provider>
  );
}

export function useTimerControls() {
  const context = useContext(TimerControlContext);

  if (!context) {
    throw new Error("useTimerControls must be used inside TimerProvider");
  }

  return context;
}

export function useTimerTick() {
  const context = useContext(TimerTickContext);

  if (!context) {
    throw new Error("useTimerTick must be used inside TimerProvider");
  }

  return context;
}

export function useTimer() {
  const context = useContext(TimerContext);

  if (!context) {
    throw new Error("useTimer must be used inside TimerProvider");
  }

  return context;
}
