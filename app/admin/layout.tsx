// The owner's admin panel: who uses the app, how often, and what goes to eBag. Read-only, Bulgarian only, made for a
// laptop screen. Access: lib/admin/auth.ts (each page checks again; this layout check only hides the menu).
import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Pazarko · Админ", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const NAV = [
  { href: "/admin", label: "Обзор" },
  { href: "/admin/users", label: "Потребители" },
  { href: "/admin/events", label: "Събития" },
  { href: "/admin/feedback", label: "Обратна връзка" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-muted">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/admin" className="text-lg font-extrabold text-accent">
            Pazarko · Админ
          </Link>
          <nav aria-label="Админ меню" className="flex flex-wrap gap-4 text-sm font-semibold">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="hover:underline">
                {n.label}
              </Link>
            ))}
          </nav>
          <span className="ml-auto text-xs text-subtle">
            {admin.email} · <Link href="/">към приложението</Link>
          </span>
        </div>
      </header>
      <main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-6">{children}</main>
    </div>
  );
}
