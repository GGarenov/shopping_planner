import Link from "next/link";
import { getUsers } from "@/lib/admin/data";
import { dateTime, GOAL_LABEL, money } from "@/lib/admin/format";
import { Section, Table } from "../ui";

const FILTERS = [
  { key: "all", label: "Всички" },
  { key: "accounts", label: "Акаунти" },
  { key: "guests", label: "Гости" },
  { key: "ebag", label: "Изпратили в eBag" },
] as const;
type Filter = (typeof FILTERS)[number]["key"];

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const filter: Filter = FILTERS.some((f) => f.key === show) ? (show as Filter) : "all";
  const all = await getUsers();
  const users = all.filter((u) =>
    filter === "accounts" ? !u.is_guest : filter === "guests" ? u.is_guest : filter === "ebag" ? u.carts > 0 : true,
  );

  return (
    <>
      <h1 className="text-2xl font-extrabold">Потребители</h1>
      <nav aria-label="Филтър" className="flex flex-wrap gap-2 text-sm">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key === "all" ? "/admin/users" : `/admin/users?show=${f.key}`}
            aria-current={f.key === filter ? "page" : undefined}
            className={`rounded-full border border-border px-3 py-1 ${f.key === filter ? "bg-accent font-bold text-accent-fg" : "bg-muted"}`}
          >
            {f.label}
          </Link>
        ))}
      </nav>
      <Section
        title={`${users.length} души`}
        note="Само тези, които още съществуват: гостите се изтриват след 3 дни без активност. Историята им остава в „Обзор“ и „Събития“."
      >
        <Table
          head={["Кой", "Вход", "Създаден", "Последен вход", "Цел", "Бюджет", "Планове", "Последен план", "Колички", "Стойност", "eBag"]}
          empty={users.length === 0}
        >
          {users.map((u) => (
            <tr key={u.id}>
              <td className="max-w-56 truncate">
                <Link href={`/admin/users/${u.id}`} className="font-semibold underline">
                  {u.is_guest ? `Гост ${u.id.slice(0, 8)}` : (u.email ?? u.id.slice(0, 8))}
                </Link>
              </td>
              <td>{u.is_guest ? "гост" : (u.provider ?? "—")}</td>
              <td className="whitespace-nowrap">{dateTime(u.created_at)}</td>
              <td className="whitespace-nowrap">{dateTime(u.last_sign_in_at)}</td>
              <td>{(u.goal && GOAL_LABEL[u.goal]) || "—"}</td>
              <td className="num">{money(u.budget_eur)}</td>
              <td className="num">{u.plans}</td>
              <td className="whitespace-nowrap">{dateTime(u.last_plan_at)}</td>
              <td className="num">{u.carts}</td>
              <td className="num">{u.carts ? money(u.cart_value_eur) : "—"}</td>
              <td>{u.ebag_status === "connected" ? "свързан" : (u.ebag_status ?? "—")}</td>
            </tr>
          ))}
        </Table>
      </Section>
    </>
  );
}
