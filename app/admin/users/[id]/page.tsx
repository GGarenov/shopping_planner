import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { getEvents, getUserPlans, getUsers } from "@/lib/admin/data";
import { dateTime, GOAL_LABEL, money, weekLabel } from "@/lib/admin/format";
import { Section, Stat, Table } from "../../ui";
import { EventDetails } from "../../events/EventDetails";

export default async function AdminUser({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [users, plans, events] = await Promise.all([getUsers(), getUserPlans(id), getEvents({ userId: id, limit: 200 })]);
  const user = users.find((u) => u.id === id);
  // A deleted guest has no user row any more, but their events are still here.
  if (!user && events.length === 0) notFound();

  return (
    <>
      <p className="text-sm">
        <Link href="/admin/users" className="underline">
          ‹ Потребители
        </Link>
      </p>
      <h1 className="text-2xl font-extrabold break-all">
        {user ? (user.is_guest ? `Гост ${id.slice(0, 8)}` : (user.email ?? id)) : `Изтрит гост ${id.slice(0, 8)}`}
      </h1>

      {user && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Създаден" value={dateTime(user.created_at)} hint={`последен вход: ${dateTime(user.last_sign_in_at)}`} />
          <Stat label="Цел и бюджет" value={(user.goal && GOAL_LABEL[user.goal]) || "—"} hint={`${money(user.budget_eur)} на седмица`} />
          <Stat label="Планове" value={user.plans} hint={`последен: ${dateTime(user.last_plan_at)}`} />
          <Stat
            label="Изпратени в eBag"
            value={user.carts}
            hint={`${money(user.cart_value_eur)} · eBag: ${user.ebag_status ?? "не е свързан"}`}
          />
        </div>
      )}

      <Section title="Планове" note="Само тези, които още пазим (при гост: само докато гостът съществува).">
        <Table head={["Седмица", "Направен", "Плащане"]} empty={plans.length === 0}>
          {plans.map((p) => (
            <tr key={p.id}>
              <td className="whitespace-nowrap">{weekLabel(p.week_start)}</td>
              <td className="whitespace-nowrap">{dateTime(p.created_at)}</td>
              <td className="num">{money(p.checkout_eur)}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="Събития">
        <Table head={["Кога", "Какво", "Подробности"]} empty={events.length === 0}>
          {events.map((e) => (
            <tr key={e.id}>
              <td className="whitespace-nowrap">{dateTime(e.created_at)}</td>
              <EventDetails event={e} />
            </tr>
          ))}
        </Table>
      </Section>
    </>
  );
}
