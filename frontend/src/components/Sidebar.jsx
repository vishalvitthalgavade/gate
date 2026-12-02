import {
  LayoutDashboard,
  Timer,
  Flame,
  BookOpen,
  History,
  BarChart3,
  Trophy,
  X,
  Sun,
  Moon,
  Settings,
  User,
  ChevronRight,
  Wifi,
  WifiOff,
  RefreshCw,
  GraduationCap,
  Target,
} from "lucide-react";

import { memo, useEffect, useMemo, useState } from "react";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { useStudy } from "../context/useStudy";
import { useTimerControls, useTimerTick } from "../context/TimerContext";
import { prefetchRoute } from "../utils/routePrefetch";
import { GATE_SYLLABUS } from "../data/syllabus";
import {
  GATE_EXAM_DATE_CHANGE_EVENT,
  getGateDaysLeft,
  getGateExamYear,
} from "../data/exam";
import { NavLink, useNavigate } from "react-router-dom";

const MENU_GROUPS = [
  {
    label: "Workspace",
    items: [
      { name: "Dashboard", path: "/", icon: LayoutDashboard },
      { name: "Timer", path: "/timer", icon: Timer },
      { name: "Syllabus", path: "/syllabus", icon: BookOpen },
    ],
  },
  {
    label: "Analytics",
    items: [
      { name: "Heatmap", path: "/heatmap", icon: Flame },
      { name: "History", path: "/history", icon: History },
      { name: "Statistics", path: "/statistics", icon: BarChart3 },
      { name: "Leaderboard", path: "/leaderboard", icon: Trophy },
    ],
  },
];

const TOTAL_SYLLABUS_TOPICS = Object.values(GATE_SYLLABUS).reduce(
  (sum, units) =>
    sum + Object.values(units).reduce((unitSum, topics) => unitSum + topics.length, 0),
  0
);

function formatSidebarTime(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  if (hours > 0) {
    return [hours, minutes, seconds]
      .map((value) => String(value).padStart(2, "0"))
      .join(":");
  }

  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatCompactDuration(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${minutes}m`;
}

const SidebarLiveTimer = memo(function SidebarLiveTimer({ theme, onOpen }) {
  const {
    isRunning,
    timerMode,
    pauseSimpleTimer,
    pausePomodoro,
    startSimpleTimer,
    startPomodoro,
    simpleRunning,
    pomodoroRunning,
    remoteActiveStudy,
  } = useTimerControls();
  const { simpleSeconds, pomodoroSeconds } = useTimerTick();

  if (!isRunning && remoteActiveStudy) {
    return (
      <div className="px-4 pt-3">
        <NavLink
          to="/timer"
          onClick={onOpen}
          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
            theme === "dark"
              ? "border-indigo-500/25 bg-indigo-500/10 text-indigo-200 hover:bg-indigo-500/15"
              : "border-indigo-200 bg-indigo-50 text-indigo-900 hover:bg-indigo-100/70"
          }`}
        >
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-500 dark:text-indigo-300">
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
              Active elsewhere
            </p>
            <p className="mt-0.5 truncate text-xs font-medium">
              {remoteActiveStudy.ownerLabel || "Another tab or device"}
            </p>
          </div>
          <ChevronRight size={15} className="shrink-0 opacity-70" />
        </NavLink>
      </div>
    );
  }

  if (!isRunning) {
    return null;
  }

  return (
    <div className="px-4 pt-3">
      <div
        className={`gate-timer-card-live rounded-xl border px-3 py-3 ${
          theme === "dark"
            ? "border-purple-500/25 bg-gradient-to-br from-purple-500/15 via-violet-500/10 to-indigo-500/10"
            : "border-purple-200 bg-gradient-to-br from-purple-50 to-indigo-50"
        }`}
      >
        <p
          className={`flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider ${
            theme === "dark" ? "text-purple-300" : "text-purple-700"
          }`}
        >
          <span className="gate-live-dot" aria-hidden="true" />
          {timerMode === "pomodoro" ? "🍅 Pomodoro" : "⏱️ Study timer"}
        </p>
        <p
          className={`mt-1 font-mono text-xl font-bold tabular-nums gate-timer-digits gate-timer-live ${
            theme === "dark" ? "text-white" : "text-gray-900"
          }`}
        >
          {formatSidebarTime(
            timerMode === "pomodoro" ? pomodoroSeconds : simpleSeconds
          )}
        </p>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={() => {
              if (simpleRunning) {
                pauseSimpleTimer();
              } else if (pomodoroRunning) {
                pausePomodoro();
              } else if (timerMode === "pomodoro") {
                startPomodoro();
              } else {
                startSimpleTimer();
              }
            }}
            className="rounded-lg bg-purple-600 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-purple-500 active:scale-[0.97]"
          >
            {simpleRunning || pomodoroRunning ? "Pause" : "Start"}
          </button>
          <NavLink
            to="/timer"
            onClick={onOpen}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition active:scale-[0.97] ${
              theme === "dark"
                ? "bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
                : "bg-white text-gray-700 hover:bg-slate-100"
            }`}
          >
            Open
          </NavLink>
        </div>
      </div>
    </div>
  );
});

const SidebarDailyGoal = memo(function SidebarDailyGoal({ theme, userId, onOpenTimer }) {
  const { getTodayDuration, isOnline, isSyncing } = useStudy();
  const goalKey = `gate-study-goals:${userId || "local"}`;
  const [dailyGoalSeconds, setDailyGoalSeconds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(goalKey) || "null");
      return Number(saved?.daily) > 0 ? Number(saved.daily) : 120 * 60;
    } catch {
      return 120 * 60;
    }
  });

  useEffect(() => {
    function refreshGoal() {
      try {
        const saved = JSON.parse(localStorage.getItem(goalKey) || "null");
        setDailyGoalSeconds(Number(saved?.daily) > 0 ? Number(saved.daily) : 120 * 60);
      } catch {
        setDailyGoalSeconds(120 * 60);
      }
    }
    refreshGoal();
    window.addEventListener("storage", refreshGoal);
    window.addEventListener("gate-goals-changed", refreshGoal);
    return () => {
      window.removeEventListener("storage", refreshGoal);
      window.removeEventListener("gate-goals-changed", refreshGoal);
    };
  }, [goalKey]);

  const todaySeconds = getTodayDuration();
  const progress = Math.min(100, Math.round((todaySeconds / Math.max(60, dailyGoalSeconds)) * 100));

  return (
    <div className="gate-sidebar-daily-goal px-4 pt-3">
      <div
        className={`rounded-xl border px-3 py-2.5 ${
          theme === "dark"
            ? "border-zinc-800/90 bg-zinc-900/55"
            : "border-slate-200/90 bg-slate-50/90"
        }`}
      >
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-zinc-200">
            <Target size={13} className="text-purple-500" />
            Today&apos;s Goal
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
              !isOnline
                ? "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                : isSyncing
                  ? "bg-sky-500/15 text-sky-600 dark:text-sky-300"
                  : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
            }`}
          >
            {!isOnline ? (
              <WifiOff size={10} />
            ) : isSyncing ? (
              <RefreshCw size={10} className="animate-spin" />
            ) : (
              <Wifi size={10} />
            )}
            {!isOnline ? "Offline" : isSyncing ? "Syncing" : "Synced"}
          </span>
        </div>

        <div className="mt-2 flex items-baseline justify-between text-xs">
          <span className="font-bold tabular-nums text-slate-900 dark:text-white">
            {formatCompactDuration(todaySeconds)}
            <span className="ml-1 font-normal text-slate-500 dark:text-zinc-400">
              / {formatCompactDuration(dailyGoalSeconds)}
            </span>
          </span>
          <NavLink
            to="/timer"
            onClick={onOpenTimer}
            className="text-[11px] font-semibold text-purple-600 hover:underline dark:text-purple-400"
          >
            {progress}%
          </NavLink>
        </div>

        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              progress >= 100
                ? "bg-gradient-to-r from-emerald-500 to-teal-400"
                : "bg-gradient-to-r from-purple-600 via-violet-500 to-indigo-500"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
});

function Sidebar({ isOpen, setIsOpen }) {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { completedTopics } = useStudy();
  const { isRunning, remoteActiveStudy } = useTimerControls();

  const navigate = useNavigate();

  const [daysLeft, setDaysLeft] = useState(() => getGateDaysLeft());

  useEffect(() => {
    function updateDaysLeft() {
      setDaysLeft(getGateDaysLeft());
    }

    updateDaysLeft();
    window.addEventListener(GATE_EXAM_DATE_CHANGE_EVENT, updateDaysLeft);
    window.addEventListener("storage", updateDaysLeft);

    const interval = setInterval(updateDaysLeft, 60 * 60 * 1000);

    return () => {
      clearInterval(interval);
      window.removeEventListener(GATE_EXAM_DATE_CHANGE_EVENT, updateDaysLeft);
      window.removeEventListener("storage", updateDaysLeft);
    };
  }, []);

  const syllabusPercent = useMemo(() => {
    if (!TOTAL_SYLLABUS_TOPICS) return 0;
    return Math.min(
      100,
      Math.round((completedTopics.length / TOTAL_SYLLABUS_TOPICS) * 100)
    );
  }, [completedTopics.length]);

  function openSettings() {
    setIsOpen(false);
    navigate("/settings");
  }

  return (
    <>
      {/* Mobile Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] md:hidden"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`gate-sidebar
          fixed left-0 top-0 z-50
          flex h-screen w-64 flex-col
          border-r
          transition-all duration-300
          ${
            theme === "dark"
              ? "border-zinc-800 bg-zinc-950"
              : "border-gray-200 bg-white"
          }
          ${isOpen ? "translate-x-0" : "-translate-x-full"}
          md:translate-x-0
        `}
      >
        {/* Brand Header + GATE Countdown */}
        <div
          className={`border-b px-5 py-5 ${
            theme === "dark" ? "border-zinc-800/80" : "border-gray-200/80"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-purple-600 via-violet-600 to-indigo-600 text-white shadow-lg shadow-purple-600/25">
                <GraduationCap size={20} />
              </div>
              <div>
                <h1
                  className={`text-lg font-extrabold tracking-tight ${
                    theme === "dark" ? "text-white" : "text-gray-900"
                  }`}
                >
                  GATE CSE
                </h1>
                <p
                  className={`text-xs font-medium ${
                    theme === "dark" ? "text-zinc-400" : "text-gray-500"
                  }`}
                >
                  Study Tracker
                </p>
              </div>
            </div>

            {/* Mobile Close */}
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close navigation"
              className={`rounded-lg p-2 transition md:hidden ${
                theme === "dark"
                  ? "text-zinc-400 hover:bg-zinc-900 hover:text-white"
                  : "text-gray-500 hover:bg-gray-100 hover:text-gray-900"
              }`}
            >
              <X size={20} />
            </button>
          </div>

          {/* GATE Days Counter */}
          <div
            className={`gate-sidebar-countdown mt-4 rounded-xl border px-3.5 py-3 ${
              theme === "dark"
                ? "border-purple-500/25 bg-purple-500/10"
                : "border-purple-200 bg-purple-50"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p
                  className={`text-[11px] font-bold uppercase tracking-wider ${
                    theme === "dark" ? "text-purple-300" : "text-purple-700"
                  }`}
                >
                  🎯 GATE {getGateExamYear()}
                </p>
                <p
                  className={`mt-0.5 text-[11px] ${
                    theme === "dark" ? "text-zinc-400" : "text-gray-600"
                  }`}
                >
                  Days remaining
                </p>
              </div>

              <div className="text-right">
                <p
                  className={`text-2xl font-black leading-none tabular-nums ${
                    theme === "dark" ? "text-white" : "text-gray-900"
                  }`}
                >
                  {daysLeft}
                </p>
                <p
                  className={`mt-1 text-[9px] font-bold tracking-wider ${
                    theme === "dark" ? "text-purple-400" : "text-purple-600"
                  }`}
                >
                  DAYS LEFT
                </p>
              </div>
            </div>
          </div>
        </div>

        <SidebarLiveTimer theme={theme} onOpen={() => setIsOpen(false)} />
        <SidebarDailyGoal
          theme={theme}
          userId={user?.id}
          onOpenTimer={() => setIsOpen(false)}
        />

        {/* Grouped Navigation */}
        <nav className="flex-1 space-y-4 overflow-y-auto p-4">
          {MENU_GROUPS.map((group) => (
            <div key={group.label}>
              <p
                className={`mb-1.5 px-2 text-[10px] font-bold uppercase tracking-[0.14em] ${
                  theme === "dark" ? "text-zinc-500" : "text-slate-400"
                }`}
              >
                {group.label}
              </p>

              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const showLiveBadge = item.path === "/timer" && isRunning;
                  const showRemoteBadge =
                    item.path === "/timer" && !isRunning && Boolean(remoteActiveStudy);
                  const showSyllabusBadge = item.path === "/syllabus";

                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={item.path === "/"}
                      onClick={() => setIsOpen(false)}
                      onMouseEnter={() => prefetchRoute(item.path)}
                      onFocus={() => prefetchRoute(item.path)}
                      className={({ isActive }) =>
                        `group flex items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                          isActive
                            ? "bg-purple-600 text-white shadow-md shadow-purple-600/20"
                            : theme === "dark"
                              ? "text-zinc-400 hover:bg-zinc-900/90 hover:text-white"
                              : "text-gray-600 hover:bg-slate-100 hover:text-gray-900"
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span className="flex min-w-0 items-center gap-3">
                            <span
                              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition ${
                                isActive
                                  ? "bg-white/20 text-white"
                                  : theme === "dark"
                                    ? "bg-zinc-900 text-zinc-400 group-hover:bg-zinc-800 group-hover:text-purple-300"
                                    : "bg-slate-100 text-slate-500 group-hover:bg-white group-hover:text-purple-600"
                              }`}
                            >
                              <Icon size={16} />
                            </span>
                            <span className="truncate">{item.name}</span>
                          </span>

                          {showLiveBadge && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                isActive
                                  ? "bg-white/20 text-white"
                                  : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                              }`}
                            >
                              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
                              Live
                            </span>
                          )}

                          {showRemoteBadge && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                isActive
                                  ? "bg-white/20 text-white"
                                  : "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300"
                              }`}
                            >
                              Active
                            </span>
                          )}

                          {showSyllabusBadge && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                                isActive
                                  ? "bg-white/20 text-white"
                                  : theme === "dark"
                                    ? "bg-zinc-800 text-zinc-300"
                                    : "bg-slate-200/80 text-slate-600"
                              }`}
                            >
                              {syllabusPercent}%
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Section (Settings & Theme only — Logout moved strictly to Settings) */}
        <div
          className={`border-t p-4 ${
            theme === "dark" ? "border-zinc-800/80" : "border-gray-200/80"
          }`}
        >
          {user && (
            <button
              type="button"
              onClick={openSettings}
              className={`mb-2.5 flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                theme === "dark"
                  ? "border-zinc-800 bg-zinc-900/75 hover:border-purple-500/40 hover:bg-zinc-900"
                  : "border-gray-200 bg-slate-50 hover:border-purple-300 hover:bg-purple-50/70"
              }`}
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-purple-600 to-indigo-600 text-sm font-bold text-white shadow-sm">
                {user.name?.trim()?.charAt(0)?.toUpperCase() || <User size={18} />}
              </div>

              <div className="min-w-0 flex-1">
                <p
                  className={`truncate text-sm font-semibold ${
                    theme === "dark" ? "text-white" : "text-gray-900"
                  }`}
                >
                  {user.name}
                </p>

                <p
                  className={`mt-0.5 truncate text-[11px] ${
                    theme === "dark" ? "text-zinc-400" : "text-gray-500"
                  }`}
                >
                  {user.email}
                </p>

                <p
                  className={`mt-0.5 text-[10px] font-semibold ${
                    theme === "dark" ? "text-purple-400" : "text-purple-600"
                  }`}
                >
                  Settings &amp; Account →
                </p>
              </div>

              <Settings
                size={16}
                className={`shrink-0 ${
                  theme === "dark" ? "text-zinc-400" : "text-gray-500"
                }`}
              />
            </button>
          )}

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            className={`gate-sidebar-theme-toggle flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
              theme === "dark"
                ? "text-zinc-300 hover:bg-zinc-900"
                : "text-gray-700 hover:bg-gray-100"
            }`}
          >
            <div className="flex items-center gap-3">
              {theme === "dark" ? (
                <Moon size={18} className="text-purple-400" />
              ) : (
                <Sun size={18} className="text-amber-500" />
              )}
              <span>{theme === "dark" ? "Dark Mode" : "Light Mode"}</span>
            </div>

            <div
              className={`relative h-6 w-11 rounded-full transition-colors ${
                theme === "dark" ? "bg-purple-600" : "bg-gray-300"
              }`}
            >
              <div
                className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                  theme === "dark" ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </div>
          </button>

          <p
            className={`gate-sidebar-footer-label mt-2.5 text-center text-[11px] ${
              theme === "dark" ? "text-zinc-500" : "text-gray-500"
            }`}
          >
            GATE CSE Tracker • Focus Mode Ready
          </p>
        </div>
      </aside>
    </>
  );
}

export default memo(Sidebar);
