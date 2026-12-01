import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { openDB } from "idb";
import { useAuth } from "./AuthContext";

export const StudyContext = createContext(null);

const DB_NAME = "gate-cse-tracker";
const DB_VERSION = 2;
const SESSION_MERGE_GAP_MS = 5 * 60 * 1000;

const STORES = {
  sessions: "sessions",
  pendingSessions: "pendingSessions",
  completedTopics: "completedTopics",
  pendingTopics: "pendingTopics",
  settings: "settings",
  pendingSettings: "pendingSettings",
};

let dbPromise = null;

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORES.sessions)) {
          const store = db.createObjectStore(STORES.sessions, {
            keyPath: "id",
          });

          store.createIndex("userId", "userId");
          store.createIndex("createdAt", "createdAt");
        }

        if (!db.objectStoreNames.contains(STORES.pendingSessions)) {
          const store = db.createObjectStore(STORES.pendingSessions, {
            keyPath: "clientId",
          });

          store.createIndex("userId", "userId");
        }

        if (!db.objectStoreNames.contains(STORES.completedTopics)) {
          const store = db.createObjectStore(STORES.completedTopics, {
            keyPath: "key",
          });

          store.createIndex("userId", "userId");
        }

        if (!db.objectStoreNames.contains(STORES.pendingTopics)) {
          const store = db.createObjectStore(STORES.pendingTopics, {
            keyPath: "key",
          });

          store.createIndex("userId", "userId");
        }

        if (!db.objectStoreNames.contains(STORES.settings)) {
          const store = db.createObjectStore(STORES.settings, {
            keyPath: "key",
          });

          store.createIndex("userId", "userId");
        }

        if (!db.objectStoreNames.contains(STORES.pendingSettings)) {
          const store = db.createObjectStore(STORES.pendingSettings, {
            keyPath: "key",
          });

          store.createIndex("userId", "userId");
        }
      },
    }).catch((error) => {
      dbPromise = null;
      throw error;
    });
  }

  return dbPromise;
}

async function putManyInStore(db, storeName, items) {
  if (!items.length) return;
  const tx = db.transaction(storeName, "readwrite");
  await Promise.all([
    ...items.map((item) => tx.store.put(item)),
    tx.done,
  ]);
}

async function deleteManyInStore(db, storeName, keys) {
  if (!keys.length) return;
  const tx = db.transaction(storeName, "readwrite");
  await Promise.all([
    ...keys.map((key) => tx.store.delete(key)),
    tx.done,
  ]);
}

function createClientId() {
  if (crypto?.randomUUID) {
    return crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}`;
}

function topicKey(userId, subject, unit, topic) {
  return `${userId}::${subject}::${unit}::${topic}`;
}

function settingsKey(userId) {
  return `pomodoro::${userId}`;
}

function normalizeSession(session, userId) {
  return {
    ...session,
    userId,
    duration: Number(session.duration) || 0,
  };
}

export function StudyProvider({ children }) {
  const {
    user,
    isAuthenticated,
    authFetch,
  } = useAuth();

  const userId = user?.id || null;

  const [sessions, setSessions] = useState([]);
  const [completedTopics, setCompletedTopics] = useState([]);
  const [pomodoroSettings, setPomodoroSettings] = useState({
    study: 25,
    shortBreak: 5,
    longBreak: 15,
    sessionsBeforeLongBreak: 4,
  });

  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined"
      ? navigator.onLine
      : true
  );

  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const pomodoroSettingsRef = useRef(pomodoroSettings);
  pomodoroSettingsRef.current = pomodoroSettings;
  const syncPromiseRef = useRef(null);
  const refreshPromiseRef = useRef(null);

  /*
   * ----------------------------------------------------
   * LOAD LOCAL DATA
   * ----------------------------------------------------
   */

  const loadLocalData = useCallback(async () => {
    if (!userId) {
      setSessions([]);
      setCompletedTopics([]);
      setPomodoroSettings({
        study: 25,
        shortBreak: 5,
        longBreak: 15,
        sessionsBeforeLongBreak: 4,
      });

      return;
    }

    const db = await getDB();

    const [
      localSessions,
      localTopics,
      localSettings,
    ] = await Promise.all([
      db.getAllFromIndex(
        STORES.sessions,
        "userId",
        userId
      ),

      db.getAllFromIndex(
        STORES.completedTopics,
        "userId",
        userId
      ),

      db.get(
        STORES.settings,
        settingsKey(userId)
      ),
    ]);

    setSessions(
      localSessions.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() -
          new Date(a.createdAt).getTime()
      )
    );

    setCompletedTopics(localTopics);

    if (localSettings) {
      setPomodoroSettings({
        study: localSettings.study,
        shortBreak: localSettings.shortBreak,
        longBreak: localSettings.longBreak,
        sessionsBeforeLongBreak:
          localSettings.sessionsBeforeLongBreak,
      });
    }
  }, [userId]);

  /*
   * ----------------------------------------------------
   * ONLINE / OFFLINE
   * ----------------------------------------------------
   */

  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
    }

    function handleOffline() {
      setIsOnline(false);
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener(
        "online",
        handleOnline
      );

      window.removeEventListener(
        "offline",
        handleOffline
      );
    };
  }, []);

  /*
   * ----------------------------------------------------
   * SAVE SESSION LOCALLY
   * ----------------------------------------------------
   */

  const saveSessionLocally = useCallback(
    async (session) => {
      const db = await getDB();

      await db.put(
        STORES.sessions,
        session
      );

      await db.put(
        STORES.pendingSessions,
        session
      );
    },
    []
  );

  /*
   * ----------------------------------------------------
   * SYNC STUDY SESSIONS
   * ----------------------------------------------------
   */

  const syncPendingSessions = useCallback(async () => {
    if (!userId || !isAuthenticated || !navigator.onLine) {
      return;
    }

    const db = await getDB();

    const pending = await db.getAllFromIndex(
      STORES.pendingSessions,
      "userId",
      userId
    );

    if (!pending.length) {
      return;
    }

    setIsSyncing(true);

    try {
      for (const session of pending) {
        try {
          const response = await authFetch(
            "/sessions",
            {
              method: "POST",
              body: JSON.stringify({
                clientId: session.clientId,
                subject: session.subject,
                topic: session.topic,
                duration: session.duration,
                type: session.type,
                startedAt:
                  session.startedAt || null,
                completedAt:
                  session.completedAt || null,
              }),
            }
          );

          if (!response.ok) {
            continue;
          }

          const result = await response.json();

          const serverSession =
            result.session || result.data;

          if (serverSession) {
            await db.delete(
              STORES.sessions,
              session.id
            );

            await db.put(
              STORES.sessions,
              normalizeSession(
                serverSession,
                userId
              )
            );
          }

          await db.delete(
            STORES.pendingSessions,
            session.clientId
          );
        } catch (error) {
          console.error(
            "Session sync failed:",
            error
          );
        }
      }

      const updatedSessions =
        await db.getAllFromIndex(
          STORES.sessions,
          "userId",
          userId
        );

      setSessions(
        updatedSessions.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() -
            new Date(a.createdAt).getTime()
        )
      );
    } finally {
      setIsSyncing(false);
    }
  }, [
    userId,
    isAuthenticated,
    authFetch,
  ]);

  /*
   * ----------------------------------------------------
   * SAVE TOPIC LOCALLY
   * ----------------------------------------------------
   */

  const saveTopicLocally = useCallback(
    async (topic) => {
      if (!userId) return;

      const key = topicKey(
        userId,
        topic.subject,
        topic.unit,
        topic.topic
      );

      const record = {
        key,
        userId,
        subject: topic.subject,
        unit: topic.unit,
        topic: topic.topic,
        completed: Boolean(topic.completed),
        completedAt:
          topic.completed
            ? topic.completedAt ||
              new Date().toISOString()
            : null,
        updatedAt: new Date().toISOString(),
      };

      const db = await getDB();

      await db.put(
        STORES.completedTopics,
        record
      );

      await db.put(
        STORES.pendingTopics,
        record
      );

      return record;
    },
    [userId]
  );

  /*
   * ----------------------------------------------------
   * SYNC TOPICS
   * ----------------------------------------------------
   */

  const syncPendingTopics = useCallback(async () => {
    if (!userId || !isAuthenticated || !navigator.onLine) {
      return;
    }

    const db = await getDB();

    const pending = await db.getAllFromIndex(
      STORES.pendingTopics,
      "userId",
      userId
    );

    if (!pending.length) {
      return;
    }

    setIsSyncing(true);

    try {
      if (pending.length > 1) {
        try {
          const response = await authFetch(
            "/study/topics/bulk",
            {
              method: "POST",
              body: JSON.stringify({
                topics: pending.map((topic) => ({
                  subject: topic.subject,
                  unit: topic.unit,
                  topic: topic.topic,
                  completed: topic.completed,
                  completedAt: topic.completedAt || null,
                })),
              }),
            }
          );

          if (response.ok) {
            await deleteManyInStore(
              db,
              STORES.pendingTopics,
              pending.map((topic) => topic.key)
            );
            return;
          }
        } catch (error) {
          console.error("Bulk topic sync failed, falling back:", error);
        }
      }

      for (const topic of pending) {
        try {
          const response = await authFetch(
            "/study/topics",
            {
              method: "POST",
              body: JSON.stringify({
                subject: topic.subject,
                unit: topic.unit,
                topic: topic.topic,
                completed: topic.completed,
                completedAt:
                  topic.completedAt || null,
              }),
            }
          );

          if (!response.ok) {
            continue;
          }

          await db.delete(
            STORES.pendingTopics,
            topic.key
          );
        } catch (error) {
          console.error(
            "Topic sync failed:",
            error
          );
        }
      }
    } finally {
      setIsSyncing(false);
    }
  }, [
    userId,
    isAuthenticated,
    authFetch,
  ]);

  /*
   * ----------------------------------------------------
   * SYNC POMODORO SETTINGS
   * ----------------------------------------------------
   */

  const syncPendingSettings = useCallback(async () => {
    if (!userId || !isAuthenticated || !navigator.onLine) {
      return;
    }

    const db = await getDB();

    const key = settingsKey(userId);

    const pending = await db.get(
      STORES.pendingSettings,
      key
    );

    if (!pending) {
      return;
    }

    setIsSyncing(true);

    try {
      const response = await authFetch(
        "/study/pomodoro",
        {
          method: "PUT",
          body: JSON.stringify({
            study: pending.study,
            shortBreak: pending.shortBreak,
            longBreak: pending.longBreak,
            sessionsBeforeLongBreak:
              pending.sessionsBeforeLongBreak,
          }),
        }
      );

      if (response.ok) {
        await db.delete(
          STORES.pendingSettings,
          key
        );
      }
    } catch (error) {
      console.error(
        "Pomodoro settings sync failed:",
        error
      );
    } finally {
      setIsSyncing(false);
    }
  }, [
    userId,
    isAuthenticated,
    authFetch,
  ]);

  /*
   * ----------------------------------------------------
   * FULL SYNC
   * ----------------------------------------------------
   */

  const syncAll = useCallback(async () => {
    if (!userId || !isAuthenticated || !navigator.onLine) {
      return;
    }

    if (syncPromiseRef.current) {
      return syncPromiseRef.current;
    }

    const promise = (async () => {
      await syncPendingSessions();
      await syncPendingTopics();
      await syncPendingSettings();
    })().finally(() => {
      if (syncPromiseRef.current === promise) {
        syncPromiseRef.current = null;
      }
    });

    syncPromiseRef.current = promise;
    return promise;
  }, [
    userId,
    isAuthenticated,
    syncPendingSessions,
    syncPendingTopics,
    syncPendingSettings,
  ]);

  /*
   * ----------------------------------------------------
   * REFRESH FROM SERVER
   * ----------------------------------------------------
   */

  const refreshFromServer = useCallback(async () => {
    if (!userId || !isAuthenticated || !navigator.onLine) {
      return;
    }

    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    const promise = (async () => {
      try {
        /*
         * First upload offline changes.
         */
        await syncAll();

        const [
          sessionsResponse,
          topicsResponse,
          settingsResponse,
        ] = await Promise.all([
          authFetch("/sessions"),
          authFetch("/study/topics"),
          authFetch("/study/pomodoro"),
        ]);

        const db = await getDB();

        /*
         * ---------------- SESSIONS ----------------
         */

        if (sessionsResponse.ok) {
          const result =
            await sessionsResponse.json();

          const serverSessions =
            result.sessions || result.data || [];

          const normalizedServerSessions = serverSessions.map((session) =>
            normalizeSession(session, userId)
          );

          await putManyInStore(db, STORES.sessions, normalizedServerSessions);

          const stillPending =
            await db.getAllFromIndex(
              STORES.pendingSessions,
              "userId",
              userId
            );

          const serverClientIds = new Set(
            serverSessions
              .map((session) => session.clientId)
              .filter(Boolean)
          );

          const unsyncedSessions = stillPending
            .filter(
              (session) =>
                !serverClientIds.has(session.clientId)
            )
            .map((session) =>
              normalizeSession(session, userId)
            );

          setSessions(
            [
              ...unsyncedSessions,
              ...normalizedServerSessions,
            ].sort(
              (a, b) =>
                new Date(b.createdAt).getTime() -
                new Date(a.createdAt).getTime()
            )
          );
        }

        /*
         * ---------------- TOPICS ----------------
         */

        if (topicsResponse.ok) {
          const result =
            await topicsResponse.json();

          const serverTopics =
            result.topics || result.data || [];

          const normalizedTopics = serverTopics.map((topic) => ({
            ...topic,
            userId,
            key: topicKey(
              userId,
              topic.subject,
              topic.unit,
              topic.topic
            ),
          }));

          await putManyInStore(db, STORES.completedTopics, normalizedTopics);
          setCompletedTopics(normalizedTopics);
        }

        /*
         * ---------------- POMODORO ----------------
         */

        if (settingsResponse.ok) {
          const result =
            await settingsResponse.json();

          const serverSettings =
            result.settings || result.data;

          if (serverSettings) {
            const settings = {
              study: serverSettings.study,
              shortBreak:
                serverSettings.shortBreak,
              longBreak:
                serverSettings.longBreak,
              sessionsBeforeLongBreak:
                serverSettings.sessionsBeforeLongBreak,
            };

            setPomodoroSettings(settings);

            await db.put(
              STORES.settings,
              {
                key: settingsKey(userId),
                userId,
                ...settings,
              }
            );
          }
        }
      } catch (error) {
        console.error(
          "Server refresh failed:",
          error
        );
      }
    })().finally(() => {
      if (refreshPromiseRef.current === promise) {
        refreshPromiseRef.current = null;
      }
    });

    refreshPromiseRef.current = promise;
    return promise;
  }, [
    userId,
    isAuthenticated,
    authFetch,
    syncAll,
  ]);

  /*
   * ----------------------------------------------------
   * LOAD WHEN USER CHANGES
   * ----------------------------------------------------
   */

  useEffect(() => {
    if (!userId) {
      setSessions([]);
      setCompletedTopics([]);

      setPomodoroSettings({
        study: 25,
        shortBreak: 5,
        longBreak: 15,
        sessionsBeforeLongBreak: 4,
      });

      return;
    }

    loadLocalData();

    if (navigator.onLine) {
      refreshFromServer();
    }
  }, [
    userId,
    loadLocalData,
    refreshFromServer,
  ]);

  /*
   * ----------------------------------------------------
   * AUTOMATIC ONLINE SYNC
   * ----------------------------------------------------
   */

  useEffect(() => {
    if (!userId || !isAuthenticated) {
      return;
    }

    const handleOnline = () => {
      syncAll();
      refreshFromServer();
    };

    window.addEventListener(
      "online",
      handleOnline
    );

    return () => {
      window.removeEventListener(
        "online",
        handleOnline
      );
    };
  }, [
    userId,
    isAuthenticated,
    syncAll,
    refreshFromServer,
  ]);

  /*
   * ----------------------------------------------------
   * ADD STUDY SESSION
   * ----------------------------------------------------
   */

  const addSession = useCallback(
    async (
      duration,
      type,
      subject = "No subject",
      topic = "No topic",
      startedAt = null,
      clientId = createClientId()
    ) => {
      if (!userId) {
        return null;
      }

      const now = new Date().toISOString();
      const sessionStartedAt = startedAt || now;
      const durationSeconds = Math.max(0, Math.round(Number(duration) || 0));

      if (durationSeconds <= 0) {
        return null;
      }

      const previousSession = [...sessionsRef.current]
        .filter((item) => item?.userId === userId && item?.completedAt)
        .sort(
          (a, b) =>
            new Date(b.completedAt).getTime() -
            new Date(a.completedAt).getTime()
        )[0];

      const previousCompletedAt = previousSession
        ? new Date(previousSession.completedAt).getTime()
        : NaN;
      const sessionStartedMs = new Date(sessionStartedAt).getTime();

      const shouldMerge =
        previousSession &&
        Number.isFinite(previousCompletedAt) &&
        Number.isFinite(sessionStartedMs) &&
        sessionStartedMs >= previousCompletedAt &&
        sessionStartedMs - previousCompletedAt < SESSION_MERGE_GAP_MS;

      let sessionToSave;

      if (shouldMerge) {
        sessionToSave = {
          ...previousSession,
          duration:
            Number(previousSession.duration || 0) +
            durationSeconds,
          completedAt: now,
        };

        setSessions((previous) =>
          previous.map((item) =>
            item.id === previousSession.id
              ? sessionToSave
              : item
          )
        );
      } else {
        sessionToSave = {
          id: `local-${clientId}`,
          clientId,
          userId,
          subject,
          topic,
          duration: durationSeconds,
          type,
          startedAt: sessionStartedAt,
          completedAt: now,
          createdAt: now,
        };

        setSessions((previous) => [sessionToSave, ...previous]);
      }

      // React state updates are synchronous for this event, but persist only
      // after the merged/new record has been determined.
      if (sessionToSave) {
        await saveSessionLocally(sessionToSave);
      }

      if (navigator.onLine) {
        syncPendingSessions();
      }

      return sessionToSave;
    },
    [
      userId,
      saveSessionLocally,
      syncPendingSessions,
    ]
  );

  /*
   * ----------------------------------------------------
   * DELETE ONE SESSION
   * ----------------------------------------------------
   */

  const deleteSession = useCallback(
    async (sessionId) => {
      if (!userId) return;

      const db = await getDB();

      const session =
        await db.get(
          STORES.sessions,
          sessionId
        );

      if (!session || session.userId !== userId) {
        return;
      }

      /*
       * Pending local session
       */
      if (
        session.clientId &&
        session.id.startsWith("local-")
      ) {
        await db.delete(
          STORES.pendingSessions,
          session.clientId
        );

        await db.delete(
          STORES.sessions,
          sessionId
        );

        setSessions((previous) =>
          previous.filter(
            (item) => item.id !== sessionId
          )
        );

        return;
      }

      /*
       * Already stored on server
       */
      if (navigator.onLine) {
        try {
          const response = await authFetch(
            `/sessions/${sessionId}`,
            {
              method: "DELETE",
            }
          );

          if (!response.ok) {
            throw new Error(
              "Server deletion failed"
            );
          }

          await db.delete(
            STORES.sessions,
            sessionId
          );

          setSessions((previous) =>
            previous.filter(
              (item) => item.id !== sessionId
            )
          );
        } catch (error) {
          console.error(
            "Delete session failed:",
            error
          );
        }
      }
    },
    [
      userId,
      authFetch,
    ]
  );

  /*
   * ----------------------------------------------------
   * CLEAR ALL SESSIONS
   * ----------------------------------------------------
   */

  const clearSessions = useCallback(async () => {
    if (!userId) return;

    const db = await getDB();

    if (navigator.onLine) {
      try {
        const response = await authFetch(
          "/sessions",
          {
            method: "DELETE",
          }
        );

        if (!response.ok) {
          throw new Error(
            "Failed to clear server sessions"
          );
        }
      } catch (error) {
        console.error(
          "Clear sessions failed:",
          error
        );

        return;
      }
    }

    const userSessions =
      await db.getAllFromIndex(
        STORES.sessions,
        "userId",
        userId
      );

    await deleteManyInStore(
      db,
      STORES.sessions,
      userSessions.map((session) => session.id)
    );

    const pending =
      await db.getAllFromIndex(
        STORES.pendingSessions,
        "userId",
        userId
      );

    await deleteManyInStore(
      db,
      STORES.pendingSessions,
      pending.map((session) => session.clientId)
    );

    setSessions([]);
  }, [
    userId,
    authFetch,
  ]);

  /*
   * ----------------------------------------------------
   * TOGGLE TOPIC
   * ----------------------------------------------------
   */

  const toggleTopic = useCallback(
    async (
      subject,
      unit,
      topic,
      completed
    ) => {
      if (!userId) return;

      const record =
        await saveTopicLocally({
          subject,
          unit,
          topic,
          completed,
          completedAt: completed
            ? new Date().toISOString()
            : null,
        });

      setCompletedTopics((previous) => {
        const filtered = previous.filter(
          (item) =>
            !(
              item.subject === subject &&
              item.unit === unit &&
              item.topic === topic
            )
        );

        return [...filtered, record];
      });

      if (navigator.onLine) {
        syncPendingTopics();
      }
    },
    [
      userId,
      saveTopicLocally,
      syncPendingTopics,
    ]
  );

  /*
   * ----------------------------------------------------
   * MARK ALL TOPICS IN SUBJECT
   * ----------------------------------------------------
   */

  const saveTopicsBatchLocally = useCallback(
    async (topics, completed) => {
      if (!userId || !topics.length) return;
      const now = new Date().toISOString();
      const records = topics.map((item) => ({
        key: topicKey(userId, item.subject || item.subjectName || "", item.unit, item.topic),
        userId,
        subject: item.subject,
        unit: item.unit,
        topic: item.topic,
        completed: Boolean(completed),
        completedAt: completed ? now : null,
        updatedAt: now,
      }));
      const db = await getDB();
      await Promise.all([
        putManyInStore(db, STORES.completedTopics, records),
        putManyInStore(db, STORES.pendingTopics, records),
      ]);
      return records;
    },
    [userId]
  );

  const markAllSubject = useCallback(
    async (subject, topics) => {
      if (!userId) return;

      await saveTopicsBatchLocally(
        topics.map((item) => ({ ...item, subject })),
        true
      );

      await loadLocalData();

      if (navigator.onLine) {
        await syncPendingTopics();
      }
    },
    [
      userId,
      saveTopicsBatchLocally,
      loadLocalData,
      syncPendingTopics,
    ]
  );

  /*
   * ----------------------------------------------------
   * CLEAR SUBJECT
   * ----------------------------------------------------
   */

  const clearSubject = useCallback(
    async (subject, topics) => {
      if (!userId) return;

      await saveTopicsBatchLocally(
        topics.map((item) => ({ ...item, subject })),
        false
      );

      await loadLocalData();

      if (navigator.onLine) {
        await syncPendingTopics();
      }
    },
    [
      userId,
      saveTopicsBatchLocally,
      loadLocalData,
      syncPendingTopics,
    ]
  );

  /*
   * ----------------------------------------------------
   * UPDATE POMODORO SETTINGS
   * ----------------------------------------------------
   */

  const updatePomodoroSettings =
    useCallback(
      async (settings) => {
        if (!userId) return;

        const currentSettings = pomodoroSettingsRef.current;

        const cleanSettings = {
          study: Number(
            settings.study ??
              currentSettings.study
          ),
          shortBreak: Number(
            settings.shortBreak ??
              currentSettings.shortBreak
          ),
          longBreak: Number(
            settings.longBreak ??
              currentSettings.longBreak
          ),
          sessionsBeforeLongBreak: Number(
            settings.sessionsBeforeLongBreak ??
              currentSettings.sessionsBeforeLongBreak
          ),
        };

        setPomodoroSettings(
          cleanSettings
        );

        const db = await getDB();

        const key = settingsKey(userId);

        await Promise.all([
          db.put(
            STORES.settings,
            {
              key,
              userId,
              ...cleanSettings,
            }
          ),
          db.put(
            STORES.pendingSettings,
            {
              key,
              userId,
              ...cleanSettings,
            }
          ),
        ]);

        if (navigator.onLine) {
          syncPendingSettings();
        }
      },
      [
        userId,
        syncPendingSettings,
      ]
    );

  /*
   * ----------------------------------------------------
   * HELPERS
   * ----------------------------------------------------
   */

  const getTodayDuration = useCallback(() => {
    const today = new Date();

    const year = today.getFullYear();
    const month = today.getMonth();
    const day = today.getDate();

    return sessions
      .filter((session) => {
        const date = new Date(
          session.createdAt
        );

        return (
          date.getFullYear() === year &&
          date.getMonth() === month &&
          date.getDate() === day
        );
      })
      .reduce(
        (total, session) =>
          total + Number(session.duration || 0),
        0
      );
  }, [sessions]);

  const getTotalDuration =
    useCallback(() => {
      return sessions.reduce(
        (total, session) =>
          total + Number(session.duration || 0),
        0
      );
    }, [sessions]);

  /*
   * ----------------------------------------------------
   * CONTEXT VALUE
   * ----------------------------------------------------
   */

  const value = useMemo(
    () => ({
      sessions,
      completedTopics,
      pomodoroSettings,

      isSyncing,
      isOnline,

      addSession,
      deleteSession,
      clearSessions,

      toggleTopic,
      markAllSubject,
      clearSubject,

      updatePomodoroSettings,

      syncPendingSessions,
      syncPendingTopics,
      syncPendingSettings,
      syncAll,
      refreshFromServer,

      getTodayDuration,
      getTotalDuration,
    }),
    [
      sessions,
      completedTopics,
      pomodoroSettings,

      isSyncing,
      isOnline,

      addSession,
      deleteSession,
      clearSessions,

      toggleTopic,
      markAllSubject,
      clearSubject,

      updatePomodoroSettings,

      syncPendingSessions,
      syncPendingTopics,
      syncPendingSettings,
      syncAll,
      refreshFromServer,

      getTodayDuration,
      getTotalDuration,
    ]
  );

  return (
    <StudyContext.Provider value={value}>
      {children}
    </StudyContext.Provider>
  );
}
