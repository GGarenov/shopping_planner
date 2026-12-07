import Link from "next/link";
import { getEvents } from "@/lib/admin/data";
import { dateTime, EVENT_LABEL } from "@/lib/admin/format";
import { Section, Table } from "../ui";
import { EventDetails } from "./EventDetails";

const TYPES = Object.keys(EVENT_LABEL);

export default async function AdminEvents({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type: raw } = await searchParams;
  const type = raw && TYPES.includes(raw) ? raw : undefined;
  const events = await getEvents({ type, limit: 300 });

  return (
    <>
      <h1 className="text-2xl font-extrabold">Събития</h1>
      <nav aria-label="Филтър" className="flex flex-wrap gap-2 text-sm">
        {[undefined, ...TYPES].map((t) => (
          <Link
            key={t ?? "all"}
            href={t ? `/admin/events?type=${t}` : "/admin/events"}
            aria-current={t === type ? "page" : undefined}
            className={`rounded-full border border-border px-3 py-1 ${t === type ? "bg-accent font-bold text-accent-fg" : "bg-muted"}`}
          >
            {t ? EVENT_LABEL[t] : "Всички"}
          </Link>
        ))}
      </nav>
      <Section title="Последните 300" note="Пазят се и след като гостът е изтрит. При изтрит профил човекът не се вижда.">
        <Table head={["Кога", "Какво", "Подробности", "Човек"]} empty={events.length === 0}>
          {events.map((e) => (
            <tr key={e.id}>
              <td className="whitespace-nowrap">{dateTime(e.created_at)}</td>
              <EventDetails event={e} />
              <td>
                {e.user_id ? (
                  <Link href={`/admin/users/${e.user_id}`} className="underline">
                    {e.user_id.slice(0, 8)}
                  </Link>
                ) : (
                  "изтрит"
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Section>
    </>
  );
}
