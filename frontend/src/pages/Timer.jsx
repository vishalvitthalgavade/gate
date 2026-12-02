import { memo, useEffect, useMemo, useRef, useState } from "react";

import {
  Timer as TimerIcon,
  Play,
  Pause,
  Square,
  RotateCcw,
  Settings,
  SkipForward,
  Maximize,
  Minimize,
  AlertTriangle,
  Quote,
  Shuffle,
  Smartphone,
  ShieldCheck,
  Target,
  X,
  ArrowRightLeft,
} from "lucide-react";

import { GATE_SYLLABUS } from "../data/syllabus";
import { useStudy } from "../context/useStudy";
import { useTheme } from "../context/ThemeContext";
import {
  getRemoteElapsedSeconds,
  useTimerControls,
  useTimerTick,
} from "../context/TimerContext";
import CustomSelect from "../components/CustomSelect";

const TARGET_GOAL_OPTIONS = [
  { label: "Open", minutes: 0 },
  { label: "30m", minutes: 30 },
  { label: "1h", minutes: 60 },
  { label: "2h", minutes: 120 },
  { label: "3h", minutes: 180 },
];

const POMODORO_PRESETS = [
  { label: "25 / 5 Classic", study: 25, shortBreak: 5, longBreak: 15, sessionsBeforeLongBreak: 4 },
  { label: "50 / 10 Deep Work", study: 50, shortBreak: 10, longBreak: 20, sessionsBeforeLongBreak: 3 },
  { label: "90 / 20 Exam Sim", study: 90, shortBreak: 20, longBreak: 30, sessionsBeforeLongBreak: 2 },
];

function formatTime(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

function formatShortTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${String(minutes).padStart(2, "0")}:${String(
    seconds
  ).padStart(2, "0")}`;
}

const RemoteElapsedText = memo(function RemoteElapsedText({ study }) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!study?.isRunning) return undefined;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [study?.isRunning, study?.syncedAtMs]);

  return <span>{formatTime(getRemoteElapsedSeconds(study, nowMs))}</span>;
});

const TimerConflictModal = memo(function TimerConflictModal({
  timerConflict,
  takeOverTimer,
  dismissTimerConflict,
}) {
  const activeStudy = timerConflict?.activeStudy || null;
  const isRemoteRunning = Boolean(activeStudy?.isRunning);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [action, setAction] = useState("continue");
  const [durationChoice, setDurationChoice] = useState("full");
  const [customMinutes, setCustomMinutes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isRemoteRunning) return undefined;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isRemoteRunning, activeStudy?.syncedAtMs]);

  const liveSeconds = getRemoteElapsedSeconds(activeStudy, nowMs);
  const maxMinutes = Math.max(0, Number((liveSeconds / 60).toFixed(2)));
  const customParsed = Number(customMinutes);
  const customSeconds =
    durationChoice === "custom" && customMinutes !== "" && Number.isFinite(customParsed)
      ? Math.round(customParsed * 60)
      : null;
  const isCustomInvalid =
    action !== "continue" &&
    durationChoice === "custom" &&
    (customSeconds === null || customSeconds < 0 || customSeconds > liveSeconds);

  const remoteSubject =
    activeStudy?.subject && activeStudy.subject !== "No subject"
      ? activeStudy.subject
      : "";
  const remoteTopic =
    activeStudy?.topic && activeStudy.topic !== "No topic"
      ? activeStudy.topic
      : "";

  async function handleConfirm() {
    if (submitting || isCustomInvalid) return;
    setError("");
    setSubmitting(true);
    try {
      let result;
      if (action === "continue") {
        result = await takeOverTimer({ action: "continue" });
      } else if (durationChoice === "full") {
        result = await takeOverTimer({ action, saveFullTime: true });
      } else if (durationChoice === "discard") {
        result = await takeOverTimer({ action, studiedSeconds: 0, saveFullTime: false });
      } else {
        result = await takeOverTimer({
          action,
          studiedSeconds: customSeconds,
          saveFullTime: false,
        });
      }

      if (!result?.ok) {
        setError(
          result?.data?.message ||
            "The other timer changed before takeover. Please try again."
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  const submitLabel = submitting
    ? "Updating…"
    : action === "continue"
      ? isRemoteRunning
        ? "Continue Here"
        : "Resume Here"
      : action === "stop_only"
        ? durationChoice === "discard"
          ? "Discard Remote"
          : "Stop & Save Remote"
        : durationChoice === "discard"
          ? "Discard & Start New"
          : "Save & Start New";

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-950 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <ArrowRightLeft size={19} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {isRemoteRunning
                ? "⏱️ Timer running on another device"
                : "⏸️ Paused timer on another device"}
            </h2>
            <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-zinc-400">
              Choose how you want to take control or handle that session.
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    isRemoteRunning
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {isRemoteRunning ? "● Live" : "⏸ Paused"}
                </span>
                <span className="text-[11px] font-medium text-slate-700 dark:text-zinc-300">
                  {activeStudy?.type || "Regular Timer"}
                </span>
              </div>
              <p className="mt-1.5 truncate text-xs font-medium text-slate-700 dark:text-zinc-300">
                {activeStudy?.ownerLabel || "Another tab or device"}
              </p>
              {(remoteSubject || remoteTopic) && (
                <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-zinc-400">
                  {[remoteSubject, remoteTopic].filter(Boolean).join(" • ")}
                </p>
              )}
            </div>
            <div className="shrink-0 text-right">
              <span className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                {formatTime(liveSeconds)}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 space-y-2">
          <button
            type="button"
            onClick={() => {
              setAction("continue");
              setError("");
            }}
            className={`w-full rounded-xl border p-3 text-left transition ${
              action === "continue"
                ? "border-purple-500 bg-purple-500/10"
                : "border-slate-200 hover:bg-slate-50 dark:border-zinc-800 dark:hover:bg-zinc-900/60"
            }`}
          >
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              {isRemoteRunning
                ? "🔄 Continue live timer here (Recommended)"
                : "▶️ Resume & continue that timer here"}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-400">
              Transfers ownership here without resetting {formatTime(liveSeconds)}.
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setAction("restart");
              setError("");
            }}
            className={`w-full rounded-xl border p-3 text-left transition ${
              action === "restart"
                ? "border-purple-500 bg-purple-500/10"
                : "border-slate-200 hover:bg-slate-50 dark:border-zinc-800 dark:hover:bg-zinc-900/60"
            }`}
          >
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              💾 Finish previous &amp; start fresh (00:00:00)
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-400">
              Saves or trims the other session, then starts a new timer here.
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setAction("stop_only");
              setError("");
            }}
            className={`w-full rounded-xl border p-3 text-left transition ${
              action === "stop_only"
                ? "border-purple-500 bg-purple-500/10"
                : "border-slate-200 hover:bg-slate-50 dark:border-zinc-800 dark:hover:bg-zinc-900/60"
            }`}
          >
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              ⏹️ Stop other timer only
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-400">
              Save or discard the remote timer without starting one here.
            </p>
          </button>
        </div>

        {action !== "continue" && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-900/50">
            <span className="block text-xs font-medium text-slate-700 dark:text-zinc-300">
              How much of the other timer should be saved?
            </span>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDurationChoice("full");
                  setError("");
                }}
                className={`rounded-lg border px-2 py-2 text-[11px] font-semibold transition ${
                  durationChoice === "full"
                    ? "border-purple-500 bg-purple-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                }`}
              >
                Full time
              </button>
              <button
                type="button"
                onClick={() => {
                  setDurationChoice("discard");
                  setError("");
                }}
                className={`rounded-lg border px-2 py-2 text-[11px] font-semibold transition ${
                  durationChoice === "discard"
                    ? "border-rose-500 bg-rose-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                }`}
              >
                Discard (0m)
              </button>
              <button
                type="button"
                onClick={() => {
                  setDurationChoice("custom");
                  if (customMinutes === "") {
                    setCustomMinutes(String(maxMinutes));
                  }
                  setError("");
                }}
                className={`rounded-lg border px-2 py-2 text-[11px] font-semibold transition ${
                  durationChoice === "custom"
                    ? "border-purple-500 bg-purple-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                }`}
              >
                Custom
              </button>
            </div>

            {durationChoice === "custom" && (
              <div className="mt-3">
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    max={maxMinutes}
                    step="0.1"
                    value={customMinutes}
                    onChange={(e) => {
                      setCustomMinutes(e.target.value);
                      setError("");
                    }}
                    placeholder={`0 – ${maxMinutes}`}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-20 text-sm text-slate-900 outline-none transition focus:border-purple-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                  />
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-500 dark:text-zinc-400">
                    minutes
                  </span>
                </div>
                <p className="mt-1.5 text-[10px] text-slate-500 dark:text-zinc-400">
                  Max allowed right now: {maxMinutes} min ({formatTime(liveSeconds)}).
                </p>
              </div>
            )}
          </div>
        )}

        {error && (
          <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={dismissTimerConflict}
            disabled={submitting}
            className="flex-1 rounded-xl border border-slate-300 px-4 py-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            Keep other timer
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting || isCustomInvalid}
            className="flex-1 rounded-xl bg-purple-600 px-4 py-3 text-xs font-semibold text-white transition hover:bg-purple-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
});

const MOTIVATIONAL_QUOTES = [
  // Attributions checked against the authors' works or institutional records.
   { text: "Success is the sum of small efforts, repeated day in and day out.", author: "Robert Collier" },

  { text: "The secret of getting ahead is getting started.", author: "Mark Twain" },

  { text: "It always seems impossible until it's done.", author: "Nelson Mandela" },

  { text: "Believe you can and you're halfway there.", author: "Theodore Roosevelt" },

  { text: "Don't watch the clock; do what it does. Keep going.", author: "Sam Levenson" },

  { text: "Success is not final, failure is not fatal: it is the courage to continue that counts.", author: "Winston Churchill" },

  { text: "Great things are done by a series of small things brought together.", author: "Vincent van Gogh" },

  { text: "The future depends on what you do today.", author: "Mahatma Gandhi" },

  { text: "Start where you are. Use what you have. Do what you can.", author: "Arthur Ashe" },

  { text: "You don't have to be great to start, but you have to start to be great.", author: "Zig Ziglar" },

  { text: "Hard work beats talent when talent doesn't work hard.", author: "Tim Notke" },

  { text: "Success usually comes to those who are too busy to be looking for it.", author: "Henry David Thoreau" },

  { text: "The difference between ordinary and extraordinary is that little extra.", author: "Jimmy Johnson" },

  { text: "If you want to achieve greatness, stop asking for permission.", author: "Unknown" },

  { text: "Don't limit your challenges. Challenge your limits.", author: "Jerry Dunn" },

  { text: "The pain of discipline is far less than the pain of regret.", author: "Unknown" },

  { text: "A little progress each day adds up to big results.", author: "Unknown" },

  { text: "Success is walking from failure to failure with no loss of enthusiasm.", author: "Winston Churchill" },

  { text: "Your limitation—it's only your imagination.", author: "Unknown" },

  { text: "Push yourself, because no one else is going to do it for you.", author: "Unknown" },

  { text: "Don't stop when you're tired. Stop when you're done.", author: "Unknown" },

  { text: "The harder you work for something, the greater you'll feel when you achieve it.", author: "Unknown" },

  { text: "Doubt kills more dreams than failure ever will.", author: "Suzy Kassem" },

  { text: "Success is liking yourself, liking what you do, and liking how you do it.", author: "Maya Angelou" },

  { text: "The expert in anything was once a beginner.", author: "Helen Hayes" },

  { text: "You miss 100% of the shots you don't take.", author: "Wayne Gretzky" },

  { text: "Do something today that your future self will thank you for.", author: "Sean Patrick Flanery" },

  { text: "The only person you are destined to become is the person you decide to be.", author: "Ralph Waldo Emerson" },

  { text: "Don't be afraid to give up the good to go for the great.", author: "John D. Rockefeller" },

  { text: "Success is not about being the best. It is about being better than you were yesterday.", author: "Unknown" },

  { text: "Focus on the step in front of you, not the whole staircase.", author: "Unknown" },

  { text: "Consistency is what transforms average into excellence.", author: "Unknown" },

  { text: "One day or day one. You decide.", author: "Paulo Coelho" },

  { text: "Your dreams don't work unless you do.", author: "John C. Maxwell" },

  { text: "Work hard in silence. Let your success make the noise.", author: "Frank Ocean" },

  { text: "The road to success and the road to failure are almost exactly the same. The difference is in how long you keep walking.", author: "Unknown" },

  { text: "Don't compare your beginning to someone else's middle.", author: "Jon Acuff" },

  { text: "The greatest glory in living lies not in never falling, but in rising every time we fall.", author: "Nelson Mandela" },

  { text: "You are capable of more than you know.", author: "Unknown" },

  { text: "Difficult roads often lead to beautiful destinations.", author: "Zig Ziglar" },

  { text: "The key is not to prioritize what's on your schedule, but to schedule your priorities.", author: "Stephen Covey" },

  { text: "If you can dream it, you can achieve it.", author: "Zig Ziglar" },

  { text: "Champions keep playing until they get it right.", author: "Billie Jean King" },

  { text: "The will to win means nothing without the will to prepare.", author: "Juma Ikangaa" },

  { text: "You have to fight through some bad days in order to earn some of the best days of your life.", author: "Unknown" },

  { text: "Every accomplishment starts with the decision to try.", author: "John F. Kennedy" },

  { text: "Don't count the days. Make the days count.", author: "Muhammad Ali" },

  { text: "I don't believe in motivation. I believe in discipline.", author: "Virat Kohli" },

  { text: "You have to be mentally strong and believe in yourself.", author: "Virat Kohli" },

  { text: "Self-belief and hard work will always earn you success.", author: "Virat Kohli" },

  { text: "Whatever you do, give it your 100 percent and don't worry about the result.", author: "Virat Kohli" },

  { text: "I like to be myself, and I don't pretend.", author: "Virat Kohli" },

  { text: "You have to accept failure to get better.", author: "Virat Kohli" },

  { text: "Every time I go out there, I want to give my best and make a difference.", author: "Virat Kohli" },

  { text: "The hunger to improve has to remain, no matter how much you achieve.", author: "Virat Kohli" },

  { text: "If you stay focused on your process, the results will take care of themselves.", author: "Virat Kohli" },

  { text: "Fitness is not about being better than someone else. It's about being better than you used to be.", author: "Virat Kohli" },

  { text: "You need to believe in yourself when nobody else does.", author: "Virat Kohli" },

  { text: "Keep working hard, keep believing, and keep improving every single day.", author: "Virat Kohli" },

  { text: "The biggest motivation is to keep getting better at what you do.", author: "Virat Kohli" },

  { text: "Don't let one bad day define your journey.", author: "Unknown" }
];

const ALL_SUBJECT_OPTIONS = [
  { value: "", label: "Select Subject (optional)" },
  ...Object.keys(GATE_SYLLABUS).map((subject) => ({ value: subject, label: subject })),
];

const MotivationalQuoteSection = memo(function MotivationalQuoteSection({ isDark }) {
  const [quoteIndex, setQuoteIndex] = useState(() =>
    Math.floor(Math.random() * MOTIVATIONAL_QUOTES.length)
  );

  return (
    <section
      aria-label="Motivational quote"
      className={`relative mt-5 overflow-hidden rounded-2xl border p-5 sm:mt-6 sm:p-7 ${
        isDark
          ? "border-purple-500/20 bg-gradient-to-br from-purple-950/30 via-zinc-900/70 to-zinc-950"
          : "border-purple-100 bg-gradient-to-br from-purple-50 via-white to-slate-50"
      }`}
    >
      <div className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-purple-500/10 blur-3xl" />
      <div className="relative mx-auto flex max-w-3xl flex-col items-center text-center">
        <div className={`mb-3.5 flex h-10 w-10 items-center justify-center rounded-full sm:mb-4 ${isDark ? "bg-purple-500/15 text-purple-300" : "bg-purple-100 text-purple-600"}`}>
          <Quote size={18} aria-hidden="true" />
        </div>

        <p className={`text-[11px] font-semibold uppercase tracking-[0.2em] sm:text-xs ${isDark ? "text-purple-300/80" : "text-purple-600"}`}>
          ✨ Focus thought
        </p>

        <blockquote
          key={quoteIndex}
          className={`mt-3 max-w-2xl text-base font-medium leading-relaxed sm:mt-4 sm:text-2xl ${isDark ? "text-white" : "text-slate-900"}`}
        >
          “{MOTIVATIONAL_QUOTES[quoteIndex].text}”
        </blockquote>

        <div className="mt-3.5 flex items-center justify-center gap-2 sm:mt-4">
          <p className={`text-xs sm:text-sm ${isDark ? "text-zinc-400" : "text-slate-500"}`}>
            — {MOTIVATIONAL_QUOTES[quoteIndex].author}
          </p>
          <span
            aria-label={`Quote number ${quoteIndex + 1}`}
            className={`text-[10px] font-medium tracking-wide ${isDark ? "text-zinc-600" : "text-slate-400"}`}
          >
            #{quoteIndex + 1}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            setQuoteIndex((current) => {
              if (MOTIVATIONAL_QUOTES.length <= 1) return current;
              let next = Math.floor(Math.random() * MOTIVATIONAL_QUOTES.length);
              while (next === current) {
                next = Math.floor(Math.random() * MOTIVATIONAL_QUOTES.length);
              }
              return next;
            });
          }}
          aria-label="Show another motivational quote"
          title="New motivational quote"
          className={`mt-5 flex h-11 w-11 items-center justify-center rounded-full border shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md active:scale-95 focus:outline-none focus:ring-2 focus:ring-purple-500/40 sm:mt-6 sm:h-12 sm:w-12 ${
            isDark
              ? "border-purple-400/30 bg-purple-500/10 text-purple-300 hover:bg-purple-500/20"
              : "border-purple-200 bg-white text-purple-600 hover:bg-purple-50"
          }`}
        >
          <Shuffle size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
});

const TimerTitleSync = memo(function TimerTitleSync() {
  const { timerMode, pomodoroRunning, simpleRunning } = useTimerControls();
  const { pomodoroSeconds, simpleSeconds } = useTimerTick();

  useEffect(() => {
    if (timerMode === "pomodoro" && pomodoroRunning) {
      document.title = `${formatShortTime(pomodoroSeconds)} • GATE CSE`;
    } else if (timerMode === "simple" && simpleRunning) {
      document.title = `${formatShortTime(simpleSeconds)} • GATE CSE`;
    } else {
      document.title = "GATE CSE Tracker";
    }

    return () => {
      document.title = "GATE CSE Tracker";
    };
  }, [
    timerMode,
    pomodoroRunning,
    pomodoroSeconds,
    simpleRunning,
    simpleSeconds,
  ]);

  return null;
});

const SimpleTimerDigits = memo(function SimpleTimerDigits({
  simpleRunning,
  zenMode,
  isFullscreen,
  targetMinutes,
}) {
  const { simpleSeconds } = useTimerTick();
  const targetSeconds = targetMinutes > 0 ? targetMinutes * 60 : 0;
  const targetProgress = targetSeconds > 0
    ? Math.min(100, Math.round((simpleSeconds / targetSeconds) * 100))
    : 0;
  const targetReached = targetSeconds > 0 && simpleSeconds >= targetSeconds;

  return (
    <>
      <div
        className={`whitespace-nowrap font-bold tabular-nums tracking-tight text-slate-900 dark:text-white gate-timer-digits transition-all duration-300 ${
          simpleRunning ? "gate-timer-live" : ""
        } ${
          zenMode ? "gate-zen-blur select-none" : ""
        } ${
          isFullscreen
            ? "text-[clamp(3.25rem,14vw,11rem)] leading-none text-white"
            : "text-[clamp(2.6rem,13vw,4.5rem)] leading-none"
        }`}
        aria-label={zenMode ? "Timer hidden in Zen mode" : `Elapsed time ${formatTime(simpleSeconds)}`}
      >
        {formatTime(simpleSeconds)}
      </div>

      {targetSeconds > 0 && !isFullscreen && (
        <div className="mx-auto mt-4 max-w-xs">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium">
            <span className={targetReached ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500 dark:text-zinc-400"}>
              {targetReached ? "🎉 Session target reached!" : `🎯 Target: ${targetMinutes >= 60 ? `${targetMinutes / 60}h` : `${targetMinutes}m`}`}
            </span>
            <span className="tabular-nums text-purple-600 dark:text-purple-400">
              {targetProgress}%
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                targetReached
                  ? "bg-emerald-500"
                  : "bg-gradient-to-r from-purple-500 to-violet-600"
              }`}
              style={{ width: `${targetProgress}%` }}
            />
          </div>
        </div>
      )}
    </>
  );
});

const SimpleSaveButton = memo(function SimpleSaveButton({ onSave, isFullscreen }) {
  const { simpleSeconds } = useTimerTick();

  return (
    <button
      type="button"
      onClick={onSave}
      disabled={simpleSeconds === 0}
      className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 sm:px-5 ${
        isFullscreen
          ? "border border-zinc-800 bg-zinc-900 text-white hover:bg-zinc-800"
          : "bg-slate-200 text-slate-900 hover:bg-slate-300 dark:bg-zinc-800 dark:text-white dark:hover:bg-zinc-700"
      }`}
    >
      <Square size={18} />
      Save
    </button>
  );
});

const PomodoroTimerDigits = memo(function PomodoroTimerDigits({
  pomodoroRunning,
  zenMode,
  isFullscreen,
  phaseTotalSeconds,
}) {
  const { pomodoroSeconds } = useTimerTick();
  const safeTotal = Math.max(1, Number(phaseTotalSeconds) || 1);
  const progress = Math.min(
    100,
    Math.max(0, Math.round(((safeTotal - pomodoroSeconds) / safeTotal) * 100))
  );

  return (
    <>
      <div
        className={`whitespace-nowrap font-bold tabular-nums tracking-tight text-slate-900 dark:text-white gate-timer-digits transition-all duration-300 ${
          pomodoroRunning ? "gate-timer-live" : ""
        } ${
          zenMode ? "gate-zen-blur select-none" : ""
        } ${
          isFullscreen
            ? "text-[clamp(3.75rem,16vw,12rem)] leading-none text-white"
            : "text-[clamp(3.25rem,16vw,5.75rem)] leading-none"
        }`}
        aria-label={zenMode ? "Timer hidden in Zen mode" : `Remaining time ${formatShortTime(pomodoroSeconds)}`}
      >
        {formatShortTime(pomodoroSeconds)}
      </div>

      {!isFullscreen && (
        <div className="mx-auto mt-4 max-w-xs">
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-purple-500 to-violet-600 transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}
    </>
  );
});

function Timer() {
  const { theme } = useTheme();
  const { pomodoroSettings, updatePomodoroSettings } = useStudy();
  const {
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
  } = useTimerControls();

  const isDark = theme === "dark";
  const [showSettings, setShowSettings] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [keepScreenOn, setKeepScreenOn] = useState(false);
  const [targetMinutes, setTargetMinutes] = useState(() => {
    try {
      return Number(localStorage.getItem("gate-timer-target-mins") || 0) || 0;
    } catch {
      return 0;
    }
  });
  const timerCardRef = useRef(null);
  const wakeLockRef = useRef(null);
  const usedNativeFullscreenRef = useRef(false);
  const keepScreenOnRef = useRef(keepScreenOn);
  const isFullscreenRef = useRef(isFullscreen);
  useEffect(() => {
    keepScreenOnRef.current = keepScreenOn;
  }, [keepScreenOn]);
  useEffect(() => {
    isFullscreenRef.current = isFullscreen;
  }, [isFullscreen]);
  const [remoteContinuing, setRemoteContinuing] = useState(false);
  const wakeLockSupported = typeof navigator !== "undefined" && "wakeLock" in navigator;

  const availableTopics = useMemo(() => {
    if (!selectedSubject) {
      return [];
    }

    return Object.values(GATE_SYLLABUS[selectedSubject] || {}).flat();
  }, [selectedSubject]);

  const topicOptions = useMemo(
    () => [
      { value: "", label: selectedSubject ? "Select Topic" : "Select subject first" },
      ...availableTopics.map((topic) => ({ value: topic, label: topic })),
    ],
    [availableTopics, selectedSubject]
  );

  async function handleQuickContinueRemote() {
    if (!remoteActiveStudy || remoteContinuing) return;
    setRemoteContinuing(true);
    try {
      const result = await takeOverTimer({ action: "continue" });
      if (!result?.ok) {
        openTimerConflict(remoteActiveStudy);
      }
    } finally {
      setRemoteContinuing(false);
    }
  }

  function getNativeFullscreenElement() {
    if (typeof document === "undefined") return null;
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  async function exitFullscreenMode() {
    usedNativeFullscreenRef.current = false;
    setIsFullscreen(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
        await document.webkitExitFullscreen();
      }
    } catch (error) {
      console.warn("Exit fullscreen error:", error);
    }
  }

  async function toggleFullscreen() {
    if (getNativeFullscreenElement() || isFullscreenRef.current) {
      await exitFullscreenMode();
      return;
    }

    // Activate pure-black fullscreen immediately so mobile Safari / PWAs without
    // Fullscreen API support still enter a full-viewport black focus screen.
    setIsFullscreen(true);
    usedNativeFullscreenRef.current = false;

    const timerCard = timerCardRef.current;
    if (!timerCard) return;

    try {
      if (typeof timerCard.requestFullscreen === "function") {
        try {
          await timerCard.requestFullscreen({ navigationUI: "hide" });
        } catch {
          await timerCard.requestFullscreen();
        }
        usedNativeFullscreenRef.current = Boolean(getNativeFullscreenElement());
      } else if (typeof timerCard.webkitRequestFullscreen === "function") {
        await timerCard.webkitRequestFullscreen();
        usedNativeFullscreenRef.current = Boolean(getNativeFullscreenElement());
      }
    } catch (error) {
      // Keep fallback pure-black fullscreen active if native fullscreen is blocked.
      usedNativeFullscreenRef.current = false;
      console.warn("Native fullscreen unavailable, using fallback:", error);
    }
  }

  const requestScreenWakeLock = async () => {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) {
      return;
    }

    if (wakeLockRef.current) {
      return;
    }

    try {
      wakeLockRef.current = await navigator.wakeLock.request("screen");
      wakeLockRef.current.addEventListener("release", () => {
        wakeLockRef.current = null;
      });
      return true;
    } catch (error) {
      // Wake Lock can be denied by the browser/OS or unavailable in a
      // particular installed-PWA environment. Fullscreen still works.
      console.warn("Screen wake lock unavailable:", error);
      return false;
    }
  };

  const releaseScreenWakeLock = async () => {
    try {
      await wakeLockRef.current?.release();
    } catch {
      // Ignore release failures.
    } finally {
      wakeLockRef.current = null;
    }
  };

  async function toggleKeepScreenOn() {
    if (keepScreenOn) {
      setKeepScreenOn(false);
      if (!getNativeFullscreenElement() && !isFullscreenRef.current) {
        await releaseScreenWakeLock();
      }
    } else {
      const ok = await requestScreenWakeLock();
      if (ok) {
        setKeepScreenOn(true);
      }
    }
  }

  function handleTargetChange(minutes) {
    setTargetMinutes(minutes);
    try {
      localStorage.setItem("gate-timer-target-mins", String(minutes));
    } catch {
      // Ignore storage failures.
    }
  }

  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    document.documentElement.classList.toggle("gate-timer-fs", isFullscreen);

    if (isFullscreen || keepScreenOnRef.current) {
      void requestScreenWakeLock();
    } else {
      void releaseScreenWakeLock();
    }

    return () => {
      document.documentElement.classList.remove("gate-timer-fs");
    };
  }, [isFullscreen]);

  useEffect(() => {
    async function handleFullscreenChange() {
      const nativeActive = Boolean(
        document.fullscreenElement || document.webkitFullscreenElement
      );
      if (nativeActive) {
        usedNativeFullscreenRef.current = true;
        setIsFullscreen(true);
      } else if (usedNativeFullscreenRef.current) {
        usedNativeFullscreenRef.current = false;
        setIsFullscreen(false);
      }
    }

    async function handleVisibilityChange() {
      // Browsers can release a Wake Lock when the document becomes hidden.
      // Re-acquire it when the fullscreen or keep-awake timer becomes visible again.
      if (
        !document.hidden &&
        (document.fullscreenElement ||
          document.webkitFullscreenElement ||
          isFullscreenRef.current ||
          keepScreenOnRef.current)
      ) {
        await requestScreenWakeLock();
      }
    }

    function handleEscapeKey(event) {
      if (event.key === "Escape" && isFullscreenRef.current && !getNativeFullscreenElement()) {
        usedNativeFullscreenRef.current = false;
        setIsFullscreen(false);
      }
    }

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("keydown", handleEscapeKey);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("keydown", handleEscapeKey);
      if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      }
      releaseScreenWakeLock();
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(event) {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (event.code !== "Space") {
        return;
      }

      event.preventDefault();

      if (timerMode === "simple") {
        if (simpleRunning) {
          pauseSimpleTimer();
        } else {
          startSimpleTimer();
        }
      } else if (pomodoroRunning) {
        pausePomodoro();
      } else {
        startPomodoro();
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [
    pausePomodoro,
    pauseSimpleTimer,
    pomodoroRunning,
    simpleRunning,
    startPomodoro,
    startSimpleTimer,
    timerMode,
  ]);

  return (
    <div
      className={`min-h-full w-full overflow-x-hidden transition-colors duration-300 ${
        isDark
          ? "text-white"
          : "text-slate-900"
      }`}
    >
      <TimerTitleSync />
      {timerConflict && (
        <TimerConflictModal
          key={timerConflict.activeStudy?.id || timerConflict.mode}
          timerConflict={timerConflict}
          takeOverTimer={takeOverTimer}
          dismissTimerConflict={dismissTimerConflict}
        />
      )}

      <div className="mx-auto w-full max-w-5xl px-0.5 py-1 sm:px-4 sm:py-4 lg:px-6">
        <div className="mb-4 sm:mb-6">
          <div className="flex items-center gap-3">
            <div className="shrink-0 rounded-xl bg-purple-600/15 p-2.5 sm:p-3">
              <TimerIcon
                size={22}
                className="text-purple-400 sm:hidden"
              />
              <TimerIcon
                size={24}
                className="hidden text-purple-400 sm:block"
              />
            </div>

            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white sm:text-3xl">
                Study Timer
              </h1>
              <p className="mt-0.5 text-xs leading-5 text-slate-500 dark:text-zinc-500 sm:mt-1 sm:text-sm">
                <span className="hidden sm:inline">Press Space to start or pause. </span>
                The timer keeps running if you leave this page.
              </p>
            </div>
          </div>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-white p-1.5 dark:border-zinc-800 dark:bg-zinc-900/60 sm:mb-6 sm:gap-2 sm:p-2">
          <button
            type="button"
            onClick={() => changeTimerMode("simple")}
            className={`min-h-11 rounded-lg px-2 py-2.5 text-xs font-semibold transition active:scale-[0.98] sm:px-3 sm:py-3 sm:text-sm ${
              timerMode === "simple"
                ? "bg-purple-600 text-white"
                : "text-slate-600 hover:bg-slate-200 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
            }`}
          >
            ⏱️ Simple Timer
          </button>

          <button
            type="button"
            onClick={() => changeTimerMode("pomodoro")}
            className={`min-h-11 rounded-lg px-2 py-2.5 text-xs font-semibold transition active:scale-[0.98] sm:px-3 sm:py-3 sm:text-sm ${
              timerMode === "pomodoro"
                ? "bg-purple-600 text-white"
                : "text-slate-600 hover:bg-slate-200 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
            }`}
          >
            🍅 Pomodoro
          </button>
        </div>

        <div className="mb-4 grid grid-cols-1 gap-3 sm:mb-6 sm:grid-cols-2 sm:gap-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-zinc-300 sm:mb-2 sm:text-sm">
              Subject
            </label>
            <CustomSelect
              ariaLabel="Subject"
              value={selectedSubject}
              onChange={handleSubjectChange}
              placeholder="Select Subject (optional)"
              options={ALL_SUBJECT_OPTIONS}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-zinc-300 sm:mb-2 sm:text-sm">
              Topic
            </label>
            <CustomSelect
              ariaLabel="Topic"
              value={selectedTopic}
              onChange={setSelectedTopic}
              disabled={!selectedSubject}
              placeholder={selectedSubject ? "Select Topic" : "Select subject first"}
              options={topicOptions}
            />
          </div>
        </div>

        {autoResetNotice && (
          <div
            role="status"
            className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs leading-5 text-amber-900 dark:text-amber-200 sm:text-sm"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <p className="font-semibold">Timer automatically reset to 00:00:00</p>
                <p className="mt-0.5 opacity-90">
                  Your previous session was running for more than 10 hours, so it was stopped and cleared to avoid saving unattended time.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissAutoResetNotice}
              aria-label="Dismiss timer reset notice"
              className="shrink-0 rounded-lg p-1.5 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {ownershipLostNotice && (
          <div
            role="status"
            className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs leading-5 text-sky-900 dark:text-sky-200 sm:p-4 sm:text-sm"
          >
            <div className="flex items-start gap-2.5">
              <ArrowRightLeft size={17} className="mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" />
              <div>
                <p className="font-semibold">
                  Control moved to {ownershipLostNotice.ownerLabel}
                </p>
                <p className="mt-0.5 opacity-90">
                  This tab stopped automatically so your study time isn&apos;t double-counted.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissOwnershipLostNotice}
              aria-label="Dismiss control change notice"
              className="shrink-0 rounded-lg p-1.5 text-sky-700 hover:bg-sky-500/15 dark:text-sky-300"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {remoteActiveStudy && !isRunning && (
          <div
            role="status"
            className="mb-4 flex flex-col gap-3 rounded-2xl border border-purple-500/30 bg-purple-500/10 p-3.5 text-xs text-slate-800 dark:text-zinc-200 sm:flex-row sm:items-center sm:justify-between sm:p-4"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    remoteActiveStudy.isRunning
                      ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                      : "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {remoteActiveStudy.isRunning ? "● Active elsewhere" : "⏸ Paused elsewhere"}
                </span>
                <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                  <RemoteElapsedText study={remoteActiveStudy} />
                </span>
                <span className="text-[11px] font-medium text-slate-600 dark:text-zinc-400">
                  {remoteActiveStudy.type || "Regular Timer"}
                </span>
              </div>
              <p className="mt-1 truncate text-xs text-slate-700 dark:text-zinc-300">
                {remoteActiveStudy.ownerLabel || "Another tab or device"}
                {remoteActiveStudy.subject && remoteActiveStudy.subject !== "No subject"
                  ? ` • ${remoteActiveStudy.subject}`
                  : ""}
                {remoteActiveStudy.topic && remoteActiveStudy.topic !== "No topic"
                  ? ` (${remoteActiveStudy.topic})`
                  : ""}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleQuickContinueRemote}
                disabled={remoteContinuing}
                className="flex-1 rounded-xl bg-purple-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-purple-500 disabled:opacity-50 sm:flex-initial"
              >
                {remoteContinuing ? "Moving…" : "🔄 Continue here"}
              </button>
              <button
                type="button"
                onClick={() => openTimerConflict(remoteActiveStudy)}
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 sm:flex-initial"
              >
                Options…
              </button>
            </div>
          </div>
        )}

        <div
          ref={timerCardRef}
          className={
            isFullscreen
              ? "gate-timer-fullscreen flex w-full items-center justify-center bg-black text-white"
              : `relative rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl transition-all duration-300 dark:border-zinc-800 dark:bg-zinc-900/50 sm:p-8 ${
                  isRunning ? "gate-timer-card-live" : ""
                }`
          }
        >
          <div
            className={`absolute inset-x-3 z-20 flex flex-wrap items-center justify-between gap-2 sm:inset-x-4 ${
              isFullscreen ? "top-4 sm:top-5" : "top-3 sm:top-4"
            }`}
          >
            {!isFullscreen && (
              <span
                className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400 sm:inline-flex"
                title="Timers running longer than 10 hours reset to 0 automatically"
              >
                <ShieldCheck size={14} className="text-purple-500 dark:text-purple-400" />
                10h auto-stop guard
              </span>
            )}

            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {wakeLockSupported && (
                <button
                  type="button"
                  onClick={toggleKeepScreenOn}
                  aria-pressed={keepScreenOn}
                  title={keepScreenOn ? "Allow screen to sleep" : "Keep screen awake while studying"}
                  className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold backdrop-blur transition hover:border-purple-500/50 sm:px-3 ${
                    keepScreenOn
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : isFullscreen
                        ? "border-zinc-800 bg-zinc-950/90 text-zinc-300 hover:text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-300 dark:hover:text-white"
                  }`}
                >
                  <Smartphone size={15} />
                  <span className="hidden sm:inline">{keepScreenOn ? "Awake On" : "Keep Awake"}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setZenMode((value) => !value)}
                aria-pressed={zenMode}
                title={zenMode ? "Show timer" : "Zen mode — blur timer"}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold backdrop-blur transition hover:border-purple-500/50 ${
                  zenMode
                    ? "border-purple-500/60 bg-purple-600/15 text-purple-700 dark:text-purple-300"
                    : isFullscreen
                      ? "border-zinc-800 bg-zinc-950/90 text-zinc-300 hover:text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-300 dark:hover:text-white"
                }`}
              >
                <span className="hidden sm:inline">{zenMode ? "Zen On" : "Zen Mode"}</span>
                <span className="sm:hidden">Zen</span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                title={isFullscreen ? "Exit fullscreen" : "Fullscreen timer"}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold backdrop-blur transition hover:border-purple-500/50 ${
                  isFullscreen
                    ? "border-zinc-800 bg-zinc-950/90 text-zinc-200 hover:bg-zinc-900 hover:text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-300 dark:hover:text-white"
                }`}
              >
                {isFullscreen ? (
                  <>
                    <Minimize size={17} />
                    <span className="hidden sm:inline">Exit Fullscreen</span>
                  </>
                ) : (
                  <>
                    <Maximize size={17} />
                    <span className="hidden sm:inline">Fullscreen</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {restoring && (
            <div className="pointer-events-none absolute left-1/2 top-3.5 z-10 -translate-x-1/2 rounded-full border border-slate-200 bg-slate-50/90 px-3 py-1 text-[11px] font-medium text-slate-500 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-400 sm:top-4">
              ⏳ Syncing…
            </div>
          )}

          <div className={`w-full ${isFullscreen ? "max-w-5xl" : ""} timer-landscape-content`}>
            {timerMode === "simple" && (
              <div className="w-full pt-12 text-center sm:pt-10">
                <p className={`mb-3 text-[11px] uppercase tracking-[0.18em] sm:mb-4 sm:text-sm sm:tracking-widest ${isFullscreen ? "text-zinc-400" : "text-slate-500 dark:text-zinc-400"}`}>
                  Regular Study Timer
                </p>

                <SimpleTimerDigits
                  simpleRunning={simpleRunning}
                  zenMode={zenMode}
                  isFullscreen={isFullscreen}
                  targetMinutes={targetMinutes}
                />

                <p className={`mx-auto mt-3 max-w-full truncate px-2 text-xs sm:mt-4 sm:text-sm ${isFullscreen ? "text-zinc-400" : "text-slate-600 dark:text-zinc-400"}`}>
                  {selectedSubject
                    ? `${selectedSubject}${
                        selectedTopic ? ` • ${selectedTopic}` : ""
                      }`
                    : "No subject selected"}
                </p>

                {!isFullscreen && (
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
                    <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                      <Target size={12} /> Goal:
                    </span>
                    {TARGET_GOAL_OPTIONS.map((option) => (
                      <button
                        key={option.minutes}
                        type="button"
                        onClick={() => handleTargetChange(option.minutes)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                          targetMinutes === option.minutes
                            ? "border-purple-500/40 bg-purple-600/15 text-purple-700 dark:text-purple-300"
                            : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400 dark:hover:text-white"
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="timer-action-row mt-6 grid grid-cols-2 gap-2.5 sm:mt-8 sm:flex sm:justify-center sm:gap-3">
                  {!simpleRunning ? (
                    <button
                      type="button"
                      onClick={startSimpleTimer}
                      disabled={pomodoroRunning}
                      className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-purple-600/15 transition hover:bg-purple-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 sm:px-5"
                    >
                      <Play size={18} />
                      Start
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={pauseSimpleTimer}
                      className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-yellow-500 px-4 py-3 text-sm font-semibold text-slate-900 transition hover:bg-yellow-400 active:scale-[0.98] sm:px-5"
                    >
                      <Pause size={18} />
                      Pause
                    </button>
                  )}

                  <SimpleSaveButton onSave={stopSimpleTimer} isFullscreen={isFullscreen} />

                  <button
                    type="button"
                    onClick={resetSimpleTimer}
                    className={`col-span-2 flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition active:scale-[0.98] sm:col-span-1 sm:px-5 ${
                      isFullscreen
                        ? "border-zinc-800 bg-zinc-950 text-zinc-200 hover:bg-zinc-900 hover:text-white"
                        : "border-slate-300 text-slate-700 hover:bg-slate-200 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                    }`}
                  >
                    <RotateCcw size={18} />
                    Reset
                  </button>
                </div>
              </div>
            )}

            {timerMode === "pomodoro" && (
              <div className="w-full pt-12 text-center sm:pt-10">
                <div className="mb-4 flex items-center justify-center gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wider ${
                      isFullscreen
                        ? "bg-purple-500/20 text-purple-300"
                        : "bg-purple-500/10 text-purple-600 dark:text-purple-400"
                    }`}
                  >
                    {pomodoroMode === "study"
                      ? "🎯 Focus"
                      : pomodoroMode === "shortBreak"
                        ? "☕ Short Break"
                        : "🌿 Long Break"}
                  </span>
                </div>

                <PomodoroTimerDigits
                  pomodoroRunning={pomodoroRunning}
                  zenMode={zenMode}
                  isFullscreen={isFullscreen}
                  phaseTotalSeconds={
                    (pomodoroMode === "study"
                      ? pomodoroSettings.study
                      : pomodoroMode === "shortBreak"
                        ? pomodoroSettings.shortBreak
                        : pomodoroSettings.longBreak) * 60
                  }
                />

                <p className={`mx-auto mt-3 max-w-full truncate px-2 text-xs sm:mt-4 sm:text-sm ${isFullscreen ? "text-zinc-400" : "text-slate-600 dark:text-zinc-400"}`}>
                  Completed: {completedPomodoros} pomodoros
                </p>

                <div className="timer-action-row mt-6 grid grid-cols-2 gap-2.5 sm:mt-8 sm:flex sm:justify-center sm:gap-3">
                  {!pomodoroRunning ? (
                    <button
                      type="button"
                      onClick={startPomodoro}
                      disabled={simpleRunning}
                      className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-purple-600/15 transition hover:bg-purple-500 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 sm:px-5"
                    >
                      <Play size={18} />
                      Start
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={pausePomodoro}
                      className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-yellow-500 px-4 py-3 text-sm font-semibold text-slate-900 transition hover:bg-yellow-400 active:scale-[0.98] sm:px-5"
                    >
                      <Pause size={18} />
                      Pause
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={skipPomodoro}
                    className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition ${
                      isFullscreen
                        ? "border border-zinc-800 bg-zinc-900 text-white hover:bg-zinc-800"
                        : "bg-slate-200 text-slate-900 hover:bg-slate-300 dark:bg-zinc-800 dark:text-white dark:hover:bg-zinc-700"
                    }`}
                  >
                    <SkipForward size={18} />
                    Skip
                  </button>

                  <button
                    type="button"
                    onClick={resetPomodoro}
                    className={`col-span-2 flex min-h-11 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition active:scale-[0.98] sm:col-span-1 sm:px-5 ${
                      isFullscreen
                        ? "border-zinc-800 bg-zinc-950 text-zinc-200 hover:bg-zinc-900 hover:text-white"
                        : "border-slate-300 text-slate-700 hover:bg-slate-200 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
                    }`}
                  >
                    <RotateCcw size={18} />
                    Reset
                  </button>
                </div>

                {!isFullscreen && (
                  <div className="mt-6 border-t border-slate-200 pt-5 dark:border-zinc-800 sm:mt-8 sm:pt-6">
                  <button
                    type="button"
                    onClick={() => setShowSettings(!showSettings)}
                    className="mx-auto flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 active:scale-[0.98] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white"
                  >
                    <Settings size={16} />
                    Pomodoro Settings
                  </button>

                  {showSettings && (
                    <div className="mx-auto mt-5 max-w-2xl space-y-4 text-left">
                      <div className="flex flex-wrap items-center justify-center gap-2">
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
                              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-45 ${
                                active
                                  ? "border-purple-500/40 bg-purple-600/15 text-purple-700 dark:text-purple-300"
                                  : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:gap-4">
                        <SettingInput
                          label="Study (min)"
                          value={pomodoroSettings.study}
                          onChange={(value) =>
                            updatePomodoroSettings({ study: value })
                          }
                          disabled={isRunning}
                        />
                        <SettingInput
                          label="Short Break"
                          value={pomodoroSettings.shortBreak}
                          onChange={(value) =>
                            updatePomodoroSettings({ shortBreak: value })
                          }
                          disabled={isRunning}
                        />
                        <SettingInput
                          label="Long Break"
                          value={pomodoroSettings.longBreak}
                          onChange={(value) =>
                            updatePomodoroSettings({ longBreak: value })
                          }
                          disabled={isRunning}
                        />
                        <SettingInput
                          label="Sessions / Long"
                          value={pomodoroSettings.sessionsBeforeLongBreak}
                          onChange={(value) =>
                            updatePomodoroSettings({
                              sessionsBeforeLongBreak: value,
                            })
                          }
                          disabled={isRunning}
                        />
                      </div>
                    </div>
                  )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        <MotivationalQuoteSection isDark={isDark} />
      </div>
    </div>
  );
}

function SettingInput({ label, value, onChange, disabled }) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm text-slate-600 dark:text-zinc-400">
        {label}
      </span>
      <input
        type="number"
        min="1"
        value={value}
        disabled={disabled}
        onChange={(e) =>
          onChange(Math.max(1, Number(e.target.value) || 1))
        }
        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none focus:border-purple-500 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-white"
      />
    </label>
  );
}

export default Timer;
