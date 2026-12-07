import type { EventRow } from "@/lib/admin/data";
import { EVENT_LABEL, GOAL_LABEL, money, REASON_LABEL } from "@/lib/admin/format";

/** Two table cells: what happened, and its numbers in words. */
export function EventDetails({ event: e }: { event: EventRow }) {
  const d = e.data;
  const n = (k: string) => (typeof d[k] === "number" ? (d[k] as number) : null);
  let details = "";
  if (e.type === "plan_created")
    details = [
      `плащане ${money(n("checkout_eur"))}`,
      n("budget_eur") != null && `бюджет ${money(n("budget_eur"))}`,
      d.goal && GOAL_LABEL[String(d.goal)],
      d.cheapest && "най-евтиният план",
      d.backfill && "(от стари данни)",
    ]
      .filter(Boolean)
      .join(" · ");
  else if (e.type === "plan_failed")
    details = [
      REASON_LABEL[String(d.reason)] ?? String(d.reason ?? ""),
      `бюджет ${money(n("budget_eur"))}`,
      n("min_budget_eur") != null && `нужни ${money(n("min_budget_eur"))}`,
    ]
      .filter(Boolean)
      .join(" · ");
  else if (e.type === "cart_sent")
    details = `${money(n("value_eur"))} · добавени ${n("added") ?? 0}, заменени ${n("replaced") ?? 0}, липсват ${n("missing") ?? 0}`;
  return (
    <>
      <td className="whitespace-nowrap">
        {EVENT_LABEL[e.type] ?? e.type}
        {e.guest ? <span className="ml-1 text-xs text-subtle">(гост)</span> : null}
      </td>
      <td>{details}</td>
    </>
  );
}
