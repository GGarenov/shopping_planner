// The admin data layer: every read goes through the admin check, numbers from Postgres become numbers, and a
// database error is never shown as empty data.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getEvents, getFeedback, getRetention, getSyncRuns, getTotals, getUserPlans, getUsers, getWeekly } from "./data";

type Result = { data: unknown; error: { message: string } | null };
const db = vi.hoisted(() => ({
  rpc: {} as Record<string, Result>,
  tables: {} as Record<string, Result>,
  calls: [] as unknown[][],
  checks: 0,
}));

vi.mock("./auth", () => ({
  adminDb: async () => {
    db.checks++;
    const from = (table: string) => {
      const b = {
        select: (...a: unknown[]) => (db.calls.push([table, "select", ...a]), b),
        eq: (...a: unknown[]) => (db.calls.push([table, "eq", ...a]), b),
        order: () => b,
        limit: (...a: unknown[]) => (db.calls.push([table, "limit", ...a]), b),
        then: (resolve: (r: Result) => unknown) => Promise.resolve(db.tables[table] ?? { data: [], error: null }).then(resolve),
      };
      return b;
    };
    return {
      rpc: async (fn: string, args?: unknown) => (db.calls.push(["rpc", fn, args]), db.rpc[fn] ?? { data: [], error: null }),
      from,
    };
  },
}));

beforeEach(() => {
  db.rpc = {};
  db.tables = {};
  db.calls = [];
  db.checks = 0;
});

describe("admin data", () => {
  it("users: numeric columns arrive as strings and become numbers; nulls stay null", async () => {
    db.rpc.admin_users = {
      data: [{ id: "u", budget_eur: "70.50", plans: "3", last_checkout: null, carts: "1", cart_value_eur: "64.2" }],
      error: null,
    };
    expect(await getUsers()).toEqual([{ id: "u", budget_eur: 70.5, plans: 3, last_checkout: null, carts: 1, cart_value_eur: 64.2 }]);
    expect(db.checks).toBe(1);
  });

  it("totals: one row of numbers; no row is an error, not zeros", async () => {
    db.rpc.admin_totals = { data: [{ accounts: "1", guests: "4", people: "5", plans: "6", cart_value_eur: "0" }], error: null };
    expect(await getTotals()).toMatchObject({ accounts: 1, guests: 4, people: 5, plans: 6, cart_value_eur: 0 });
    db.rpc.admin_totals = { data: [], error: null };
    await expect(getTotals()).rejects.toThrow("no row");
  });

  it("weekly and retention pass the number of weeks", async () => {
    db.rpc.admin_weekly = { data: [{ week: "2026-12-07", plans: "2", cart_value_eur: "10.5" }], error: null };
    db.rpc.admin_retention = { data: [{ cohort: "2026-11-30", users: "3", week1: "1" }], error: null };
    expect(await getWeekly(4)).toEqual([{ week: "2026-12-07", plans: 2, cart_value_eur: 10.5 }]);
    expect(await getRetention(6)).toEqual([{ cohort: "2026-11-30", users: 3, week1: 1 }]);
    expect(db.calls).toContainEqual(["rpc", "admin_weekly", { n_weeks: 4 }]);
    expect(db.calls).toContainEqual(["rpc", "admin_retention", { n_weeks: 6 }]);
  });

  it("a database error is thrown, never shown as an empty panel", async () => {
    db.rpc.admin_users = { data: null, error: { message: "permission denied" } };
    await expect(getUsers()).rejects.toThrow("admin: admin_users failed: permission denied");
    db.tables.feedback = { data: null, error: { message: "boom" } };
    await expect(getFeedback()).rejects.toThrow("admin: feedback failed: boom");
  });

  it("events filter by user and type when asked", async () => {
    db.tables.events = { data: [{ id: 1, type: "cart_sent" }], error: null };
    expect(await getEvents({ userId: "u", type: "cart_sent", limit: 5 })).toEqual([{ id: 1, type: "cart_sent" }]);
    expect(db.calls).toContainEqual(["events", "eq", "user_id", "u"]);
    expect(db.calls).toContainEqual(["events", "eq", "type", "cart_sent"]);
    expect(db.calls).toContainEqual(["events", "limit", 5]);
    db.calls = [];
    await getEvents();
    expect(db.calls.filter((c) => c[1] === "eq")).toEqual([]);
  });

  it("feedback, sync runs and a user's plans (checkout as a number)", async () => {
    db.tables.feedback = { data: [{ id: 1, message: "Супер" }], error: null };
    db.tables.sync_runs = { data: [{ id: 9, status: "success" }], error: null };
    db.tables.plans = { data: [{ id: "p", checkout_eur: "68.10" }], error: null };
    expect(await getFeedback()).toEqual([{ id: 1, message: "Супер" }]);
    expect(await getSyncRuns()).toEqual([{ id: 9, status: "success" }]);
    expect(await getUserPlans("u")).toEqual([{ id: "p", checkout_eur: 68.1 }]);
    expect(db.calls).toContainEqual(["plans", "eq", "user_id", "u"]);
    expect(db.checks).toBe(3);
  });
});
