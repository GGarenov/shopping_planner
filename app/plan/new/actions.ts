"use server";

import { getTranslations } from "next-intl/server";
import { getUserAndProfile } from "@/lib/profile/load";
import { dietForMode } from "@/lib/profile/options";
import { errorKey, planSettingsSchema } from "@/lib/profile/schema";
import { requestLog } from "@/lib/requestLog";

/** Saves the "new plan" settings into the profile (they stay for next time). The client then generates the plan. */
export async function savePlanSettings(input: unknown): Promise<{ error?: string }> {
  const t = await getTranslations("errors");
  const parsed = planSettingsSchema.safeParse(input);
  if (!parsed.success) return { error: t(errorKey(parsed.error.issues[0]?.message)) };
  const { targets, breakfast_style, shopping_style, equipment, ...fields } = parsed.data;
  const { supabase, user, profile } = await getUserAndProfile();
  const options = { ...(profile?.options ?? {}), breakfast_style, shopping_style, equipment };
  const targets_override =
    targets.mode === "manual" ? { kcal_min: targets.kcal_min, kcal_max: targets.kcal_max, protein_min: targets.protein_min } : null;
  const { error } = await supabase
    .from("profiles")
    .update({ ...fields, diet: dietForMode(fields.nutrition_mode, profile?.diet), options, targets_override })
    .eq("user_id", user.id);
  if (error) {
    (await requestLog({ action: "savePlanSettings" })).error("plan_settings.save_failed", {
      code: error.code,
      err: new Error(error.message),
    });
    return { error: t("saveSettingsFailed") };
  }
  return {};
}
