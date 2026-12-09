import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { requireCompleteProfile } from "@/lib/profile/load";
import { equipmentOf, nutritionMode, planStyles } from "@/lib/profile/options";
import { teaserRecipes } from "@/lib/recipes/teaser";
import { PlanSettingsForm, type SettingsValues } from "./PlanSettingsForm";

export async function generateMetadata(): Promise<Metadata> {
  const [t, tc] = await Promise.all([getTranslations("plan"), getTranslations("common")]);
  return { title: `${t("newPlan")} · ${tc("appName")}` };
}

export default async function NewPlanPage() {
  const { profile: p } = await requireCompleteProfile();
  const o = p.targets_override;
  const initial: SettingsValues = {
    sex: p.sex,
    age: String(p.age),
    height_cm: String(p.height_cm),
    weight_kg: String(p.weight_kg),
    activity: p.activity,
    goal: p.goal,
    budget_eur: String(p.budget_eur),
    nutrition_mode: nutritionMode(p),
    exclude_tags: p.exclude_tags,
    allergens: p.allergens,
    pantry: p.pantry,
    ...planStyles(p.options),
    equipment: equipmentOf(p.options),
    manual: !!o,
    kcal_min: o ? String(o.kcal_min) : "",
    kcal_max: o ? String(o.kcal_max) : "",
    protein_min: o ? String(o.protein_min) : "",
    kcal_tolerance: p.options.kcal_tolerance,
  };
  return (
    <main className="page pb-0">
      <PlanSettingsForm initial={initial} teaser={teaserRecipes(await getLocale())} />
    </main>
  );
}
