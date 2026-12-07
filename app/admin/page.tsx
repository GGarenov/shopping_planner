import Link from "next/link";
import { getEvents, getRetention, getSyncRuns, getTotals, getWeekly } from "@/lib/admin/data";
import { cohortCell, dateTime, GOAL_LABEL, money, percent, REASON_LABEL, weekLabel } from "@/lib/admin/format";
import { Section, Stat, Table } from "./ui";

export default async function AdminOverview() {
  const [totals, weekly, retention, failed, sync] = await Promise.all([
    getTotals(),
    getWeekly(12),
    getRetention(8),
    getEvents({ type: "plan_failed", limit: 10 }),
    getSyncRuns(5),
  ]);
  const [thisWeek, lastWeek] = weekly;

  return (
    <>
      <h1 className="text-2xl font-extrabold">Обзор</h1>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Хора с план (общо)" value={totals.people} hint={`${totals.accounts} акаунта · ${totals.guests} гости сега`} />
        <Stat label="Активни тази седмица" value={thisWeek?.active_users ?? 0} hint={`миналата: ${lastWeek?.active_users ?? 0}`} />
        <Stat
          label="Планове (общо)"
          value={totals.plans}
          hint={`${totals.plans_failed} неуспешни (${percent(totals.plans_failed, totals.plans + totals.plans_failed)})`}
        />
        <Stat label="Изпратени в eBag" value={totals.carts} hint={`${totals.ebag_connected} свързани с eBag сега`} />
        <Stat label="Стойност в количките" value={money(totals.cart_value_eur)} hint="колко е сложено, не колко е поръчано" />
        <Stat
          label="Тази седмица в eBag"
          value={money(thisWeek?.cart_value_eur ?? 0)}
          hint={`миналата: ${money(lastWeek?.cart_value_eur ?? 0)}`}
        />
        <Stat label="От план до eBag" value={percent(totals.carts, totals.plans)} hint="изпратени колички / планове" />
        <Stat label="Нови тази седмица" value={thisWeek?.new_users ?? 0} hint={`миналата: ${lastWeek?.new_users ?? 0}`} />
      </div>

      <Section title="По седмици" note="Седмицата е от понеделник до неделя. „Нови“: първият им план е тази седмица.">
        <Table head={["Седмица", "Нови", "Активни", "Планове", "Неуспешни", "Колички", "Стойност", "Свързали eBag"]}>
          {weekly.map((w) => (
            <tr key={w.week}>
              <td className="whitespace-nowrap">{weekLabel(w.week)}</td>
              <td className="num">{w.new_users}</td>
              <td className="num">{w.active_users}</td>
              <td className="num">{w.plans}</td>
              <td className="num">{w.plans_failed}</td>
              <td className="num">{w.carts}</td>
              <td className="num">{money(w.cart_value_eur)}</td>
              <td className="num">{w.ebag_connects}</td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section
        title="Връщат ли се хората?"
        note="Група = седмицата, в която човек е бил активен за първи път. Колко от тях са направили план или са изпратили в eBag 1, 2, 3 и 4 седмици по-късно. Това е най-важното число."
      >
        <Table head={["Група (седмица)", "Хора", "+1 седм.", "+2 седм.", "+3 седм.", "+4 седм."]} empty={retention.length === 0}>
          {retention.map((c) => (
            <tr key={c.cohort}>
              <td className="whitespace-nowrap">{weekLabel(c.cohort)}</td>
              <td className="num">{c.users}</td>
              {[c.week1, c.week2, c.week3, c.week4].map((n, i) => (
                <td key={i} className="num">
                  {cohortCell(c.cohort, i + 1, n, c.users)}
                </td>
              ))}
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="Последни неуспешни планове" note="Защо хората не получават план: често е малък бюджет.">
        <Table head={["Кога", "Причина", "Бюджет", "Нужен бюджет", "Цел", "Човек"]} empty={failed.length === 0}>
          {failed.map((e) => (
            <tr key={e.id}>
              <td className="whitespace-nowrap">{dateTime(e.created_at)}</td>
              <td>{REASON_LABEL[String(e.data.reason)] ?? String(e.data.reason ?? "—")}</td>
              <td className="num">{money(e.data.budget_eur as number | null)}</td>
              <td className="num">{money(e.data.min_budget_eur as number | null)}</td>
              <td>{GOAL_LABEL[String(e.data.goal)] ?? "—"}</td>
              <td>
                {e.user_id ? (
                  <Link href={`/admin/users/${e.user_id}`} className="underline">
                    {e.guest ? "гост" : "акаунт"}
                  </Link>
                ) : (
                  "изтрит"
                )}
              </td>
            </tr>
          ))}
        </Table>
      </Section>

      <Section title="Цени от eBag (нощна синхронизация)">
        <Table head={["Започна", "Свърши", "Статус", "Каталог", "Свързани", "Налични"]} empty={sync.length === 0}>
          {sync.map((s) => (
            <tr key={s.id}>
              <td className="whitespace-nowrap">{dateTime(s.started_at)}</td>
              <td className="whitespace-nowrap">{dateTime(s.finished_at)}</td>
              <td className={s.status === "success" ? "" : "font-bold text-danger"}>{s.status}</td>
              <td className="num">{String(s.stats?.catalog ?? "—")}</td>
              <td className="num">{String(s.stats?.linked ?? "—")}</td>
              <td className="num">{String(s.stats?.available ?? "—")}</td>
            </tr>
          ))}
        </Table>
      </Section>
    </>
  );
}
