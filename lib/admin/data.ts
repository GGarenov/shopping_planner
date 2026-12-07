// Read-only data for /admin. Every function checks the admin first (adminDb), then reads with the service role.
// The SQL functions are in supabase/migrations/20261207000000_events_admin.sql.
import "server-only";
import { adminDb } from "./auth";

export interface AdminUser {
  id: string;
  email: string | null;
  is_guest: boolean;
  provider: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  goal: string | null;
  nutrition_mode: string | null;
  budget_eur: number | null;
  plans: number;
  last_plan_at: string | null;
  last_checkout: number | null;
  carts: number;
  cart_value_eur: number;
  ebag_status: string | null;
}

export interface Totals {
  accounts: number;
  guests: number;
  people: number;
  plans: number;
  plans_failed: number;
  carts: number;
  cart_value_eur: number;
  ebag_connected: number;
}

export interface WeekRow {
  week: string;
  new_users: number;
  active_users: number;
  plans: number;
  plans_failed: number;
  carts: number;
  cart_value_eur: number;
  ebag_connects: number;
}

export interface CohortRow {
  cohort: string;
  users: number;
  week1: number;
  week2: number;
  week3: number;
  week4: number;
}

export interface EventRow {
  id: number;
  user_id: string | null;
  type: string;
  guest: boolean | null;
  data: Record<string, unknown>;
  created_at: string;
}

export interface FeedbackRow {
  id: number;
  user_id: string | null;
  message: string;
  page: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface SyncRun {
  id: number;
  started_at: string;
  finished_at: string | null;
  status: string;
  stats: Record<string, unknown> | null;
}

export interface PlanBrief {
  id: string;
  week_start: string;
  checkout_eur: number | null;
  created_at: string;
}

/** Postgres numeric comes back as a string: turn the listed fields into numbers. */
function numbers<T>(rows: unknown, keys: (keyof T)[]): T[] {
  return ((rows ?? []) as Record<string, unknown>[]).map((r) => {
    const out: Record<string, unknown> = { ...r };
    for (const k of keys) {
      const v = r[k as string];
      out[k as string] = v == null ? v : Number(v);
    }
    return out as T;
  });
}

function check<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`admin: ${what} failed: ${res.error.message}`);
  return res.data;
}

export async function getUsers(): Promise<AdminUser[]> {
  const db = await adminDb();
  return numbers<AdminUser>(check(await db.rpc("admin_users"), "admin_users"), [
    "budget_eur",
    "plans",
    "last_checkout",
    "carts",
    "cart_value_eur",
  ]);
}

export async function getTotals(): Promise<Totals> {
  const db = await adminDb();
  const [row] = numbers<Totals>(check(await db.rpc("admin_totals"), "admin_totals"), [
    "accounts",
    "guests",
    "people",
    "plans",
    "plans_failed",
    "carts",
    "cart_value_eur",
    "ebag_connected",
  ]);
  if (!row) throw new Error("admin: admin_totals returned no row");
  return row;
}

export async function getWeekly(weeks = 12): Promise<WeekRow[]> {
  const db = await adminDb();
  return numbers<WeekRow>(check(await db.rpc("admin_weekly", { n_weeks: weeks }), "admin_weekly"), [
    "new_users",
    "active_users",
    "plans",
    "plans_failed",
    "carts",
    "cart_value_eur",
    "ebag_connects",
  ]);
}

export async function getRetention(weeks = 8): Promise<CohortRow[]> {
  const db = await adminDb();
  return numbers<CohortRow>(check(await db.rpc("admin_retention", { n_weeks: weeks }), "admin_retention"), [
    "users",
    "week1",
    "week2",
    "week3",
    "week4",
  ]);
}

export async function getEvents(opts: { userId?: string; type?: string; limit?: number } = {}): Promise<EventRow[]> {
  const db = await adminDb();
  let q = db.from("events").select("id, user_id, type, guest, data, created_at");
  if (opts.userId) q = q.eq("user_id", opts.userId);
  if (opts.type) q = q.eq("type", opts.type);
  const res = await q.order("created_at", { ascending: false }).limit(opts.limit ?? 100);
  return check(res, "events") as EventRow[];
}

export async function getFeedback(limit = 200): Promise<FeedbackRow[]> {
  const db = await adminDb();
  const res = await db
    .from("feedback")
    .select("id, user_id, message, page, user_agent, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  return check(res, "feedback") as FeedbackRow[];
}

export async function getSyncRuns(limit = 7): Promise<SyncRun[]> {
  const db = await adminDb();
  const res = await db
    .from("sync_runs")
    .select("id, started_at, finished_at, status, stats")
    .order("started_at", { ascending: false })
    .limit(limit);
  return check(res, "sync_runs") as SyncRun[];
}

export async function getUserPlans(userId: string): Promise<PlanBrief[]> {
  const db = await adminDb();
  const res = await db
    .from("plans")
    .select("id, week_start, checkout_eur, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  return numbers<PlanBrief>(check(res, "plans"), ["checkout_eur"]);
}
