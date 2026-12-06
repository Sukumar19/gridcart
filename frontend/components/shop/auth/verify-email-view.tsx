"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { api, errorMessage } from "@/lib/api";
import { useLinkToken } from "@/lib/shop/use-link-token";
import { Button, buttonClass } from "@/components/ui/button";
import { Banner, Skeleton, useToast } from "@/components/ui/feedback";
import { AlertIcon, CheckIcon } from "@/components/ui/icons";
import { useMe } from "../shop-providers";

export function VerifyEmailView() {
  const token = useLinkToken();
  const me = useMe();
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const [result, setResult] = useState<"done" | "failed" | null>(null);
  const [resending, setResending] = useState(false);
  // The link works once, and development mode runs effects twice, so the request is guarded.
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    api
      .post("/auth/verify-email", { token })
      .then(() => {
        setResult("done");
        void mutate("/auth/me");
      })
      .catch(() => setResult("failed"));
  }, [token, mutate]);

  async function resend() {
    setResending(true);
    try {
      const { sent } = await api.post<{ sent: boolean }>("/auth/resend-verification");
      toast.success(sent ? "We sent a new link. Check your inbox." : "Your email is already confirmed.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setResending(false);
    }
  }

  if (token === null) return <Skeleton className="h-40 w-full" />;

  const failed = token === "" || result === "failed";

  if (result === "done") {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-success-tint text-success">
          <CheckIcon width={32} height={32} />
        </span>
        <p className="text-lg font-semibold text-brown">Your email address is confirmed.</p>
        <Link href={me ? "/account" : "/login"} className={buttonClass("primary", "md", "w-full")}>
          {me ? "Go to my account" : "Sign in"}
        </Link>
      </div>
    );
  }

  if (failed) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-start gap-3 rounded-control bg-danger-tint p-4 text-danger">
          <AlertIcon className="mt-0.5 shrink-0" />
          <p className="font-medium">This link is not valid. It may have expired, been replaced by a newer one, or already been used.</p>
        </div>
        {me ? (
          me.emailVerified ? (
            <Banner tone="success">Your email is already confirmed, so there is nothing more to do.</Banner>
          ) : (
            <Button onClick={() => void resend()} loading={resending}>
              Send me a new link
            </Button>
          )
        ) : (
          <p className="text-muted">Sign in and we can send you a new link from your account page.</p>
        )}
        <Link href={me ? "/account" : "/login"} className="text-center font-semibold text-action underline underline-offset-4">
          {me ? "Go to my account" : "Sign in"}
        </Link>
      </div>
    );
  }

  return (
    <p role="status" className="text-center text-lg text-muted">
      Confirming your email…
    </p>
  );
}
