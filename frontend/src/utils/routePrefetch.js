import { lazy } from "react";

export function isChunkLoadError(error) {
  const message = String(error?.message || "");
  const name = String(error?.name || "");
  return (
    name === "ChunkLoadError" ||
    /Loading chunk [\d]+ failed/i.test(message) ||
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Importing a module script failed/i.test(message) ||
    /error loading dynamically imported module/i.test(message)
  );
}

const RETRY_STORAGE_KEY = "gate-lazy-chunk-retry-at";

const loaders = {
  "/": () => import("../pages/Dashboard"),
  "/timer": () => import("../pages/Timer"),
  "/heatmap": () => import("../pages/Heatmap"),
  "/syllabus": () => import("../pages/Syllabus"),
  "/history": () => import("../pages/History"),
  "/statistics": () => import("../pages/Statistics"),
  "/leaderboard": () => import("../pages/Leaderboard"),
  "/settings": () => import("../pages/Settings"),
  "/login": () => import("../pages/Login"),
  "/signup": () => import("../pages/Signup"),
  "/admin/login": () => import("../pages/AdminLogin"),
  "/admin": () => import("../pages/AdminDashboard"),
};

const prefetched = new Set();

function lazyWithRetry(path) {
  const loader = loaders[path];
  return lazy(async () => {
    try {
      return await loader();
    } catch (error) {
      prefetched.delete(path);
      if (isChunkLoadError(error) && typeof window !== "undefined") {
        try {
          const lastRetry = Number(sessionStorage.getItem(RETRY_STORAGE_KEY) || 0);
          if (!lastRetry || Date.now() - lastRetry > 15000) {
            sessionStorage.setItem(RETRY_STORAGE_KEY, String(Date.now()));
            window.location.reload();
            return new Promise(() => {});
          }
        } catch {
          // Fall through so ErrorBoundary renders the recovery card.
        }
      }
      throw error;
    }
  });
}

export function prefetchRoute(path) {
  const loader = loaders[path];
  if (!loader || prefetched.has(path)) return;
  prefetched.add(path);
  loader().catch(() => {
    prefetched.delete(path);
  });
}

export const LazyDashboard = lazyWithRetry("/");
export const LazyTimer = lazyWithRetry("/timer");
export const LazyHeatmap = lazyWithRetry("/heatmap");
export const LazySyllabus = lazyWithRetry("/syllabus");
export const LazyHistory = lazyWithRetry("/history");
export const LazyStatistics = lazyWithRetry("/statistics");
export const LazyLeaderboard = lazyWithRetry("/leaderboard");
export const LazySettings = lazyWithRetry("/settings");
export const LazyLogin = lazyWithRetry("/login");
export const LazySignup = lazyWithRetry("/signup");
export const LazyAdminLogin = lazyWithRetry("/admin/login");
export const LazyAdminDashboard = lazyWithRetry("/admin");
