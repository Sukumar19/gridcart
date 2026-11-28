"use client";

import type { ReactNode } from "react";
import { mutate, SWRConfig } from "swr";
import { ApiError, fetcher } from "@/lib/api";
import { ToastProvider } from "@/components/ui/feedback";

export function AdminProviders({ children }: { children: ReactNode }) {
  return (
    <SWRConfig
      value={{
        fetcher,
        revalidateOnFocus: false,
        shouldRetryOnError: false,
        // An expired session on any call re-checks who is signed in, which sends the user to the login page.
        onError: (error, key) => {
          if (error instanceof ApiError && error.status === 401 && key !== "/auth/me") void mutate("/auth/me");
        },
      }}
    >
      <ToastProvider>{children}</ToastProvider>
    </SWRConfig>
  );
}
