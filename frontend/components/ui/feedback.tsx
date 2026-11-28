"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "./button";
import { AlertIcon, CheckIcon, CloseIcon, InfoIcon } from "./icons";

type ToastKind = "success" | "error";
interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside ToastProvider");
  return api;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);

  const push = useCallback(
    (kind: ToastKind, message: string) => {
      const id = ++nextId.current;
      setItems((list) => [...list.slice(-3), { id, kind, message }]);
      // Errors stay longer because they usually need to be read and acted on.
      window.setTimeout(() => dismiss(id), kind === "error" ? 9000 : 4500);
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({ success: (m) => push("success", m), error: (m) => push("error", m) }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex flex-col items-center gap-2 md:items-end"
      >
        {items.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-control border px-4 py-3 shadow-md ${
              t.kind === "success"
                ? "border-success bg-success-tint text-success"
                : "border-danger bg-danger-tint text-danger"
            }`}
          >
            {t.kind === "success" ? <CheckIcon className="mt-0.5 shrink-0" /> : <AlertIcon className="mt-0.5 shrink-0" />}
            <p className="flex-1 font-medium">{t.message}</p>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss message"
              className="-m-2 rounded-control p-2 hover:bg-white/60"
            >
              <CloseIcon />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-control bg-peach motion-reduce:animate-none ${className}`} />;
}

export function EmptyState({
  title,
  message,
  action,
}: {
  title: string;
  message?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-line bg-white px-6 py-12 text-center">
      <p className="text-lg font-bold text-brown">{title}</p>
      {message && <p className="max-w-md text-muted">{message}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-card border border-danger bg-danger-tint px-6 py-10 text-center">
      <AlertIcon className="text-danger" width={28} height={28} />
      <p className="text-lg font-bold text-danger">This could not be loaded</p>
      <p className="max-w-md text-ink">{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Banner({
  tone,
  title,
  children,
}: {
  tone: "warning" | "danger" | "success" | "info";
  title?: string;
  children?: ReactNode;
}) {
  const styles = {
    warning: "border-amber bg-warning-tint text-brown",
    danger: "border-danger bg-danger-tint text-danger",
    success: "border-success bg-success-tint text-success",
    info: "border-line bg-peach text-brown",
  }[tone];
  const Icon = tone === "success" ? CheckIcon : tone === "info" ? InfoIcon : AlertIcon;
  return (
    <div role={tone === "danger" ? "alert" : undefined} className={`flex items-start gap-3 rounded-control border px-4 py-3 ${styles}`}>
      <Icon className="mt-0.5 shrink-0" />
      <div className="flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={title ? "mt-0.5" : ""}>{children}</div>}
      </div>
    </div>
  );
}

type Tone = "success" | "warning" | "danger" | "neutral" | "highlight";

const tones: Record<Tone, string> = {
  success: "bg-success-tint text-success",
  warning: "bg-warning-tint text-brown",
  danger: "bg-danger-tint text-danger",
  neutral: "bg-peach text-brown",
  highlight: "bg-amber text-brown",
};

// Status is always icon plus text, never colour alone.
export function Chip({ tone = "neutral", icon, children }: { tone?: Tone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-sm font-semibold ${tones[tone]}`}>
      {icon}
      {children}
    </span>
  );
}
