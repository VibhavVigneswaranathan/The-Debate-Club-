import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

export type ToastKind = "success" | "error" | "info";
export interface Toast { id: number; kind: ToastKind; text: string; at: number }
interface ToastCtx { push: (kind: ToastKind, text: string) => void; toasts: Toast[]; recent: Toast[]; dismiss: (id: number) => void }
const Ctx = createContext<ToastCtx | null>(null);
export const useToast = (): ToastCtx => {
  const v = useContext(Ctx);
  if (!v) throw new Error("useToast outside ToastProvider");
  return v;
};

// Notifications live in memory only: nothing is persisted, so there is no activity history.
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [recent, setRecent] = useState<Toast[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback((kind: ToastKind, text: string) => {
    const t: Toast = { id: ++seq.current, kind, text, at: Date.now() };
    setToasts((x) => [...x.slice(-3), t]);
    setRecent((x) => [t, ...x].slice(0, 20));
    window.setTimeout(() => dismiss(t.id), kind === "error" ? 8000 : 4500);
  }, [dismiss]);
  const value = useMemo(() => ({ push, toasts, recent, dismiss }), [push, toasts, recent, dismiss]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
