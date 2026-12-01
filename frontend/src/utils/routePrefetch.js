import { lazy } from "react";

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

export function prefetchRoute(path) {
  const loader = loaders[path];
  if (!loader || prefetched.has(path)) return;
  prefetched.add(path);
  loader().catch(() => {
    prefetched.delete(path);
  });
}

export const LazyDashboard = lazy(loaders["/"]);
export const LazyTimer = lazy(loaders["/timer"]);
export const LazyHeatmap = lazy(loaders["/heatmap"]);
export const LazySyllabus = lazy(loaders["/syllabus"]);
export const LazyHistory = lazy(loaders["/history"]);
export const LazyStatistics = lazy(loaders["/statistics"]);
export const LazyLeaderboard = lazy(loaders["/leaderboard"]);
export const LazySettings = lazy(loaders["/settings"]);
export const LazyLogin = lazy(loaders["/login"]);
export const LazySignup = lazy(loaders["/signup"]);
export const LazyAdminLogin = lazy(loaders["/admin/login"]);
export const LazyAdminDashboard = lazy(loaders["/admin"]);
