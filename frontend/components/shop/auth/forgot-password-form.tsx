"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, errorMessage } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/fields";
import { CheckIcon } from "@/components/ui/icons";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/forgot-password", { email: email.trim() });
      setSentTo(email.trim());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // The same words are shown whether or not the address has an account, so this page cannot be used to find out who shops here.
  if (sentTo) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-start gap-3 rounded-control bg-success-tint p-4 text-success">
          <CheckIcon className="mt-0.5 shrink-0" />
          <p className="font-medium">
            If there is an account for <strong>{sentTo}</strong>, we have sent a link to choose a new password. It works for 1 hour.
          </p>
        </div>
        <p className="text-muted">Nothing arrived? Check your spam folder, or wait a few minutes and try again.</p>
        <Button variant="secondary" onClick={() => setSentTo(null)}>
          Try another email
        </Button>
        <Link href="/login" className="text-center font-semibold text-action underline underline-offset-4">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {error && <Banner tone="danger">{error}</Banner>}
      <TextField label="Email" type="email" inputMode="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <Button type="submit" loading={busy} disabled={!email.trim()} className="min-h-12 w-full">
        Send me a link
      </Button>
      <Link href="/login" className="text-center font-semibold text-action underline underline-offset-4">
        Back to sign in
      </Link>
    </form>
  );
}
