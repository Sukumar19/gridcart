"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useSWRConfig } from "swr";
import { api, ApiError, errorMessage } from "@/lib/api";
import type { SessionUser } from "@/lib/admin-types";
import { Banner } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/fields";
import { EyeIcon, EyeOffIcon } from "@/components/ui/icons";

const DEFAULT_DESTINATION = "/admin";

// Only same-site admin paths are allowed, so the "next" parameter cannot send someone to another website.
function safeDestination(next: string | null): string {
  if (next === "/admin") return next;
  if (!next || !next.startsWith("/admin/") || next.startsWith("/admin/login")) return DEFAULT_DESTINATION;
  if (next.includes("//") || next.includes("\\")) return DEFAULT_DESTINATION;
  return next;
}

export function LoginForm() {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const destination = safeDestination(useSearchParams().get("next"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await api.post<{ user: SessionUser }>("/auth/login", { email, password });
      if (user.role !== "ADMIN") {
        // A customer account must not learn that this page exists for other accounts.
        await api.post("/auth/logout").catch(() => undefined);
        setError("Email or password is incorrect");
        return;
      }
      await mutate("/auth/me", { user }, { revalidate: false });
      router.replace(destination);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? "Email or password is incorrect" : errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      {error && <Banner tone="danger">{error}</Banner>}

      <TextField
        label="Email"
        type="email"
        autoComplete="username"
        inputMode="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />

      <div className="flex flex-col gap-1.5">
        <TextField
          label="Password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setShowPassword((v) => !v)}
          aria-pressed={showPassword}
          className="inline-flex min-h-11 items-center gap-2 self-start rounded-control px-2 font-semibold text-action hover:bg-peach"
        >
          {showPassword ? <EyeOffIcon width={18} height={18} /> : <EyeIcon width={18} height={18} />}
          {showPassword ? "Hide password" : "Show password"}
        </button>
      </div>

      <Button type="submit" loading={busy} disabled={!email || !password} className="w-full">
        Sign in
      </Button>

      <p className="text-center text-sm text-muted">
        <Link href="/" className="font-semibold text-action underline underline-offset-2">
          Back to the shop
        </Link>
      </p>
    </form>
  );
}
