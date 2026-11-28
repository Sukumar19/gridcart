import { Suspense } from "react";
import { AdminShell, ShellSkeleton } from "@/components/admin/admin-shell";

// The panel waits for the signed-in check in the browser, so it cannot be an instant static shell.
export const instant = false;

export default function AdminPanelLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}
