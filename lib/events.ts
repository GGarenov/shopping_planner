// Usage events for the admin panel (supabase/migrations/20261207000000_events_admin.sql). Written with the service
// role: users cannot read or write the table. Recording an event never fails the user's request.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Logger } from "@/lib/log";
import { createAdminClient } from "@/lib/supabase/server";

export type EventType = "plan_created" | "plan_failed" | "cart_sent" | "ebag_connected";

/** Only business numbers here: never body data (sex, age, height, weight) or anything typed by the user. */
export type EventData = Record<string, string | number | boolean | null>;

export async function recordEvent(
  log: Pick<Logger, "warn">,
  type: EventType,
  user: { id: string; is_anonymous?: boolean },
  data: EventData = {},
  admin?: SupabaseClient,
): Promise<void> {
  try {
    const { error } = await (admin ?? createAdminClient())
      .from("events")
      .insert({ user_id: user.id, type, guest: !!user.is_anonymous, data });
    if (error) throw new Error(error.message);
  } catch (e) {
    log.warn("event.record_failed", { type, err: String(e) });
  }
}

/** What a batch of cart results put into the cart, in EUR (lines without a price count as 0). */
export function cartValue(results: { line?: { qty: number; price: number | null } }[]): number {
  const sum = results.reduce((s, r) => s + (r.line ? r.line.qty * (r.line.price ?? 0) : 0), 0);
  return Math.round(sum * 100) / 100;
}
