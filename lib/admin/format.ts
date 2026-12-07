// Formatting for the admin panel (Bulgarian only: the panel is for the owner, not for users).

/** "07.12.2026, 14:05" in Sofia time; "—" for nothing. */
export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("bg-BG", {
    timeZone: "Europe/Sofia",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** A week (its Monday, "2026-12-07") as "07.12 – 13.12". */
export function weekLabel(monday: string): string {
  const d = new Date(`${monday}T12:00:00Z`);
  const end = new Date(d);
  end.setUTCDate(d.getUTCDate() + 6);
  const f = (x: Date) => `${String(x.getUTCDate()).padStart(2, "0")}.${String(x.getUTCMonth() + 1).padStart(2, "0")}`;
  return `${f(d)} – ${f(end)}`;
}

/** Share of a whole as "40%"; "—" when there is no whole. */
export function percent(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";
}

/** Money without the cents when they are zero: "1 250 €", "70,50 €". */
export function money(n: number | null | undefined): string {
  if (n == null) return "—";
  const whole = Number.isInteger(n);
  return `${new Intl.NumberFormat("bg-BG", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(n)} €`;
}

/** Cohort cell: a later week of a cohort that has not happened yet is empty, not 0%. */
export function cohortCell(cohort: string, offset: number, part: number, whole: number, today = new Date()): string {
  const start = new Date(`${cohort}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() + 7 * offset);
  return start.getTime() > today.getTime() ? "" : percent(part, whole);
}

export const EVENT_LABEL: Record<string, string> = {
  plan_created: "Направи план",
  plan_failed: "Неуспешен план",
  cart_sent: "Изпрати в eBag",
  ebag_connected: "Свърза eBag",
};

export const GOAL_LABEL: Record<string, string> = { lose: "Отслабване", maintain: "Поддържане", gain: "Покачване" };

export const REASON_LABEL: Record<string, string> = {
  budget_too_low: "Малък бюджет",
  no_recipes: "Няма рецепти",
  no_meal_plan: "Няма план",
  timeout: "Изтече времето",
};
