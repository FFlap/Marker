import * as React from "react";
import { cn } from "@/lib/utils";

type ToastOptions = {
  /** A toast with the same key replaces the last one instead of stacking. */
  key?: string;
  action?: { label: string; onPress: () => void };
  /**
   * Runs once the toast is gone: timed out or used. A toast replaced by one with the same key
   * hands over to it, so only the last one's runs.
   */
  onHide?: () => void;
};

type Toast = ToastOptions & { id: number; message: string; leaving: boolean };

const ToastContext = React.createContext<{
  show: (message: string, options?: ToastOptions) => void;
  /** Dismisses the toast with this key, such as an action whose page has gone. */
  hide: (key: string) => void;
}>({
  show: () => undefined,
  hide: () => undefined,
});

const VISIBLE_MS = 2600;
const ACTION_VISIBLE_MS = 5200;

/** Brief confirmations ("Entry updated"), bottom-center, animated in and out. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<Toast[]>([]);
  const nextId = React.useRef(0);
  const timers = React.useRef(new Map<number, number[]>());
  const keyed = React.useRef(new Map<string, number>());

  const dismiss = React.useCallback((id: number) => {
    setToasts((current) =>
      current.map((toast) =>
        toast.id === id ? { ...toast, leaving: true } : toast,
      ),
    );
    window.setTimeout(() => {
      setToasts((current) => {
        current.find((toast) => toast.id === id)?.onHide?.();
        return current.filter((toast) => toast.id !== id);
      });
      timers.current.delete(id);
    }, 200);
  }, []);

  const show = React.useCallback(
    (message: string, options: ToastOptions = {}) => {
      const id = ++nextId.current;
      if (options.key) keyed.current.set(options.key, id);
      setToasts((current) => {
        const replaced = options.key
          ? current.filter((toast) => toast.key === options.key)
          : [];
        for (const toast of replaced)
          timers.current
            .get(toast.id)
            ?.forEach((timer) => window.clearTimeout(timer));
        const kept = current.filter((toast) => !replaced.includes(toast));
        // At most three show; the oldest is gone for good, so it finishes like a timed-out one.
        for (const toast of kept.slice(0, -2)) {
          timers.current
            .get(toast.id)
            ?.forEach((timer) => window.clearTimeout(timer));
          toast.onHide?.();
        }
        return [...kept.slice(-2), { ...options, id, message, leaving: false }];
      });
      timers.current.set(id, [
        window.setTimeout(
          () => dismiss(id),
          options.action ? ACTION_VISIBLE_MS : VISIBLE_MS,
        ),
      ]);
    },
    [dismiss],
  );
  const hide = React.useCallback(
    (key: string) => {
      const id = keyed.current.get(key);
      if (id === undefined) return;
      keyed.current.delete(key);
      timers.current.get(id)?.forEach((timer) => window.clearTimeout(timer));
      dismiss(id);
    },
    [dismiss],
  );
  const value = React.useMemo(() => ({ show, hide }), [show, hide]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(theme(spacing.bottom-nav)+20px+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-8"
      >
        {toasts.map((toast) => (
          <output
            key={toast.id}
            className={cn(
              "flex max-w-[min(520px,100%)] items-center gap-3 rounded-full border border-line bg-elevated py-2 pl-5 text-label text-fg shadow-md",
              toast.action ? "pointer-events-auto pr-2" : "min-h-11 pr-5",
              toast.leaving ? "animate-fade-out opacity-0" : "animate-toast-in",
            )}
          >
            <span className="min-w-0 truncate">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onPress();
                  dismiss(toast.id);
                }}
                className="h-8 shrink-0 rounded-full px-3 text-label text-fg transition-colors duration-fast hover:bg-line"
              >
                {toast.action.label}
              </button>
            )}
          </output>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return React.useContext(ToastContext);
}
