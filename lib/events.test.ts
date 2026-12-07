import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { cartValue, recordEvent } from "./events";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => null }));

const fakeDb = (insert: (row: unknown) => Promise<{ error: { message: string } | null }>) =>
  ({ from: (table: string) => ({ insert: (row: unknown) => insert({ table, row }) }) }) as unknown as SupabaseClient;

describe("recordEvent", () => {
  it("writes the event with the user's id and whether they are a guest", async () => {
    const rows: unknown[] = [];
    const db = fakeDb(async (r) => (rows.push(r), { error: null }));
    await recordEvent({ warn: vi.fn() }, "plan_created", { id: "u1", is_anonymous: true }, { checkout_eur: 70 }, db);
    expect(rows).toEqual([{ table: "events", row: { user_id: "u1", type: "plan_created", guest: true, data: { checkout_eur: 70 } } }]);
  });

  it("never fails the request: a database error or a throw is only logged", async () => {
    const warn = vi.fn();
    await recordEvent(
      { warn },
      "cart_sent",
      { id: "u1" },
      {},
      fakeDb(async () => ({ error: { message: "no table" } })),
    );
    await recordEvent(
      { warn },
      "cart_sent",
      { id: "u1" },
      {},
      fakeDb(async () => {
        throw new Error("network");
      }),
    );
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[0]).toEqual(["event.record_failed", { type: "cart_sent", err: "Error: no table" }]);
  });
});

describe("cartValue", () => {
  it("adds quantity × price of the lines put in the cart, rounded to cents", () => {
    expect(
      cartValue([
        { line: { qty: 2, price: 1.15 } },
        { line: { qty: 0.5, price: 10 } },
        { line: { qty: 1, price: null } },
        {}, // missing: nothing added
      ]),
    ).toBe(7.3);
    expect(cartValue([])).toBe(0);
  });
});
