"use server";

import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getUserAndProfile } from "@/lib/profile/load";
import { dietForMode } from "@/lib/profile/options";
import { errorKey, isComplete, profileInputSchema } from "@/lib/profile/schema";
import { requestLog } from "@/lib/requestLog";

export type SaveProfileResult = { error: string } | undefined;

export async function saveProfile(input: unknown): Promise<SaveProfileResult> {
  const t = await getTranslations("errors");
  const parsed = profileInputSchema.safeParse(input);
  if (!parsed.success) return { error: t(errorKey(parsed.error.issues[0]?.message)) };

  const { supabase, user, profile } = await getUserAndProfile();
  // consent, the two plan styles and the kitchen equipment are stored in options, not columns
  const { consent: _consent, breakfast_style, shopping_style, equipment, ...fields } = parsed.data;
  void _consent;
  const options = {
    ...(profile?.options ?? {}),
    consent_at: profile?.options?.consent_at ?? new Date().toISOString(),
    breakfast_style,
    shopping_style,
    equipment,
  };

  const diet = dietForMode(fields.nutrition_mode, profile?.diet);
  const { error } = await supabase.from("profiles").upsert({ user_id: user.id, ...fields, diet, options }, { onConflict: "user_id" });
  if (error) {
    (await requestLog({ action: "saveProfile" })).error("profile.save_failed", { code: error.code, err: new Error(error.message) });
    return { error: t("saveProfileFailed") };
  }
  // First time: the wizard goes on to make the plan itself (one tap from data to plan). Editing: back to the targets.
  if (profile && isComplete(profile)) redirect("/targets");
}
