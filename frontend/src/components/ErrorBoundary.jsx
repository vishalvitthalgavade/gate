import { Component } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { isChunkLoadError } from "../utils/routePrefetch";

const RELOAD_GUARD_KEY = "gate-error-auto-reload-at";

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("UI ErrorBoundary caught an error:", error, errorInfo);

    if (isChunkLoadError(error) && typeof window !== "undefined") {
      try {
        const lastReload = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
        if (!lastReload || Date.now() - lastReload > 15000) {
          sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
          window.location.reload();
        }
      } catch {
        // Ignore storage restrictions and show the fallback UI.
      }
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const chunkError = isChunkLoadError(this.state.error);
    const fullScreen = Boolean(this.props.fullScreen);

    return (
      <div
        className={`flex items-center justify-center p-4 ${
          fullScreen ? "min-h-screen bg-[#f6f7fb] dark:bg-[#090d16]" : "min-h-[60vh]"
        }`}
      >
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <AlertTriangle size={24} />
          </div>

          <h2 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
            {chunkError ? "New app version available" : "Something went wrong"}
          </h2>

          <p className="mt-2 text-xs leading-5 text-slate-600 dark:text-zinc-400">
            {chunkError
              ? "A page file updated in the background. Reload to get the latest version cleanly."
              : "This view ran into a problem. Your study timer and saved sessions are safe."}
          </p>

          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            {!chunkError && (
              <button
                type="button"
                onClick={this.handleRetry}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Try again
              </button>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-purple-500"
            >
              <RotateCcw size={14} />
              Reload app
            </button>
          </div>
        </div>
      </div>
    );
  }
}
