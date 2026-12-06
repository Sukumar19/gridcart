"use client";

import { useSyncExternalStore } from "react";

const subscribe = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};

// Emailed links keep their secret after the # (https://shop/reset-password#token=...), which browsers never send to a
// server, so it cannot end up in a log. null means "not read yet" (server render), "" means the link has no token.
export function useLinkToken(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => /(?:^#|&)token=([A-Za-z0-9_-]{43})(?:&|$)/.exec(window.location.hash)?.[1] ?? "",
    () => null,
  );
}
