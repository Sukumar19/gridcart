"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import useSWR, { useSWRConfig } from "swr";
import { ApiError, api, errorMessage } from "@/lib/api";
import { formatPhone } from "@/lib/format";
import { normalisePhone } from "@/lib/shop/checkout-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogActions } from "@/components/ui/dialog";
import { Banner, Chip, useToast } from "@/components/ui/feedback";
import { PasswordField, TextField } from "@/components/ui/fields";
import { CheckIcon, AlertIcon } from "@/components/ui/icons";
import { Section } from "@/components/ui/layout";
import type { ShopUser } from "../shop-providers";

function DetailsForm({ user }: { user: ShopUser }) {
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName ?? "");
  const [phone, setPhone] = useState(user.phone ? formatPhone(user.phone) : "");
  const [errors, setErrors] = useState<{ firstName?: string; phone?: string }>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    const found: { firstName?: string; phone?: string } = {};
    if (!firstName.trim()) found.firstName = "Enter your first name";
    if (phone.trim() && !normalisePhone(phone)) found.phone = "Enter a valid 10-digit mobile number";
    setErrors(found);
    setBanner(null);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      const { user: saved } = await api.put<{ user: ShopUser }>("/account/profile", { firstName: firstName.trim(), lastName: lastName.trim(), phone: phone.trim() });
      await mutate("/auth/me", { user: saved }, { revalidate: false });
      toast.success("Your details are saved");
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length > 0) setErrors(err.fieldErrors);
      else setBanner(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setResending(true);
    try {
      const { sent } = await api.post<{ sent: boolean }>("/auth/resend-verification");
      toast.success(sent ? "We sent a new link. Check your inbox." : "Your email is already confirmed.");
      if (!sent) await mutate("/auth/me");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setResending(false);
    }
  }

  return (
    <Section title="My details">
      <form onSubmit={save} noValidate className="grid gap-4 md:max-w-xl">
        {banner && <Banner tone="danger">{banner}</Banner>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="First name" autoComplete="given-name" required value={firstName} error={errors.firstName} onChange={(e) => setFirstName(e.target.value)} />
          <TextField label="Last name" autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
        </div>
        <TextField label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" value={phone} error={errors.phone} help="Optional. We use it for delivery updates." onChange={(e) => setPhone(e.target.value)} />

        <div className="flex flex-col gap-1.5">
          <TextField label="Email" type="email" value={user.email} readOnly help="You sign in with this email. Write to us if you need to change it." />
          <div className="flex flex-wrap items-center gap-3">
            {user.emailVerified ? (
              <Chip tone="success" icon={<CheckIcon width={16} height={16} />}>
                Email confirmed
              </Chip>
            ) : (
              <>
                <Chip tone="warning" icon={<AlertIcon width={16} height={16} />}>
                  Email not confirmed yet
                </Chip>
                <Button variant="secondary" size="sm" onClick={() => void resend()} loading={resending}>
                  Send the link again
                </Button>
              </>
            )}
          </div>
        </div>

        <div>
          <Button type="submit" loading={busy}>
            Save changes
          </Button>
        </div>
      </form>
    </Section>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [errors, setErrors] = useState<{ currentPassword?: string; newPassword?: string; again?: string }>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: typeof errors = {};
    if (!current) found.currentPassword = "Enter your current password";
    if (next.length < 8) found.newPassword = "Use at least 8 characters";
    if (again !== next) found.again = "The two passwords do not match";
    setErrors(found);
    setBanner(null);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      await api.post("/auth/change-password", { currentPassword: current, newPassword: next });
      setCurrent("");
      setNext("");
      setAgain("");
      toast.success("Password changed. Your other devices were signed out.");
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length > 0) setErrors(err.fieldErrors);
      else setBanner(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Change password" description="You stay signed in here. Every other device is signed out.">
      <form onSubmit={submit} noValidate className="grid gap-4 md:max-w-xl">
        {banner && <Banner tone="danger">{banner}</Banner>}
        <PasswordField label="Current password" autoComplete="current-password" value={current} error={errors.currentPassword} onChange={(e) => setCurrent(e.target.value)} />
        <PasswordField label="New password" autoComplete="new-password" value={next} error={errors.newPassword} help="At least 8 characters." onChange={(e) => setNext(e.target.value)} />
        <PasswordField label="Type the new password again" autoComplete="new-password" value={again} error={errors.again} onChange={(e) => setAgain(e.target.value)} />
        <div>
          <Button type="submit" variant="secondary" loading={busy}>
            Change password
          </Button>
        </div>
      </form>
    </Section>
  );
}

function DeleteAccount() {
  const router = useRouter();
  const toast = useToast();
  const { mutate } = useSWRConfig();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function close() {
    setOpen(false);
    setPassword("");
    setError(undefined);
    setBanner(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!password) return setError("Enter your password to confirm");
    setBusy(true);
    setError(undefined);
    setBanner(null);
    try {
      await api.post("/account/delete", { password });
      await mutate(() => true, undefined, { revalidate: false });
      toast.success("Your account was deleted");
      router.replace("/");
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.fieldErrors.password) setError(err.fieldErrors.password);
      else setBanner(errorMessage(err));
    }
  }

  return (
    <Section title="Delete my account">
      <p className="mb-4 max-w-xl text-ink">
        This removes your sign-in, saved addresses and anything left in your cart. Your past orders are kept for our tax records, with the delivery details you gave for each order. This cannot be undone.
      </p>
      <Button variant="secondary" className="border-danger text-danger hover:bg-danger-tint" onClick={() => setOpen(true)}>
        Delete my account
      </Button>

      <Dialog open={open} onClose={close} title="Delete your account?">
        <form onSubmit={submit} noValidate className="flex flex-col gap-4">
          {banner && <Banner tone="danger">{banner}</Banner>}
          <p>You will be signed out everywhere and will not be able to sign in again with this account. Type your password to confirm.</p>
          <PasswordField label="Password" autoComplete="current-password" value={password} error={error} onChange={(e) => setPassword(e.target.value)} />
          <DialogActions>
            <Button variant="secondary" onClick={close} disabled={busy}>
              Keep my account
            </Button>
            <Button type="submit" variant="danger" loading={busy}>
              Delete my account
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Section>
  );
}

export function ProfileView() {
  const { data } = useSWR<{ user: ShopUser }>("/auth/me", { revalidateOnFocus: false });
  if (!data) return null;
  const user = data.user;
  return (
    <div className="flex flex-col gap-6">
      {/* Keyed by the saved values, so the form shows the new ones after a save. */}
      <DetailsForm key={`${user.firstName}|${user.lastName}|${user.phone}|${user.emailVerified}`} user={user} />
      <PasswordForm />
      {user.role === "CUSTOMER" && <DeleteAccount />}
    </div>
  );
}
