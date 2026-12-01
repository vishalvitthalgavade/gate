import { memo } from "react";
import { NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  Timer,
  BookOpen,
  History,
  Menu,
} from "lucide-react";
import { useTimerControls } from "../context/TimerContext";
import { prefetchRoute } from "../utils/routePrefetch";

const TABS = [
  { name: "Home", path: "/", icon: LayoutDashboard },
  { name: "Timer", path: "/timer", icon: Timer },
  { name: "Syllabus", path: "/syllabus", icon: BookOpen },
  { name: "History", path: "/history", icon: History },
];

function MobileBottomNav({ onOpenMenu }) {
  const { isRunning } = useTimerControls();

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="gate-mobile-bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-gray-200/80 bg-white/88 px-2 pt-1.5 backdrop-blur-xl dark:border-zinc-800/90 dark:bg-[#090d16]/90 md:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 items-center gap-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isTimerTab = tab.path === "/timer";

          return (
            <NavLink
              key={tab.path}
              to={tab.path}
              end={tab.path === "/"}
              onTouchStart={() => prefetchRoute(tab.path)}
              onMouseEnter={() => prefetchRoute(tab.path)}
              className={({ isActive }) =>
                `relative flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition-colors ${
                  isActive
                    ? "bg-purple-600/12 text-purple-600 dark:bg-purple-500/18 dark:text-purple-300"
                    : "text-gray-500 hover:text-gray-900 dark:text-zinc-400 dark:hover:text-white"
                }`
              }
            >
              <div className="relative">
                <Icon size={20} strokeWidth={2.1} />
                {isTimerTab && isRunning && (
                  <span
                    className="absolute -right-1.5 -top-1 h-2.5 w-2.5 rounded-full bg-green-500 ring-2 ring-white dark:ring-[#090d16]"
                    aria-label="Timer running"
                  />
                )}
              </div>
              <span className="truncate leading-none">{tab.name}</span>
            </NavLink>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open full menu"
          className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-semibold text-gray-500 transition-colors hover:text-gray-900 dark:text-zinc-400 dark:hover:text-white"
        >
          <Menu size={20} strokeWidth={2.1} />
          <span className="truncate leading-none">More</span>
        </button>
      </div>
    </nav>
  );
}

export default memo(MobileBottomNav);
