// Who may open /admin. Everyone else gets a plain 404, so the panel does not show that it exists.
//   ADMIN_EMAILS   (comma separated): these people, signed in with Google. Google is required because email sign-up
//                  here has no confirmation email: anyone could register any address with a password.
//   ADMIN_USER_IDS (comma separated): these exact accounts, however they sign in. For an admin account made with a
//                  password in the Supabase dashboard (Authentication → Users → Add user): an ID cannot be taken over
//                  by registering the same email.
import "server-only";
import { notFound } from "next/navigation";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createAdminClient, createClient } from "@/lib/supabase/server";

/** A comma separated env list, trimmed and lower case. */
export function envList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export const adminEmails = (value: string | undefined = process.env.ADMIN_EMAILS) => envList(value);
export const adminUserIds = (value: string | undefined = process.env.ADMIN_USER_IDS) => envList(value);

type AdminCandidate = Pick<User, "id" | "email" | "is_anonymous" | "app_metadata"> | null | undefined;

export function isAdmin(user: AdminCandidate, emails: string[], ids: string[] = []): boolean {
  if (!user || user.is_anonymous) return false;
  if (ids.includes(user.id.toLowerCase())) return true;
  if (!user.email || emails.length === 0) return false;
  const providers: unknown[] = Array.isArray(user.app_metadata?.providers) ? user.app_metadata.providers : [user.app_metadata?.provider];
  return providers.includes("google") && emails.includes(user.email.toLowerCase());
}

/** The signed-in admin, or a 404. Call it in every admin page: a layout check alone does not protect a page. */
export async function requireAdmin(): Promise<User> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !isAdmin(user, adminEmails(), adminUserIds())) notFound();
  return user;
}

/** The service-role client (bypasses RLS), only after the admin check. */
export async function adminDb(): Promise<SupabaseClient> {
  await requireAdmin();
  return createAdminClient();
}
