"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { EyeIcon, EyeOffIcon } from "./icons";

const controlBase =
  "w-full rounded-control border bg-white px-3 text-ink placeholder:text-muted/70 " +
  "disabled:cursor-not-allowed disabled:bg-peach/60 disabled:text-muted";

const controlClass = (error?: string) => `${controlBase} ${error ? "border-danger" : "border-line"}`;

interface FieldProps {
  label: string;
  help?: string;
  error?: string;
  hideLabel?: boolean;
}

function FieldShell({
  id,
  label,
  help,
  error,
  hideLabel,
  required,
  children,
}: FieldProps & { id: string; required?: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={hideLabel ? "sr-only" : "text-sm font-semibold text-brown"}>
        {label}
        {required && <span className="text-danger"> *</span>}
      </label>
      {children}
      {help && !error && (
        <p id={`${id}-help`} className="text-sm text-muted">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const describedBy = (id: string, help?: string, error?: string) =>
  error ? `${id}-error` : help ? `${id}-help` : undefined;

export function TextField({
  label,
  help,
  error,
  hideLabel,
  className = "",
  prefix,
  ...props
}: FieldProps & Omit<ComponentProps<"input">, "prefix"> & { prefix?: string }) {
  const id = useId();
  const input = (
    <input
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(id, help, error)}
      className={`${controlClass(error)} min-h-11 ${prefix ? "pl-8" : ""} ${className}`}
      {...props}
    />
  );
  return (
    <FieldShell id={id} label={label} help={help} error={error} hideLabel={hideLabel} required={props.required}>
      {prefix ? (
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">{prefix}</span>
          {input}
        </div>
      ) : (
        input
      )}
    </FieldShell>
  );
}

// A password box with a button that shows the text, which helps on phones where typing is error-prone.
export function PasswordField({ label, ...props }: FieldProps & Omit<ComponentProps<"input">, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <TextField label={label} type={shown ? "text" : "password"} {...props} />
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        aria-pressed={shown}
        className="inline-flex min-h-11 items-center gap-2 self-start rounded-control px-2 font-semibold text-action hover:bg-peach"
      >
        {shown ? <EyeOffIcon width={18} height={18} /> : <EyeIcon width={18} height={18} />}
        {shown ? "Hide password" : "Show password"}
      </button>
    </div>
  );
}

export function TextAreaField({
  label,
  help,
  error,
  hideLabel,
  className = "",
  ...props
}: FieldProps & ComponentProps<"textarea">) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} help={help} error={error} hideLabel={hideLabel} required={props.required}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, help, error)}
        className={`${controlClass(error)} min-h-24 py-2.5 ${className}`}
        {...props}
      />
    </FieldShell>
  );
}

export function SelectField({
  label,
  help,
  error,
  hideLabel,
  className = "",
  children,
  ...props
}: FieldProps & ComponentProps<"select">) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} help={help} error={error} hideLabel={hideLabel} required={props.required}>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, help, error)}
        className={`${controlClass(error)} min-h-11 ${className}`}
        {...props}
      >
        {children}
      </select>
    </FieldShell>
  );
}

export function CheckboxField({
  label,
  help,
  className = "",
  ...props
}: { label: string; help?: string } & Omit<ComponentProps<"input">, "type">) {
  const id = useId();
  return (
    <div className={`flex items-start gap-3 ${className}`}>
      <input id={id} type="checkbox" aria-describedby={help ? `${id}-help` : undefined} className="mt-1 size-5 accent-action" {...props} />
      <div>
        <label htmlFor={id} className="font-medium text-ink">
          {label}
        </label>
        {help && (
          <p id={`${id}-help`} className="text-sm text-muted">
            {help}
          </p>
        )}
      </div>
    </div>
  );
}

// On/off switch for settings that take effect when saved.
export function Toggle({
  label,
  help,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  help?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <span id={`${id}-label`} className="font-medium text-ink">
          {label}
        </span>
        {help && (
          <p id={`${id}-help`} className="text-sm text-muted">
            {help}
          </p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={help ? `${id}-help` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full border-2 transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
          checked ? "border-action bg-action" : "border-line bg-white"
        }`}
      >
        <span
          className={`absolute top-0.5 size-5 rounded-full transition-all motion-reduce:transition-none ${
            checked ? "left-5.5 bg-white" : "left-0.5 bg-line"
          }`}
        />
      </button>
    </div>
  );
}
