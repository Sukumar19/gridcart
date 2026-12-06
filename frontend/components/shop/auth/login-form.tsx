"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useSWRConfig } from "swr";
import { ApiError, api, errorMessage } from "@/lib/api";
import { safeNext } from "@/lib/shop/safe-next";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/feedback";
import { PasswordField, TextField } from "@/components/ui/fields";
import type { ShopUser } from "../shop-providers";

export function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const { mutate } = useSWRConfig();
  const next = safeNext(search.get("next"));
  const passwordWasReset = search.get("reset") === "1";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { user } = await api.post<{ user: ShopUser }>("/auth/login", { email: email.trim(), password });
      await mutate("/auth/me", { user }, { revalidate: false });
      // Signing in merges the guest cart into the account's cart on the server, so the header count must be asked again.
      await mutate("/cart");
      router.replace(user.role === "ADMIN" ? "/admin" : next);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? "Email or password is incorrect" : errorMessage(err));
      setBusy(false);
    }
  }

  const registerHref = next === "/account" ? "/register" : `/register?next=${encodeURIComponent(next)}`;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {passwordWasReset && <Banner tone="success">Your password was changed. Sign in with the new one.</Banner>}
      {error && <Banner tone="danger">{error}</Banner>}

      <TextField label="Email" type="email" inputMode="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <PasswordField label="Password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />

      <Link href="/forgot-password" className="-mt-2 w-fit font-semibold text-action underline underline-offset-4">
        Forgot your password?
      </Link>

      <Button type="submit" loading={busy} disabled={!email.trim() || !password} className="min-h-12 w-full">
        Sign in
      </Button>

      <p className="text-center text-muted">
        New to Gridcart?{" "}
        <Link href={registerHref} className="font-semibold text-action underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </form>
  );
}
