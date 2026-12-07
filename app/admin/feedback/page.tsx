import Link from "next/link";
import { getFeedback, getUsers } from "@/lib/admin/data";
import { dateTime } from "@/lib/admin/format";
import { Section } from "../ui";

export default async function AdminFeedback() {
  const [feedback, users] = await Promise.all([getFeedback(200), getUsers()]);
  const who = new Map(users.map((u) => [u.id, u.is_guest ? `Гост ${u.id.slice(0, 8)}` : (u.email ?? u.id.slice(0, 8))]));

  return (
    <>
      <h1 className="text-2xl font-extrabold">Обратна връзка</h1>
      <Section title={`${feedback.length} съобщения`} note="От формата в „Профил“. Най-новите са първи.">
        {feedback.length === 0 ? (
          <p className="text-sm text-subtle">Още няма съобщения.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {feedback.map((f) => (
              <li key={f.id} className="card flex flex-col gap-2">
                <p className="whitespace-pre-wrap">{f.message}</p>
                <p className="text-xs text-subtle">
                  {dateTime(f.created_at)}
                  {f.page && ` · страница ${f.page}`}
                  {" · "}
                  {f.user_id ? (
                    <Link href={`/admin/users/${f.user_id}`} className="underline">
                      {who.get(f.user_id) ?? f.user_id.slice(0, 8)}
                    </Link>
                  ) : (
                    "изтрит профил"
                  )}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
