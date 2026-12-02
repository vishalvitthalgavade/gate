import {
  User,
  Mail,
  Settings as SettingsIcon,
  Sun,
  Moon,
  ShieldCheck,
  LogOut,
  Lock,
  Save,
  CheckCircle,
  AlertCircle,
  CalendarDays,
  Target,
  Timer as TimerIcon,
  RefreshCw,
  Download,
  Bell,
  Eye,
  EyeOff,
  Wifi,
  WifiOff,
  Sliders,
} from "lucide-react";

import { useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useStudy } from "../context/useStudy";
import { useTimerControls } from "../context/TimerContext";
import { useNavigate } from "react-router-dom";
import ConfirmDialog from "../components/ConfirmDialog";
import {
  DEFAULT_GATE_EXAM_DATE,
  getGateExamDate,
  getGateDaysLeft,
  getGateExamYear,
  setGateExamDate,
} from "../data/exam";
import {
  isMobileNotificationSupported,
  requestTimerNotificationPermission,
} from "../utils/timerNotification";

const DAILY_GOAL_OPTIONS = [
  { label: "1h", seconds: 60 * 60 },
  { label: "2h", seconds: 2 * 60 * 60 },
  { label: "3h", seconds: 3 * 60 * 60 },
  { label: "4h", seconds: 4 * 60 * 60 },
  { label: "6h", seconds: 6 * 60 * 60 },
  { label: "8h", seconds: 8 * 60 * 60 },
];

const WEEKLY_GOAL_OPTIONS = [
  { label: "10h", seconds: 10 * 60 * 60 },
  { label: "14h", seconds: 14 * 60 * 60 },
  { label: "21h", seconds: 21 * 60 * 60 },
  { label: "28h", seconds: 28 * 60 * 60 },
  { label: "35h", seconds: 35 * 60 * 60 },
];

const POMODORO_PRESETS = [
  { label: "25 / 5 Classic", study: 25, shortBreak: 5, longBreak: 15, sessionsBeforeLongBreak: 4 },
  { label: "50 / 10 Deep Work", study: 50, shortBreak: 10, longBreak: 20, sessionsBeforeLongBreak: 3 },
  { label: "90 / 20 Exam Sim", study: 90, shortBreak: 20, longBreak: 30, sessionsBeforeLongBreak: 2 },
];

const SECTION_TABS = [
  { id: "all", label: "All" },
  { id: "study", label: "Study & Goals" },
  { id: "account", label: "Profile & Security" },
  { id: "app", label: "App & Sync" },
];

function formatTotalHours(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hours === 0) return `${mins}m`;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

function getPasswordStrength(password) {
  if (!password) return null;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;

  if (score <= 2) {
    return { label: "Weak", color: "bg-rose-500", text: "text-rose-500", width: "33%" };
  }
  if (score <= 3) {
    return { label: "Fair", color: "bg-amber-500", text: "text-amber-500", width: "66%" };
  }
  return { label: "Strong", color: "bg-emerald-500", text: "text-emerald-500", width: "100%" };
}

function escapeCsvCell(value) {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export default function Settings() {
  const {
    user,
    logout,
    updateProfile,
    changePassword,
    mustChangePassword,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const {
    sessions,
    completedTopics,
    pomodoroSettings,
    updatePomodoroSettings,
    syncAll,
    refreshFromServer,
    isSyncing,
    isOnline,
    getTotalDuration,
  } = useStudy();
  const { isRunning } = useTimerControls();
  const navigate = useNavigate();

  const isDark = theme === "dark";
  const [activeTab, setActiveTab] = useState("all");

  // Profile state (derives from user.name until edited so no effect-setState needed)
  const [draftName, setDraftName] = useState(null);
  const name = draftName ?? (user?.name || "");
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const [profileError, setProfileError] = useState("");

  // Exam countdown state
  const [examDate, setExamDate] = useState(() => getGateExamDate());
  const [examDateMessage, setExamDateMessage] = useState("");
  const [examDateError, setExamDateError] = useState("");

  // Study goals state (synced with Dashboard & Sidebar via localStorage + custom event)
  const goalStorageKey = `gate-study-goals:${user?.id || "local"}`;
  const [goals, setGoals] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(goalStorageKey) || "null");
      return {
        daily: Number(saved?.daily) > 0 ? Number(saved.daily) : 120 * 60,
        weekly: Number(saved?.weekly) > 0 ? Number(saved.weekly) : 14 * 60 * 60,
      };
    } catch {
      return { daily: 120 * 60, weekly: 14 * 60 * 60 };
    }
  });
  const [goalSavedNotice, setGoalSavedNotice] = useState("");

  // Password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");

  // App sync, notifications, and logout confirmation
  const [syncMessage, setSyncMessage] = useState("");
  const [mobileNotifPermission, setMobileNotifPermission] = useState(() =>
    typeof Notification !== "undefined" ? Notification.permission : "unsupported"
  );
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const mobileNotificationsAvailable = isMobileNotificationSupported();
  const totalStudiedSeconds = useMemo(() => getTotalDuration(), [getTotalDuration]);
  const passwordStrength = useMemo(() => getPasswordStrength(newPassword), [newPassword]);
  const daysLeft = getGateDaysLeft(undefined, examDate);

  function saveStudyGoals(nextGoals) {
    setGoals(nextGoals);
    try {
      localStorage.setItem(goalStorageKey, JSON.stringify(nextGoals));
      window.dispatchEvent(new CustomEvent("gate-goals-changed"));
      setGoalSavedNotice("Daily & weekly study goals updated.");
    } catch {
      setGoalSavedNotice("Goals updated for this session.");
    }
  }

  function handleExamDateSave(event) {
    event.preventDefault();
    setExamDateMessage("");
    setExamDateError("");
    if (!setGateExamDate(examDate)) {
      setExamDateError("Choose a valid date. Your countdown has not been changed.");
      return;
    }
    setExamDateMessage("Countdown date saved and updated across the app.");
  }

  async function handleProfileSave(event) {
    event.preventDefault();
    setProfileMessage("");
    setProfileError("");

    const trimmedName = name.trim();
    if (!trimmedName) {
      setProfileError("Name is required.");
      return;
    }
    if (trimmedName.length < 2) {
      setProfileError("Name must be at least 2 characters.");
      return;
    }
    if (trimmedName.length > 100) {
      setProfileError("Name cannot exceed 100 characters.");
      return;
    }

    setIsSavingProfile(true);
    try {
      await updateProfile(trimmedName);
      setDraftName(null);
      setProfileMessage("Profile updated successfully.");
    } catch (error) {
      setProfileError(error?.message || "Could not update profile.");
    } finally {
      setIsSavingProfile(false);
    }
  }

  async function handleChangePassword(event) {
    event.preventDefault();
    setPasswordMessage("");
    setPasswordError("");

    if (!currentPassword) {
      setPasswordError("Enter your current password.");
      return;
    }
    if (!newPassword) {
      setPasswordError("Enter a new password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword.length > 128) {
      setPasswordError("New password cannot exceed 128 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    if (currentPassword === newPassword) {
      setPasswordError("New password must be different from the current password.");
      return;
    }

    setIsChangingPassword(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage(
        "Password changed successfully. Your temporary password is no longer valid."
      );
    } catch (error) {
      setPasswordError(error?.message || "Could not change password.");
    } finally {
      setIsChangingPassword(false);
    }
  }

  async function handleManualSync() {
    setSyncMessage("");
    try {
      await syncAll();
      await refreshFromServer();
      setSyncMessage("All sessions, topics, and preferences are synced.");
    } catch {
      setSyncMessage("Could not reach server. Local changes are safely stored.");
    }
  }

  async function handleEnableMobileNotifications() {
    const allowed = await requestTimerNotificationPermission();
    setMobileNotifPermission(
      typeof Notification !== "undefined" ? Notification.permission : "unsupported"
    );
    if (allowed) {
      setSyncMessage("Mobile timer notifications are enabled.");
    }
  }

  function exportCsvBackup() {
    const headers = [
      "Subject",
      "Topic",
      "DurationSeconds",
      "DurationMinutes",
      "Type",
      "StartedAt",
      "CompletedAt",
    ];
    const rows = sessions.map((session) => [
      escapeCsvCell(session.subject || "No subject"),
      escapeCsvCell(session.topic || "No topic"),
      escapeCsvCell(Math.round(Number(session.duration || 0))),
      escapeCsvCell((Number(session.duration || 0) / 60).toFixed(1)),
      escapeCsvCell(session.type || "Regular Timer"),
      escapeCsvCell(session.startedAt || ""),
      escapeCsvCell(session.completedAt || ""),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `gate-study-sessions-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function exportJsonBackup() {
    const payload = {
      exportedAt: new Date().toISOString(),
      user: user ? { name: user.name, email: user.email } : null,
      examDate,
      goals,
      pomodoroSettings,
      completedTopics,
      sessions,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `gate-cse-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function confirmLogout() {
    setLoggingOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setLoggingOut(false);
      setLogoutConfirmOpen(false);
    }
  }

  const initial = user?.name?.trim()?.charAt(0)?.toUpperCase() || "U";
  const showStudy = activeTab === "all" || activeTab === "study";
  const showAccount = activeTab === "all" || activeTab === "account";
  const showApp = activeTab === "all" || activeTab === "app";

  const cardClass = isDark
    ? "border-zinc-800 bg-zinc-900/80"
    : "border-gray-200 bg-white";

  const inputClass = isDark
    ? "border-zinc-800 bg-zinc-950 text-white placeholder:text-zinc-600 focus:border-purple-500"
    : "border-gray-200 bg-gray-50 text-gray-900 placeholder:text-gray-400 focus:border-purple-500";

  return (
    <div
      className={`min-h-full w-full overflow-x-hidden px-0.5 py-1 sm:px-4 sm:py-4 lg:px-6 ${
        isDark ? "text-white" : "text-gray-900"
      }`}
    >
      <div className="mx-auto w-full max-w-5xl space-y-4 sm:space-y-6">
        {/* HERO HEADER */}
        <div
          className={`rounded-2xl border p-4 shadow-sm sm:p-6 ${cardClass}`}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5 sm:gap-4">
              <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-600 text-xl font-bold text-white shadow-lg shadow-purple-600/20">
                {initial}
                <span
                  title={isOnline ? "Online" : "Offline"}
                  className={`absolute -bottom-1 -right-1 h-3.5 w-3.5 rounded-full border-2 ${
                    isDark ? "border-zinc-900" : "border-white"
                  } ${isOnline ? "bg-emerald-500" : "bg-amber-500"}`}
                />
              </div>

              <div className="min-w-0">
                <h1 className="text-xl font-bold sm:text-3xl">⚙️ Settings</h1>
                <p
                  className={`mt-0.5 truncate text-xs sm:text-sm ${
                    isDark ? "text-zinc-400" : "text-gray-500"
                  }`}
                >
                  {user?.name || "Student"} • {user?.email || ""}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className={`inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition sm:w-auto ${
                isDark
                  ? "border-zinc-700 bg-zinc-950 text-zinc-200 hover:border-purple-500/40"
                  : "border-gray-200 bg-slate-50 text-gray-700 hover:border-purple-300"
              }`}
            >
              {isDark ? (
                <Moon size={15} className="text-purple-400" />
              ) : (
                <Sun size={15} className="text-amber-500" />
              )}
              <span>{isDark ? "Dark Theme" : "Light Theme"}</span>
            </button>
          </div>

          {/* Quick Overview Chips */}
          <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
            <div
              className={`rounded-xl border px-3 py-2.5 ${
                isDark ? "border-zinc-800 bg-zinc-950/70" : "border-slate-200 bg-slate-50"
              }`}
            >
              <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Exam In
              </p>
              <p className="mt-0.5 text-sm font-bold tabular-nums sm:text-base">
                {daysLeft}d
              </p>
            </div>
            <div
              className={`rounded-xl border px-3 py-2.5 ${
                isDark ? "border-zinc-800 bg-zinc-950/70" : "border-slate-200 bg-slate-50"
              }`}
            >
              <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Total Study
              </p>
              <p className="mt-0.5 text-sm font-bold tabular-nums sm:text-base">
                {formatTotalHours(totalStudiedSeconds)}
              </p>
            </div>
            <div
              className={`rounded-xl border px-3 py-2.5 ${
                isDark ? "border-zinc-800 bg-zinc-950/70" : "border-slate-200 bg-slate-50"
              }`}
            >
              <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Sessions
              </p>
              <p className="mt-0.5 text-sm font-bold tabular-nums sm:text-base">
                {sessions.length}
              </p>
            </div>
          </div>

          {/* Section Tabs (Responsive Filter Pills) */}
          <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1">
            {SECTION_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                  activeTab === tab.id
                    ? "bg-purple-600 text-white shadow-sm"
                    : isDark
                      ? "bg-zinc-950 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* FORCE PASSWORD CHANGE NOTICE */}
        {mustChangePassword && (
          <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 shadow-sm sm:p-6">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-amber-500/15 p-2.5 text-amber-600 dark:text-yellow-400">
                <AlertCircle size={21} />
              </div>
              <div>
                <h2 className="font-semibold text-amber-800 dark:text-yellow-300">
                  Password change required
                </h2>
                <p className="mt-1 text-sm leading-6 text-amber-800/85 dark:text-yellow-200/80">
                  An administrator reset your password. Please create a new permanent password in Profile &amp; Security below.
                </p>
              </div>
            </div>
          </section>
        )}

        {/* STUDY & GOALS SECTION */}
        {showStudy && (
          <>
            {/* DAILY & WEEKLY GOALS */}
            <section className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${cardClass}`}>
              <div className="mb-5 flex items-center gap-3">
                <div className="rounded-xl bg-purple-500/10 p-2.5 text-purple-400">
                  <Target size={21} />
                </div>
                <div>
                  <h2 className="font-semibold">Study Goals</h2>
                  <p className={`text-xs ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                    Synced live with your Sidebar and Dashboard progress bars.
                  </p>
                </div>
              </div>

              <div className="grid gap-5 md:grid-cols-2">
                <div>
                  <p className={`mb-2.5 text-xs font-medium ${isDark ? "text-zinc-300" : "text-gray-700"}`}>
                    Daily Goal ({formatTotalHours(goals.daily)})
                  </p>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 md:grid-cols-3">
                    {DAILY_GOAL_OPTIONS.map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => saveStudyGoals({ ...goals, daily: opt.seconds })}
                        className={`min-h-10 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          goals.daily === opt.seconds
                            ? "border-purple-500 bg-purple-600 text-white"
                            : isDark
                              ? "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                              : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className={`mb-2.5 text-xs font-medium ${isDark ? "text-zinc-300" : "text-gray-700"}`}>
                    Weekly Goal ({formatTotalHours(goals.weekly)})
                  </p>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-3">
                    {WEEKLY_GOAL_OPTIONS.map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => saveStudyGoals({ ...goals, weekly: opt.seconds })}
                        className={`min-h-10 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          goals.weekly === opt.seconds
                            ? "border-purple-500 bg-purple-600 text-white"
                            : isDark
                              ? "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                              : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {goalSavedNotice && (
                <p role="status" className="mt-3 flex items-center gap-2 text-xs text-emerald-500">
                  <CheckCircle size={15} /> {goalSavedNotice}
                </p>
              )}
            </section>

            {/* POMODORO & TIMER DEFAULTS */}
            <section className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${cardClass}`}>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-amber-500/10 p-2.5 text-amber-500">
                    <TimerIcon size={21} />
                  </div>
                  <div>
                    <h2 className="font-semibold">🍅 Pomodoro Preferences</h2>
                    <p className={`text-xs ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                      Customize default focus &amp; break intervals.
                    </p>
                  </div>
                </div>
                {isRunning && (
                  <span className="rounded-full bg-amber-500/15 px-3 py-1 text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                    Pause timer to edit
                  </span>
                )}
              </div>

              <div className="mb-4 flex flex-wrap gap-2">
                {POMODORO_PRESETS.map((preset) => {
                  const active =
                    pomodoroSettings.study === preset.study &&
                    pomodoroSettings.shortBreak === preset.shortBreak;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={isRunning}
                      onClick={() =>
                        updatePomodoroSettings({
                          study: preset.study,
                          shortBreak: preset.shortBreak,
                          longBreak: preset.longBreak,
                          sessionsBeforeLongBreak: preset.sessionsBeforeLongBreak,
                        })
                      }
                      className={`min-h-10 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-45 ${
                        active
                          ? "border-purple-500 bg-purple-600 text-white"
                          : isDark
                            ? "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                            : "border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="block">
                  <span className={`mb-1.5 block text-xs font-medium ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                    Focus (min)
                  </span>
                  <input
                    type="number"
                    min="1"
                    max="180"
                    disabled={isRunning}
                    value={pomodoroSettings.study}
                    onChange={(e) =>
                      updatePomodoroSettings({
                        study: Math.min(180, Math.max(1, Number(e.target.value) || 1)),
                      })
                    }
                    className={`min-h-11 w-full rounded-xl border px-3.5 text-sm outline-none transition disabled:opacity-50 ${inputClass}`}
                  />
                </label>

                <label className="block">
                  <span className={`mb-1.5 block text-xs font-medium ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                    Short break (min)
                  </span>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    disabled={isRunning}
                    value={pomodoroSettings.shortBreak}
                    onChange={(e) =>
                      updatePomodoroSettings({
                        shortBreak: Math.min(60, Math.max(1, Number(e.target.value) || 1)),
                      })
                    }
                    className={`min-h-11 w-full rounded-xl border px-3.5 text-sm outline-none transition disabled:opacity-50 ${inputClass}`}
                  />
                </label>

                <label className="block">
                  <span className={`mb-1.5 block text-xs font-medium ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                    Long break (min)
                  </span>
                  <input
                    type="number"
                    min="1"
                    max="90"
                    disabled={isRunning}
                    value={pomodoroSettings.longBreak}
                    onChange={(e) =>
                      updatePomodoroSettings({
                        longBreak: Math.min(90, Math.max(1, Number(e.target.value) || 1)),
                      })
                    }
                    className={`min-h-11 w-full rounded-xl border px-3.5 text-sm outline-none transition disabled:opacity-50 ${inputClass}`}
                  />
                </label>

                <label className="block">
                  <span className={`mb-1.5 block text-xs font-medium ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                    Sessions / long
                  </span>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    disabled={isRunning}
                    value={pomodoroSettings.sessionsBeforeLongBreak}
                    onChange={(e) =>
                      updatePomodoroSettings({
                        sessionsBeforeLongBreak: Math.min(
                          10,
                          Math.max(1, Number(e.target.value) || 1)
                        ),
                      })
                    }
                    className={`min-h-11 w-full rounded-xl border px-3.5 text-sm outline-none transition disabled:opacity-50 ${inputClass}`}
                  />
                </label>
              </div>
            </section>

            {/* EXAM COUNTDOWN */}
            <section className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${cardClass}`}>
              <div className="mb-5 flex items-center gap-3">
                <div className="rounded-xl bg-purple-500/10 p-2.5 text-purple-400">
                  <CalendarDays size={21} />
                </div>
                <div>
                  <h2 className="font-semibold">Exam Countdown</h2>
                  <p className={`text-xs ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                    Set the date shown in the sidebar and mobile header.
                  </p>
                </div>
              </div>

              <form onSubmit={handleExamDateSave}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor="gate-exam-date"
                      className={`mb-2 block text-xs font-medium ${isDark ? "text-zinc-400" : "text-gray-500"}`}
                    >
                      Countdown date
                    </label>
                    <input
                      id="gate-exam-date"
                      type="date"
                      value={examDate}
                      onChange={(event) => {
                        setExamDate(event.target.value);
                        setExamDateMessage("");
                        setExamDateError("");
                      }}
                      required
                      className={`min-h-11 w-full rounded-xl border px-4 text-sm outline-none transition focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 ${inputClass}`}
                    />
                  </div>
                  <button
                    type="submit"
                    className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-purple-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-purple-700"
                  >
                    <Save size={17} /> Save date
                  </button>
                  {examDate !== DEFAULT_GATE_EXAM_DATE && (
                    <button
                      type="button"
                      onClick={() => {
                        setExamDate(DEFAULT_GATE_EXAM_DATE);
                        if (setGateExamDate(DEFAULT_GATE_EXAM_DATE)) {
                          setExamDateError("");
                          setExamDateMessage("Default countdown date restored.");
                        }
                      }}
                      className={`min-h-11 rounded-xl border px-4 py-3 text-sm font-medium transition ${
                        isDark
                          ? "border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                          : "border-gray-200 text-gray-700 hover:bg-gray-100"
                      }`}
                    >
                      Reset
                    </button>
                  )}
                </div>
                <p className={`mt-3 text-xs ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                  Current countdown: {daysLeft} days until GATE {getGateExamYear(examDate)}.
                </p>
                {examDateMessage && (
                  <p role="status" className="mt-3 flex items-center gap-2 text-sm text-emerald-500">
                    <CheckCircle size={16} /> {examDateMessage}
                  </p>
                )}
                {examDateError && (
                  <p role="alert" className="mt-3 flex items-center gap-2 text-sm text-red-400">
                    <AlertCircle size={16} /> {examDateError}
                  </p>
                )}
              </form>
            </section>
          </>
        )}

        {/* PROFILE & SECURITY SECTION */}
        {showAccount && (
          <>
            {/* PROFILE */}
            <section className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${cardClass}`}>
              <div className="mb-5 flex items-center gap-3">
                <div className="rounded-xl bg-purple-500/10 p-2.5 text-purple-400">
                  <User size={21} />
                </div>
                <div>
                  <h2 className="font-semibold">Profile</h2>
                  <p className={`text-xs ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                    Update your display name across the tracker and leaderboard.
                  </p>
                </div>
              </div>

              <form onSubmit={handleProfileSave}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="settings-name"
                      className={`mb-2 block text-xs font-medium ${
                        isDark ? "text-zinc-400" : "text-gray-500"
                      }`}
                    >
                      Name
                    </label>
                    <div
                      className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition focus-within:ring-2 focus-within:ring-purple-500/20 ${inputClass}`}
                    >
                      <User size={18} className="shrink-0 text-purple-400" />
                      <input
                        id="settings-name"
                        type="text"
                        value={name}
                        onChange={(event) => setDraftName(event.target.value)}
                        maxLength={100}
                        placeholder="Enter your name"
                        className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="settings-email"
                      className={`mb-2 block text-xs font-medium ${
                        isDark ? "text-zinc-400" : "text-gray-500"
                      }`}
                    >
                      Email
                    </label>
                    <div
                      className={`flex items-center gap-3 rounded-xl border px-4 py-3 opacity-75 ${inputClass}`}
                    >
                      <Mail size={18} className="shrink-0 text-purple-400" />
                      <input
                        id="settings-email"
                        type="email"
                        value={user?.email || ""}
                        disabled
                        readOnly
                        className="min-w-0 flex-1 cursor-not-allowed bg-transparent text-sm outline-none"
                      />
                    </div>
                    <p className={`mt-2 text-[11px] ${isDark ? "text-zinc-500" : "text-gray-400"}`}>
                      Email address cannot be changed.
                    </p>
                  </div>
                </div>

                {profileMessage && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-green-500/20 bg-green-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-green-400">
                    <CheckCircle size={17} />
                    <span>{profileMessage}</span>
                  </div>
                )}

                {profileError && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
                    <AlertCircle size={17} />
                    <span>{profileError}</span>
                  </div>
                )}

                <div className="mt-5 flex justify-end">
                  <button
                    type="submit"
                    disabled={isSavingProfile}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-purple-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    <Save size={17} />
                    {isSavingProfile ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              </form>
            </section>

            {/* SECURITY / CHANGE PASSWORD */}
            <section
              className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${
                mustChangePassword ? "border-yellow-500/40" : cardClass
              }`}
            >
              <div className="mb-5 flex items-center gap-3">
                <div className="rounded-xl bg-blue-500/10 p-2.5 text-blue-400">
                  <Lock size={21} />
                </div>
                <div>
                  <h2 className="font-semibold">
                    {mustChangePassword ? "Create New Password" : "Change Password"}
                  </h2>
                  <p className={`text-xs ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                    {mustChangePassword
                      ? "Replace your temporary password with a permanent password."
                      : "Keep your study account secure"}
                  </p>
                </div>
              </div>

              <form onSubmit={handleChangePassword}>
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="current-password"
                      className={`mb-2 block text-xs font-medium ${
                        isDark ? "text-zinc-400" : "text-gray-500"
                      }`}
                    >
                      Current Password
                    </label>
                    <div
                      className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition focus-within:ring-2 focus-within:ring-purple-500/20 ${inputClass}`}
                    >
                      <Lock size={18} className="shrink-0 text-blue-400" />
                      <input
                        id="current-password"
                        type={showCurrentPassword ? "text" : "password"}
                        value={currentPassword}
                        onChange={(event) => setCurrentPassword(event.target.value)}
                        autoComplete="current-password"
                        placeholder={
                          mustChangePassword ? "Enter temporary password" : "Enter current password"
                        }
                        className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPassword((v) => !v)}
                        aria-label={showCurrentPassword ? "Hide current password" : "Show current password"}
                        className="shrink-0 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200"
                      >
                        {showCurrentPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="new-password"
                        className={`mb-2 block text-xs font-medium ${
                          isDark ? "text-zinc-400" : "text-gray-500"
                        }`}
                      >
                        New Password
                      </label>
                      <div
                        className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition focus-within:ring-2 focus-within:ring-purple-500/20 ${inputClass}`}
                      >
                        <Lock size={18} className="shrink-0 text-blue-400" />
                        <input
                          id="new-password"
                          type={showNewPassword ? "text" : "password"}
                          value={newPassword}
                          onChange={(event) => setNewPassword(event.target.value)}
                          autoComplete="new-password"
                          placeholder="Minimum 8 characters"
                          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((v) => !v)}
                          aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                          className="shrink-0 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200"
                        >
                          {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                      {passwordStrength && (
                        <div className="mt-2">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-500 dark:text-zinc-400">Strength</span>
                            <span className={`font-semibold ${passwordStrength.text}`}>
                              {passwordStrength.label}
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800">
                            <div
                              className={`h-full rounded-full transition-all ${passwordStrength.color}`}
                              style={{ width: passwordStrength.width }}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="confirm-password"
                        className={`mb-2 block text-xs font-medium ${
                          isDark ? "text-zinc-400" : "text-gray-500"
                        }`}
                      >
                        Confirm New Password
                      </label>
                      <div
                        className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition focus-within:ring-2 focus-within:ring-purple-500/20 ${inputClass}`}
                      >
                        <Lock size={18} className="shrink-0 text-blue-400" />
                        <input
                          id="confirm-password"
                          type={showConfirmPassword ? "text" : "password"}
                          value={confirmPassword}
                          onChange={(event) => setConfirmPassword(event.target.value)}
                          autoComplete="new-password"
                          placeholder="Confirm new password"
                          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((v) => !v)}
                          aria-label={
                            showConfirmPassword ? "Hide confirm password" : "Show confirm password"
                          }
                          className="shrink-0 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200"
                        >
                          {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {passwordMessage && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-green-500/20 bg-green-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-green-400">
                    <CheckCircle size={17} />
                    <span>{passwordMessage}</span>
                  </div>
                )}

                {passwordError && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400">
                    <AlertCircle size={17} />
                    <span>{passwordError}</span>
                  </div>
                )}

                <div className="mt-5 flex justify-end">
                  <button
                    type="submit"
                    disabled={isChangingPassword}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  >
                    <Lock size={17} />
                    {isChangingPassword
                      ? "Changing..."
                      : mustChangePassword
                        ? "Set Permanent Password"
                        : "Change Password"}
                  </button>
                </div>
              </form>
            </section>
          </>
        )}

        {/* APP, SYNC, NOTIFICATIONS & LOGOUT SECTION */}
        {showApp && (
          <>
            {/* APPEARANCE & MOBILE NOTIFICATIONS */}
            <section className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${cardClass}`}>
              <div className="mb-5 flex items-center gap-3">
                <div className="rounded-xl bg-purple-500/10 p-2.5 text-purple-400">
                  <Sliders size={21} />
                </div>
                <div>
                  <h2 className="font-semibold">Appearance &amp; Notifications</h2>
                  <p className={`text-xs ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                    Customize display mode, cloud sync, and mobile notifications.
                  </p>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className={`flex w-full items-center justify-between rounded-xl border p-4 text-left transition ${
                    isDark
                      ? "border-zinc-800 bg-zinc-950 hover:border-zinc-700"
                      : "border-gray-200 bg-gray-50 hover:border-gray-300"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {isDark ? (
                      <Moon size={20} className="text-purple-400" />
                    ) : (
                      <Sun size={20} className="text-amber-500" />
                    )}
                    <div>
                      <p className="text-sm font-medium">
                        {isDark ? "Dark Mode" : "Light Mode"}
                      </p>
                      <p className={`mt-0.5 text-xs ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                        Tap to switch theme
                      </p>
                    </div>
                  </div>
                  <div
                    className={`relative h-6 w-11 shrink-0 rounded-full ${
                      isDark ? "bg-purple-600" : "bg-gray-300"
                    }`}
                  >
                    <div
                      className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                        isDark ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </div>
                </button>

                <div
                  className={`flex items-center justify-between gap-3 rounded-xl border p-4 ${
                    isDark ? "border-zinc-800 bg-zinc-950" : "border-gray-200 bg-gray-50"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Bell
                      size={20}
                      className={
                        mobileNotificationsAvailable ? "shrink-0 text-emerald-500" : "shrink-0 text-zinc-400"
                      }
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Timer Notifications</p>
                      <p className={`mt-0.5 text-xs ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                        {!mobileNotificationsAvailable
                          ? "Mobile-only (disabled on PC/desktop)"
                          : mobileNotifPermission === "granted"
                            ? "Enabled with live music-bar controls"
                            : "Tap enable for live lock-screen timer bar"}
                      </p>
                    </div>
                  </div>
                  {mobileNotificationsAvailable && mobileNotifPermission !== "granted" && (
                    <button
                      type="button"
                      onClick={handleEnableMobileNotifications}
                      className="shrink-0 rounded-xl bg-purple-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-purple-500"
                    >
                      Enable
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* CLOUD SYNC & DATA EXPORT */}
            <section className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${cardClass}`}>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-500">
                    <SettingsIcon size={21} />
                  </div>
                  <div>
                    <h2 className="font-semibold">Cloud Sync &amp; Data Backup</h2>
                    <p className={`text-xs ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                      Sync pending data or download a local backup of your study logs.
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                    isOnline
                      ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                      : "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                  }`}
                >
                  {isOnline ? <Wifi size={13} /> : <WifiOff size={13} />}
                  {isOnline ? "Online" : "Offline"}
                </span>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={handleManualSync}
                  disabled={isSyncing || !isOnline}
                  className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 py-3 text-xs font-semibold text-white transition hover:bg-purple-500 disabled:opacity-50"
                >
                  <RefreshCw size={15} className={isSyncing ? "animate-spin" : ""} />
                  {isSyncing ? "Syncing…" : "Sync Now"}
                </button>

                <button
                  type="button"
                  onClick={exportCsvBackup}
                  className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold transition ${
                    isDark
                      ? "border-zinc-700 bg-zinc-950 text-zinc-200 hover:bg-zinc-800"
                      : "border-gray-200 bg-gray-50 text-gray-800 hover:bg-gray-100"
                  }`}
                >
                  <Download size={15} />
                  Export CSV ({sessions.length})
                </button>

                <button
                  type="button"
                  onClick={exportJsonBackup}
                  className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold transition ${
                    isDark
                      ? "border-zinc-700 bg-zinc-950 text-zinc-200 hover:bg-zinc-800"
                      : "border-gray-200 bg-gray-50 text-gray-800 hover:bg-gray-100"
                  }`}
                >
                  <Download size={15} />
                  Full JSON Backup
                </button>
              </div>

              {syncMessage && (
                <p role="status" className="mt-3 flex items-center gap-2 text-xs text-emerald-500">
                  <CheckCircle size={15} /> {syncMessage}
                </p>
              )}
            </section>
          </>
        )}

        {/* ACCOUNT & LOGOUT (LOGOUT KEPT ONLY IN SETTINGS) */}
        <section className={`rounded-2xl border p-5 shadow-sm sm:p-6 ${cardClass}`}>
          <div className="mb-4 flex items-center gap-3">
            <div className="rounded-xl bg-green-500/10 p-2.5 text-green-400">
              <ShieldCheck size={21} />
            </div>
            <div>
              <h2 className="font-semibold">Account Session</h2>
              <p className={`text-xs ${isDark ? "text-zinc-400" : "text-gray-500"}`}>
                Signed in as {user?.email || "current user"}. Logout is kept here in Settings to prevent accidental sign-outs.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLogoutConfirmOpen(true)}
            disabled={loggingOut}
            className={`flex min-h-11 w-full items-center justify-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold transition sm:w-auto sm:justify-start sm:px-6 ${
              isDark
                ? "border-red-500/20 bg-red-500/5 text-red-400 hover:bg-red-950/40"
                : "border-red-200 bg-red-50/60 text-red-600 hover:bg-red-100/70"
            }`}
          >
            <LogOut size={18} />
            {loggingOut ? "Logging out…" : "Log Out"}
          </button>
        </section>
      </div>

      <ConfirmDialog
        open={logoutConfirmOpen}
        title={isRunning ? "Timer is still running" : "Log out of GATE CSE?"}
        message={
          isRunning
            ? "You currently have an active study timer running. Logging out now will clear it from this device without saving. Are you sure you want to log out?"
            : "You can sign back in anytime. All synced study sessions and syllabus progress stay saved."
        }
        confirmText={loggingOut ? "Logging out…" : "Log Out"}
        cancelText="Stay Signed In"
        danger
        onConfirm={confirmLogout}
        onCancel={() => {
          if (!loggingOut) setLogoutConfirmOpen(false);
        }}
      />
    </div>
  );
}
