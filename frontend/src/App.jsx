import { Suspense, useCallback, useEffect, useState } from "react";
import { Menu } from "lucide-react";
import {
  BrowserRouter,
  NavLink,
  Routes,
  Route,
  useLocation,
} from "react-router-dom";

import Sidebar from "./components/Sidebar";
import MobileBottomNav from "./components/MobileBottomNav";
import ProtectedRoute from "./components/ProtectedRoute";
import AdminProtectedRoute from "./components/AdminProtectedRoute";
import ErrorBoundary from "./components/ErrorBoundary";

import { StudyProvider } from "./context/StudyContext";
import { AuthProvider } from "./context/AuthContext";
import { AdminAuthProvider } from "./context/AdminAuthContext";
import {
  TimerProvider,
  useTimerControls,
  useTimerTick,
} from "./context/TimerContext";
import {
  GATE_EXAM_DATE_CHANGE_EVENT,
  getGateDaysLeft,
  getGateExamYear,
} from "./data/exam";
import {
  LazyAdminDashboard,
  LazyAdminLogin,
  LazyDashboard,
  LazyHeatmap,
  LazyHistory,
  LazyLeaderboard,
  LazyLogin,
  LazySettings,
  LazySignup,
  LazyStatistics,
  LazySyllabus,
  LazyTimer,
} from "./utils/routePrefetch";

function formatHeaderTimer(totalSeconds) {
  const safe = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function MobileHeaderLiveBadge() {
  const { isRunning, timerMode } = useTimerControls();
  const { simpleSeconds, pomodoroSeconds } = useTimerTick();

  if (!isRunning) {
    return null;
  }

  return (
    <NavLink
      to="/timer"
      aria-label="Open active timer"
      className="ml-2 flex shrink-0 items-center gap-1.5 rounded-full border border-purple-500/30 bg-purple-500/12 px-2.5 py-1 text-[11px] font-bold tabular-nums text-purple-600 dark:text-purple-300"
    >
      <span className="gate-live-dot" aria-hidden="true" />
      <span>
        {formatHeaderTimer(
          timerMode === "pomodoro" ? pomodoroSeconds : simpleSeconds
        )}
      </span>
    </NavLink>
  );
}

function PageFallback() {
  return (
    <div className="space-y-5 py-2">
      <div className="space-y-2">
        <div className="gate-skeleton h-7 w-44 rounded-lg" />
        <div className="gate-skeleton h-4 w-64 max-w-full rounded-lg" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="gate-skeleton h-28 rounded-2xl" />
        <div className="gate-skeleton h-28 rounded-2xl" />
        <div className="gate-skeleton h-28 rounded-2xl" />
        <div className="gate-skeleton h-28 rounded-2xl" />
      </div>
      <div className="gate-skeleton h-64 rounded-2xl" />
    </div>
  );
}

function FullscreenRouteFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f6f7fb] dark:bg-[#080c15]">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-purple-200 border-t-purple-600 dark:border-zinc-700 dark:border-t-purple-500" />
    </div>
  );
}

function RouteErrorBoundary({ children, fullScreen = false }) {
  const location = useLocation();
  return (
    <ErrorBoundary key={location.pathname} fullScreen={fullScreen}>
      {children}
    </ErrorBoundary>
  );
}

function App() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const openSidebar = useCallback(() => setSidebarOpen(true), []);

  /*
  ----------------------------------------------------
  GATE EXAM COUNTDOWN
  ----------------------------------------------------
  */

  const [daysLeft, setDaysLeft] = useState(() => getGateDaysLeft());

  useEffect(() => {
    function updateDaysLeft() {
      setDaysLeft(getGateDaysLeft());
    }

    updateDaysLeft();
    window.addEventListener(GATE_EXAM_DATE_CHANGE_EVENT, updateDaysLeft);
    window.addEventListener("storage", updateDaysLeft);

    const interval = setInterval(
      updateDaysLeft,
      60 * 60 * 1000
    );

    return () => {
      clearInterval(interval);
      window.removeEventListener(GATE_EXAM_DATE_CHANGE_EVENT, updateDaysLeft);
      window.removeEventListener("storage", updateDaysLeft);
    };
  }, []);

  return (
    <ErrorBoundary fullScreen>
      <BrowserRouter>
        <AuthProvider>
          <AdminAuthProvider>
            <StudyProvider>
              <TimerProvider>
                <Routes>
                  {/* NORMAL USER PUBLIC PAGES */}
                  <Route
                    path="/login"
                    element={
                      <RouteErrorBoundary fullScreen>
                        <Suspense fallback={<FullscreenRouteFallback />}>
                          <LazyLogin />
                        </Suspense>
                      </RouteErrorBoundary>
                    }
                  />

                  <Route
                    path="/signup"
                    element={
                      <RouteErrorBoundary fullScreen>
                        <Suspense fallback={<FullscreenRouteFallback />}>
                          <LazySignup />
                        </Suspense>
                      </RouteErrorBoundary>
                    }
                  />

                  {/* ADMIN PUBLIC LOGIN */}
                  <Route
                    path="/admin/login"
                    element={
                      <RouteErrorBoundary fullScreen>
                        <Suspense fallback={<FullscreenRouteFallback />}>
                          <LazyAdminLogin />
                        </Suspense>
                      </RouteErrorBoundary>
                    }
                  />

                  {/* ADMIN PROTECTED APPLICATION */}
                  <Route element={<AdminProtectedRoute />}>
                    <Route
                      path="/admin"
                      element={
                        <RouteErrorBoundary fullScreen>
                          <Suspense fallback={<FullscreenRouteFallback />}>
                            <LazyAdminDashboard />
                          </Suspense>
                        </RouteErrorBoundary>
                      }
                    />
                  </Route>

                  {/* NORMAL USER PROTECTED APPLICATION */}
                  <Route element={<ProtectedRoute />}>
                    <Route
                      path="/*"
                      element={
                        <div className="gate-app-shell min-h-screen bg-gray-50 text-gray-900 dark:bg-[#0b1120] dark:text-white">
                          <Sidebar
                            isOpen={sidebarOpen}
                            setIsOpen={setSidebarOpen}
                          />

                          <div className="md:ml-[272px]">
                            {/* MOBILE HEADER */}
                            <header className="gate-mobile-header sticky top-0 z-30 flex h-16 items-center border-b px-3.5 backdrop-blur md:hidden">
                              <button
                                type="button"
                                onClick={openSidebar}
                                aria-label="Open navigation"
                                className="rounded-xl p-2 text-zinc-500 hover:bg-black/5 hover:text-gray-900 dark:text-zinc-300 dark:hover:bg-zinc-900 dark:hover:text-white"
                              >
                                <Menu size={22} />
                              </button>

                              <div className="ml-2.5 min-w-0">
                                <h1 className="truncate text-base font-bold tracking-tight text-gray-900 dark:text-white">
                                  GATE CSE
                                </h1>
                                <p className="truncate text-[11px] text-gray-500 dark:text-zinc-400">
                                  Study Tracker
                                </p>
                              </div>

                              <MobileHeaderLiveBadge />

                              {/* GATE DAYS COUNTER */}
                              <div className="ml-auto flex shrink-0 items-center gap-2 rounded-xl border border-purple-500/20 bg-purple-500/10 px-2.5 py-1.5">
                                <div className="text-right leading-none">
                                  <p className="text-[9px] font-semibold uppercase tracking-wider text-purple-700 dark:text-purple-300">
                                    GATE {getGateExamYear()}
                                  </p>
                                  <p className="mt-0.5 text-[8px] text-gray-500 dark:text-zinc-400">
                                    Days left
                                  </p>
                                </div>

                                <div className="text-right leading-none">
                                  <p className="text-lg font-extrabold tabular-nums text-gray-900 dark:text-white">
                                    {daysLeft}
                                  </p>
                                  <p className="text-[8px] font-semibold text-purple-600 dark:text-purple-400">
                                    DAYS
                                  </p>
                                </div>
                              </div>
                            </header>

                            {/* MAIN CONTENT */}
                            <main className="gate-main-content min-h-[calc(100vh-4rem)] p-3.5 pb-24 sm:p-6 md:pb-8 lg:p-8">
                              <div className="gate-page-enter mx-auto w-full max-w-7xl">
                                <RouteErrorBoundary>
                                  <Suspense fallback={<PageFallback />}>
                                    <Routes>
                                      <Route path="/" element={<LazyDashboard />} />
                                      <Route path="/timer" element={<LazyTimer />} />
                                      <Route path="/heatmap" element={<LazyHeatmap />} />
                                      <Route path="/syllabus" element={<LazySyllabus />} />
                                      <Route path="/history" element={<LazyHistory />} />
                                      <Route path="/statistics" element={<LazyStatistics />} />
                                      <Route path="/leaderboard" element={<LazyLeaderboard />} />
                                      <Route path="/settings" element={<LazySettings />} />
                                    </Routes>
                                  </Suspense>
                                </RouteErrorBoundary>
                              </div>
                            </main>

                            <MobileBottomNav onOpenMenu={openSidebar} />
                          </div>
                        </div>
                      }
                    />
                  </Route>
                </Routes>
              </TimerProvider>
            </StudyProvider>
          </AdminAuthProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
