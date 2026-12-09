import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { getOptionalUserAndProfile } from "@/lib/profile/load";
import { DEFAULT_PANTRY, equipmentOf, nutritionMode, planStyles } from "@/lib/profile/options";
import { isComplete } from "@/lib/profile/schema";
import { teaserRecipes } from "@/lib/recipes/teaser";
import { OnboardingWizard, type WizardValues } from "./OnboardingWizard";

export async function generateMetadata(): Promise<Metadata> {
  const [t, tc] = await Promise.all([getTranslations("onboarding"), getTranslations("common")]);
  return { title: `${t("title")} · ${tc("appName")}` };
}

export default async function OnboardingPage() {
  const { user, profile } = await getOptionalUserAndProfile();
  const editing = isComplete(profile);

  const initial: WizardValues = {
    sex: profile?.sex ?? null,
    age: profile?.age?.toString() ?? "",
    height_cm: profile?.height_cm?.toString() ?? "",
    weight_kg: profile?.weight_kg?.toString() ?? "",
    activity: profile?.activity ?? null,
    goal: profile?.goal ?? null,
    budget_eur: profile?.budget_eur?.toString() ?? "100",
    nutrition_mode: nutritionMode(profile),
    exclude_tags: profile?.exclude_tags ?? [],
    allergens: profile?.allergens ?? [],
    pantry: profile ? profile.pantry : DEFAULT_PANTRY,
    ...planStyles(profile?.options),
    equipment: equipmentOf(profile?.options),
    consent: !!profile?.options?.consent_at,
  };

  return (
    <main className="page">
      <OnboardingWizard
        initial={initial}
        editing={editing}
        loggedIn={!!user}
        guest={!user || !!user.is_anonymous}
        teaser={teaserRecipes(await getLocale())}
      />
    </main>
  );
}
