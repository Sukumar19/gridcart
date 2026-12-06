"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { api, errorMessage, withQuery } from "@/lib/api";
import type { CustomerDetail, CustomerListItem, Paged } from "@/lib/admin-types";
import { formatDate, formatDateTime, formatRupees } from "@/lib/format";
import { useSearchText, useUrlFilters } from "@/lib/use-url-filters";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Chip, EmptyState, ErrorState, Skeleton, useToast } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/fields";
import { CheckIcon, CloseIcon } from "@/components/ui/icons";
import { PageHeader, Pagination } from "@/components/ui/layout";

const TABS = [
  { value: "", label: "All" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Blocked" },
] as const;

const orderLabel = (n: number) => `GC-${n}`;

function ActiveChip({ active }: { active: boolean }) {
  return active ? (
    <Chip tone="success" icon={<CheckIcon width={16} height={16} />}>Active</Chip>
  ) : (
    <Chip tone="danger" icon={<CloseIcon width={16} height={16} />}>Blocked</Chip>
  );
}

function DetailBody({ id, onChanged }: { id: string; onChanged: () => void }) {
  const toast = useToast();
  const { data, error, mutate } = useSWR<{ customer: CustomerDetail }>(`/admin/customers/${id}`);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [busy, setBusy] = useState(false);

  if (error && !data) return <ErrorState message={error.message} onRetry={() => void mutate()} />;
  if (!data) return <Skeleton className="h-64 w-full" />;
  const c = data.customer;

  async function setActive(isActive: boolean) {
    setBusy(true);
    try {
      const result = await api.patch<{ customer: CustomerDetail }>(`/admin/customers/${id}`, { isActive });
      await mutate(result, { revalidate: false });
      onChanged();
      toast.success(isActive ? "Customer can sign in again" : "Customer blocked and signed out");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
      setConfirmBlock(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xl font-bold text-brown">{c.name}</p>
          <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            <a href={`mailto:${c.email}`} className="font-medium text-action underline">{c.email}</a>
            {c.phone && <a href={`tel:${c.phone}`} className="font-medium text-action underline">{c.phone}</a>}
          </p>
        </div>
        <ActiveChip active={c.isActive} />
      </div>

      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          ["Orders", String(c.orderCount)],
          ["Total spent", formatRupees(c.totalSpent)],
          ["Joined", formatDate(c.createdAt)],
          ["Last sign in", c.lastLoginAt ? formatDateTime(c.lastLoginAt) : "Never"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-control bg-white p-3">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <section>
        <h3 className="mb-2 font-bold text-brown">Addresses</h3>
        {c.addresses.length === 0 ? (
          <p className="text-muted">No saved addresses.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {c.addresses.map((a) => (
              <li key={a.id} className="rounded-control bg-white p-3 text-sm">
                <p className="mb-1 flex items-center gap-2 font-semibold">
                  {a.recipientName}
                  {a.isDefault && <Chip tone="highlight">Default</Chip>}
                </p>
                <p>{[a.line1, a.line2, a.landmark].filter(Boolean).join(", ")}</p>
                <p>{a.city}, {a.state} {a.postalCode}</p>
                <p className="text-muted">{a.phone}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className="mb-2 font-bold text-brown">Recent orders</h3>
        {c.recentOrders.length === 0 ? (
          <p className="text-muted">No orders yet.</p>
        ) : (
          <ul className="divide-y divide-line/20 rounded-control bg-white">
            {c.recentOrders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <Link href={`/admin/orders/${o.id}`} className="font-semibold text-action underline">{orderLabel(o.orderNumber)}</Link>
                <span className="text-muted">{formatDate(o.createdAt)}</span>
                <span>{o.status.replaceAll("_", " ").toLowerCase()}</span>
                <span className="font-semibold">{formatRupees(o.totalAmount)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="border-t border-line/30 pt-4">
        {c.isActive ? (
          <Button variant="secondary" className="border-danger text-danger hover:bg-danger-tint" onClick={() => setConfirmBlock(true)}>
            Block this customer
          </Button>
        ) : (
          <Button onClick={() => void setActive(true)} loading={busy}>
            Allow this customer to sign in again
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirmBlock}
        title="Block this customer?"
        message={<p>They are signed out everywhere straight away and cannot sign in. Their orders and details are kept. You can unblock them any time.</p>}
        confirmLabel="Block customer"
        danger
        onConfirm={() => setActive(false)}
        onClose={() => setConfirmBlock(false)}
      />
    </div>
  );
}

export function CustomersScreen() {
  const { search, update, reset } = useUrlFilters();
  const q = search.get("q") ?? "";
  const status = TABS.find((t) => t.value === search.get("status"))?.value ?? "";
  const page = Math.max(1, Number(search.get("page")) || 1);
  const [text, setText] = useSearchText(q, (value) => update({ q: value || null }));
  const [openId, setOpenId] = useState<string | null>(null);

  const { data, error, isLoading, isValidating, mutate } = useSWR<Paged<CustomerListItem>>(
    withQuery("/admin/customers", { q, status, page: page > 1 ? page : undefined, pageSize: 25 }),
    { keepPreviousData: true },
  );

  const nameCell = (c: CustomerListItem) => (
    <button type="button" onClick={() => setOpenId(c.id)} className="text-left font-semibold text-brown underline-offset-2 hover:underline">
      {c.name}
      <span className="block text-sm font-normal text-muted">{c.email}</span>
    </button>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Customers" description="People with an account. Buyers who checked out as guests appear with their orders." />

      <div className="flex flex-col gap-4 rounded-card bg-white p-4 shadow-sm">
        <TextField label="Search customers" hideLabel type="search" placeholder="Search by name, email or phone" value={text} onChange={(e) => setText(e.target.value)} />
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.label}
              type="button"
              aria-pressed={status === t.value}
              onClick={() => update({ status: t.value || null })}
              className={`min-h-10 rounded-full border-2 px-4 text-sm font-semibold transition-colors ${
                status === t.value ? "border-brown bg-brown text-cream" : "border-line bg-white text-brown hover:bg-peach"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {error && !data ? (
        <ErrorState message={error.message} onRetry={() => void mutate()} />
      ) : isLoading || !data ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading customers">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <EmptyState
          title={q || status ? "No customers match" : "No customers yet"}
          message={q || status ? "Try a different search or filter." : "Customers appear here when they create an account."}
          action={
            q || status ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setText("");
                  reset();
                }}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className={isValidating ? "opacity-70 transition-opacity" : "transition-opacity"} aria-busy={isValidating}>
          <div className="hidden overflow-hidden rounded-card bg-white shadow-sm md:block">
            <table className="w-full text-left">
              <caption className="sr-only">Customers</caption>
              <thead className="bg-peach text-sm text-brown">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Customer</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Phone</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Orders</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Total spent</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Joined</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/20">
                {data.items.map((c) => (
                  <tr key={c.id} className="align-middle">
                    <td className="px-4 py-3">{nameCell(c)}</td>
                    <td className="px-4 py-3 text-sm">{c.phone ?? "–"}</td>
                    <td className="px-4 py-3">{c.orderCount}</td>
                    <td className="px-4 py-3">{formatRupees(c.totalSpent)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-sm">{formatDate(c.createdAt)}</td>
                    <td className="px-4 py-3"><ActiveChip active={c.isActive} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="flex flex-col gap-3 md:hidden">
            {data.items.map((c) => (
              <li key={c.id} className="flex flex-col gap-3 rounded-card bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  {nameCell(c)}
                  <ActiveChip active={c.isActive} />
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted">Orders</dt>
                  <dd>{c.orderCount}</dd>
                  <dt className="text-muted">Total spent</dt>
                  <dd>{formatRupees(c.totalSpent)}</dd>
                  <dt className="text-muted">Joined</dt>
                  <dd>{formatDate(c.createdAt)}</dd>
                </dl>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data && data.items.length > 0 && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPage={(p) => update({ page: p > 1 ? String(p) : null })} />}

      <Dialog open={openId !== null} onClose={() => setOpenId(null)} title="Customer" wide>
        {openId && <DetailBody key={openId} id={openId} onChanged={() => void mutate()} />}
      </Dialog>
    </div>
  );
}
