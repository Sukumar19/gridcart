"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ApiError, api, errorMessage } from "@/lib/api";
import { useLinkToken } from "@/lib/shop/use-link-token";
import { Button, buttonClass } from "@/components/ui/button";
import { Banner, Skeleton } from "@/components/ui/feedback";
import { PasswordField } from "@/components/ui/fields";

export function ResetPasswordForm() {
  const router = useRouter();
  const token = useLinkToken();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [expired, setExpired] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (token === null) return <Skeleton className="h-48 w-full" />;

  if (token === "" || expired) {
    return (
      <div className="flex flex-col gap-5">
        <Banner tone="warning" title={expired ? "This link has expired or was already used" : "This link is not complete"}>
          Links to reset a password work once and for 1 hour. Ask for a new one and use the link in the newest email.
        </Banner>
        <Link href="/forgot-password" className={buttonClass("primary", "md", "w-full")}>
          Ask for a new link
        </Link>
      </div>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;

    const found: { password?: string; confirm?: string } = {};
    if (password.length < 8) found.password = "Use at least 8 characters";
    if (confirm !== password) found.confirm = "The two passwords do not match";
    setErrors(found);
    setBanner(null);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      await api.post("/auth/reset-password", { token, password });
      router.replace("/login?reset=1");
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.code === "INVALID_TOKEN") setExpired(true);
      else if (err instanceof ApiError && err.fieldErrors.password) setErrors({ password: err.fieldErrors.password });
      else setBanner(errorMessage(err));
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {banner && <Banner tone="danger">{banner}</Banner>}
      <PasswordField label="New password" autoComplete="new-password" required value={password} error={errors.password} help="At least 8 characters." onChange={(e) => setPassword(e.target.value)} />
      <PasswordField label="Type it again" autoComplete="new-password" required value={confirm} error={errors.confirm} onChange={(e) => setConfirm(e.target.value)} />
      <Button type="submit" loading={busy} className="min-h-12 w-full">
        Save new password
      </Button>
      <p className="text-center text-sm text-muted">You will be signed out of all your devices.</p>
    </form>
  );
}
