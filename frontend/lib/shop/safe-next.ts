// Only paths on this site are allowed, so a crafted "next" link cannot send someone to another website.
export function safeNext(next: string | null, fallback = "/account"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  // Customers never land in the admin through the shop's sign-in.
  if (next === "/admin" || next.startsWith("/admin/")) return fallback;
  return next;
}
