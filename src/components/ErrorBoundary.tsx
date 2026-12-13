import React, { ReactNode } from "react";
import { AlertTriangle, RefreshCw, Trash2 } from "lucide-react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: any;
}

export class ErrorBoundary extends (React.Component as new (props: Props) => any) {
  public state: State;
  public props: Props;

  constructor(props: Props) {
    super(props);
    this.props = props;
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null
    };
  }

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: any) {
    console.error("[Engez ErrorBoundary] Uncaught React Error:", error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleClearCacheAndReload = () => {
    try {
      localStorage.removeItem("engez_chat_threads_v3");
      localStorage.removeItem("engez_active_thread_id_v3");
      sessionStorage.clear();
    } catch (e) {
      console.warn("Could not clear storage:", e);
    }
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      const isQuotaError = 
        this.state.error?.name === "QuotaExceededError" ||
        this.state.error?.message?.includes("quota") ||
        this.state.error?.message?.includes("exceeded the quota");

      return (
        <div className="flex min-h-screen w-full items-center justify-center bg-canvas p-4 font-sans text-ink">
          <div role="alert" className="w-full max-w-md rounded-2xl border border-line bg-card p-6 text-center shadow-md sm:p-8">
            <div className="mx-auto grid size-12 place-items-center rounded-full border border-line-strong bg-well text-accent-text">
              <AlertTriangle size={22} />
            </div>

            <h1 className="mt-5 font-serif text-[26px] font-normal leading-tight text-ink">
              {isQuotaError ? "This device is out of storage" : "Something went wrong"}
            </h1>
            <p className="mx-auto mt-2 max-w-[38ch] text-sm leading-relaxed text-ink-2">
              {isQuotaError
                ? "A large file or image filled the space this browser gives the app. Clearing the chat history frees it up. Your tasks and settings stay."
                : "The page hit an unexpected problem. Reloading usually fixes it, and your tasks and settings stay saved on this device."}
            </p>

            {this.state.error && (
              <details className="mt-4 rounded-lg border border-line bg-well px-3 py-2 text-left text-xs text-ink-3">
                <summary className="cursor-pointer text-ink-2">Technical details</summary>
                <p className="mt-2 max-h-28 overflow-auto break-words font-mono">
                  {this.state.error.message || String(this.state.error)}
                </p>
              </details>
            )}

            <div className="mt-6 flex flex-col items-stretch gap-2 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 text-sm font-medium text-on-accent transition-colors duration-150 hover:bg-accent-hover active:scale-[0.98]"
              >
                <RefreshCw size={15} />
                Reload
              </button>

              <button
                type="button"
                onClick={this.handleClearCacheAndReload}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-line-strong px-5 text-sm font-medium text-ink-2 transition-colors duration-150 hover:bg-well hover:text-ink"
                title="Clears the saved chat history and reloads. Your account settings are kept."
              >
                <Trash2 size={14} />
                Clear chat history and reload
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
