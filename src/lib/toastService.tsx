import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import { soundManager } from "./soundEffects";

export type ToastTone = "neutral" | "accent";

export interface ToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

export interface ToastRecord extends ToastInput {
  id: string;
  createdAt: number;
}

interface ToastContextValue {
  toasts: ToastRecord[];
  showToast: (input: ToastInput) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

const ToastContext = createContext<ToastContextValue>({
  toasts: [],
  showToast: () => "",
  dismissToast: () => {},
  clearToasts: () => {},
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearToasts = useCallback(() => {
    timersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    timersRef.current.clear();
    setToasts([]);
  }, []);

  const showToast = useCallback(
    (input: ToastInput) => {
      const id = `sym_toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const record: ToastRecord = {
        ...input,
        id,
        tone: input.tone || "neutral",
        createdAt: Date.now(),
      };

      setToasts((prev) => {
        const capped = [...prev.slice(-2), record];
        return capped;
      });

      soundManager.playToast(record.tone || "neutral", 0.08);

      const duration = input.durationMs ?? 3800;
      if (duration > 0) {
        const timerId = window.setTimeout(() => {
          dismissToast(id);
        }, duration);
        timersRef.current.set(id, timerId);
      }

      return id;
    },
    [dismissToast]
  );

  return (
    <ToastContext.Provider value={{ toasts, showToast, dismissToast, clearToasts }}>
      {children}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
