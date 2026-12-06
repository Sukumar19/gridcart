"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useSWRConfig } from "swr";
import { ApiError, api, errorMessage } from "@/lib/api";
import { safeNext } from "@/lib/shop/safe-next";
import { Button } from "@/components/ui/button";
import { Banner, useToast } from "@/components/ui/feedback";
import { PasswordField, TextField } from "@/components/ui/fields";
import type { ShopUser } from "../shop-providers";

type Errors = Partial<Record<"firstName" | "email" | "password" | "agree", string>>;

// A hint, not a rule: the server refuses anything under 8 characters or on its list of common passwords.
function passwordHint(password: string): string {
  if (password.length === 0) return "At least 8 characters. Avoid common words like “password”.";
  if (password.length < 8) return `${8 - password.length} more ${8 - password.length === 1 ? "character" : "characters"} needed.`;
  return password.length >= 12 ? "Strong: a long password is hard to guess." : "Good. A longer password is even safer.";
}

export function RegisterForm() {
  const router = useRouter();
  const toast = useToast();
  const search = useSearchParams();
  const { mutate } = useSWRConfig();
  const next = safeNext(search.get("next"));

  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", password: "", agree: false });
  const [errors, setErrors] = useState<Errors>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;

    const found: Errors = {};
    if (!form.firstName.trim()) found.firstName = "Enter your first name";
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) found.email = "Enter a valid email address";
    if (form.password.length < 8) found.password = "Use at least 8 characters";
    if (!form.agree) found.agree = "Please agree to continue";
    setErrors(found);
    setBanner(null);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      const { user } = await api.post<{ user: ShopUser }>("/auth/register", {
        firstName: form.firstName.trim(),
        ...(form.lastName.trim() && { lastName: form.lastName.trim() }),
        email: form.email.trim(),
        password: form.password,
      });
      await mutate("/auth/me", { user }, { revalidate: false });
      await mutate("/cart");
      toast.success("Welcome to Gridcart. We sent a link to confirm your email.");
      router.replace(next);
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.code === "EMAIL_TAKEN") setErrors({ email: "An account with this email already exists. Try signing in." });
      else if (err instanceof ApiError && Object.keys(err.fieldErrors).length > 0) setErrors(err.fieldErrors as Errors);
      else setBanner(errorMessage(err));
    }
  }

  const loginHref = next === "/account" ? "/login" : `/login?next=${encodeURIComponent(next)}`;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {banner && <Banner tone="danger">{banner}</Banner>}

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="First name" autoComplete="given-name" required value={form.firstName} error={errors.firstName} onChange={(e) => set("firstName", e.target.value)} />
        <TextField label="Last name" autoComplete="family-name" value={form.lastName} onChange={(e) => set("lastName", e.target.value)} />
      </div>
      <TextField label="Email" type="email" inputMode="email" autoComplete="email" required value={form.email} error={errors.email} onChange={(e) => set("email", e.target.value)} />
      <PasswordField
        label="Password"
        autoComplete="new-password"
        required
        value={form.password}
        error={errors.password}
        help={passwordHint(form.password)}
        onChange={(e) => set("password", e.target.value)}
      />

      <div>
        <div className="flex items-start gap-3">
          <input
            id="agree"
            type="checkbox"
            checked={form.agree}
            aria-invalid={errors.agree ? true : undefined}
            onChange={(e) => set("agree", e.target.checked)}
            className="mt-1 size-5 accent-action"
          />
          <label htmlFor="agree" className="font-medium text-ink">
            I agree to the{" "}
            <Link href="/terms" target="_blank" className="font-semibold text-action underline underline-offset-4">
              Terms
            </Link>{" "}
            and the{" "}
            <Link href="/privacy" target="_blank" className="font-semibold text-action underline underline-offset-4">
              Privacy policy
            </Link>
            .
          </label>
        </div>
        {errors.agree && <p className="mt-1 text-sm font-medium text-danger">{errors.agree}</p>}
      </div>

      <Button type="submit" loading={busy} className="min-h-12 w-full">
        Create account
      </Button>

      <p className="text-center text-muted">
        Already have an account?{" "}
        <Link href={loginHref} className="font-semibold text-action underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </form>
  );
}
