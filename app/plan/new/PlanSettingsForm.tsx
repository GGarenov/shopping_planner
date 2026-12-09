"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BudgetField, Chips, Choice, NumberField } from "@/components/form/fields";
import { computeTargets, type Activity, type Goal, type Sex } from "@/lib/planner/targets";
import {
  ACTIVITY_OPTIONS,
  ALLERGEN_OPTIONS,
  BREAKFAST_OPTIONS,
  EQUIPMENT_OPTIONS,
  EXCLUDE_OPTIONS,
  GOAL_OPTIONS,
  MODE_OPTIONS,
  PANTRY_OPTIONS,
  SEX_OPTIONS,
  SHOPPING_OPTIONS,
  type BreakfastStyle,
  type NutritionMode,
  type ShoppingStyle,
} from "@/lib/profile/options";
import { targetsOverrideSchema } from "@/lib/profile/schema";
import type { Equipment } from "@/lib/recipes/equipment";
import { PlanLoading } from "@/components/PlanLoading";
import type { TeaserRecipe } from "@/lib/recipes/teaser";
import { usePlanGenerator } from "../usePlanGenerator";
import { savePlanSettings } from "./actions";

export interface SettingsValues {
  sex: Sex;
  age: string;
  height_cm: string;
  weight_kg: string;
  activity: Activity;
  goal: Goal;
  budget_eur: string;
  nutrition_mode: NutritionMode;
  exclude_tags: string[];
  allergens: string[];
  pantry: string[];
  breakfast_style: BreakfastStyle;
  shopping_style: ShoppingStyle;
  /** Kitchen equipment (profiles.options.equipment). */
  equipment: Equipment[];
  manual: boolean;
  kcal_min: string;
  kcal_max: string;
  protein_min: string;
  kcal_tolerance?: number;
}

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function PlanSettingsForm({ initial, teaser = [] }: { initial: SettingsValues; teaser?: TeaserRecipe[] }) {
  const tp = useTranslations("plan");
  const t = useTranslations("plan.settings");
  const tg = useTranslations("plan.generate");
  const tc = useTranslations("common");
  const to = useTranslations("options");
  /** Option label from the "options" namespace, or the Bulgarian label from lib/profile/options while a key is missing. */
  const opt = (key: string, fallback: string) => (to.has(key) ? to(key) : fallback);
  const chips = (group: string, list: { value: string; label: string }[]) =>
    list.map((o) => ({ value: o.value, label: opt(`${group}.${o.value}`, o.label) }));
  const te = useTranslations("errors");
  const [v, setV] = useState(initial);
  // Manual targets: typed in, then confirmed into a summary (the fields are too cramped to read on a phone).
  const [editingTargets, setEditingTargets] = useState(false);
  const [targetsError, setTargetsError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const gen = usePlanGenerator();
  const set = <K extends keyof SettingsValues>(k: K, val: SettingsValues[K]) => {
    setV((s) => ({ ...s, [k]: val }));
    gen.setError(null);
  };

  // Targets recalculated live from the body data (shown when not set by hand).
  const computed = useMemo(() => {
    const n = { age: Number(v.age), height_cm: Number(v.height_cm), weight_kg: Number(v.weight_kg) };
    if (!(n.age >= 14 && n.height_cm >= 120 && n.weight_kg >= 30)) return null;
    return computeTargets({
      sex: v.sex,
      activity: v.activity,
      goal: v.goal,
      nutrition_mode: v.nutrition_mode,
      kcal_tolerance: v.kcal_tolerance,
      ...n,
    });
  }, [v.sex, v.age, v.height_cm, v.weight_kg, v.activity, v.goal, v.nutrition_mode, v.kcal_tolerance]);

  /** Checks the manual targets with the server's rules and, if they pass, shows them as a summary. */
  const confirmTargets = () => {
    const r = targetsOverrideSchema.safeParse({ kcal_min: v.kcal_min, kcal_max: v.kcal_max, protein_min: v.protein_min });
    if (!r.success) {
      const key = r.error.issues[0]?.message ?? "";
      return setTargetsError(te.has(key) ? te(key) : te("invalidValues"));
    }
    setV((s) => ({
      ...s,
      kcal_min: String(r.data.kcal_min),
      kcal_max: String(r.data.kcal_max),
      protein_min: String(r.data.protein_min),
    }));
    setTargetsError(null);
    setEditingTargets(false);
  };
  const switchToAutoTargets = () => {
    set("manual", false);
    setEditingTargets(false);
    setTargetsError(null);
  };

  const busy = saving || gen.busy;
  const submit = () =>
    startSaving(async () => {
      const res = await savePlanSettings({
        sex: v.sex,
        age: v.age,
        height_cm: v.height_cm,
        weight_kg: v.weight_kg,
        activity: v.activity,
        goal: v.goal,
        budget_eur: v.budget_eur,
        nutrition_mode: v.nutrition_mode,
        exclude_tags: v.exclude_tags,
        allergens: v.allergens,
        pantry: v.pantry,
        breakfast_style: v.breakfast_style,
        shopping_style: v.shopping_style,
        equipment: v.equipment,
        targets: v.manual ? { mode: "manual", kcal_min: v.kcal_min, kcal_max: v.kcal_max, protein_min: v.protein_min } : { mode: "auto" },
      });
      if (res.error) return gen.setError(res.error);
      await gen.generate();
    });

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <Link href="/plan" className="btn-ghost -ml-3 self-start">
          {tc("back")}
        </Link>
        <h1 className="text-2xl font-bold">{tp("newPlan")}</h1>
        <p className="text-subtle">{t("intro")}</p>
      </header>

      <section className="card flex flex-col gap-3" aria-labelledby="s-budget">
        <h2 id="s-budget" className="text-lg font-semibold">
          {t("budget")}
        </h2>
        <BudgetField value={v.budget_eur} onChange={(x) => set("budget_eur", x)} />
      </section>

      <section className="card flex flex-col gap-3" aria-labelledby="s-goal">
        <h2 id="s-goal" className="text-lg font-semibold">
          {t("weightGoal")}
        </h2>
        <NumberField id="weight" label={t("weight")} unit={t("kg")} value={v.weight_kg} onChange={(x) => set("weight_kg", x)} decimal />
        <div role="radiogroup" aria-label={t("goal")} className="flex flex-col gap-2">
          {GOAL_OPTIONS.map((o) => (
            <Choice
              key={o.value}
              checked={v.goal === o.value}
              onClick={() => set("goal", o.value)}
              label={opt(`goal.${o.value}.label`, o.label)}
              sub={opt(`goal.${o.value}.hint`, o.hint)}
            />
          ))}
        </div>
      </section>

      <section className="card flex flex-col gap-3" aria-labelledby="s-targets">
        <h2 id="s-targets" className="text-lg font-semibold">
          {t("targets")}
        </h2>
        {!v.manual ? (
          <>
            <p className="text-2xl font-bold tabular-nums">
              {computed ? (
                <>
                  {computed.kcal_min}–{computed.kcal_max} <span className="text-base font-normal">kcal</span> · ≥ {computed.protein_min}{" "}
                  <span className="text-base font-normal">{t("proteinUnit")}</span>
                </>
              ) : (
                <span className="text-base font-normal text-subtle">{t("fillBody")}</span>
              )}
            </p>
            <p className="text-sm text-subtle">{t("computedNote")}</p>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setV((s) => ({
                  ...s,
                  manual: true,
                  kcal_min: s.kcal_min || String(computed?.kcal_min ?? ""),
                  kcal_max: s.kcal_max || String(computed?.kcal_max ?? ""),
                  protein_min: s.protein_min || String(computed?.protein_min ?? ""),
                }));
                setEditingTargets(true);
              }}
            >
              {t("setManually")}
            </button>
          </>
        ) : (
          <>
            {editingTargets ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <NumberField id="kmin" label={t("kcalFrom")} unit="" value={v.kcal_min} onChange={(x) => set("kcal_min", x)} />
                  <NumberField id="kmax" label={t("kcalTo")} unit="" value={v.kcal_max} onChange={(x) => set("kcal_max", x)} />
                </div>
                <NumberField
                  id="pmin"
                  label={t("proteinMin")}
                  unit={t("gPerDay")}
                  value={v.protein_min}
                  onChange={(x) => set("protein_min", x)}
                />
                {targetsError && (
                  <p className="error" role="alert">
                    {targetsError}
                  </p>
                )}
                <button type="button" className="btn-secondary" onClick={confirmTargets}>
                  {t("confirm")}
                </button>
              </>
            ) : (
              <>
                <p className="text-2xl font-bold tabular-nums">
                  {v.kcal_min}–{v.kcal_max} <span className="text-base font-normal">kcal</span> · ≥ {v.protein_min}{" "}
                  <span className="text-base font-normal">{t("proteinUnit")}</span>
                </p>
                <p className="text-sm text-subtle">{t("manualNote")}</p>
                <button type="button" className="btn-secondary" onClick={() => setEditingTargets(true)}>
                  {t("change")}
                </button>
              </>
            )}
            <button type="button" className="btn-ghost" onClick={switchToAutoTargets}>
              {t("auto")}
              {computed
                ? t("autoValues", {
                    kcalMin: String(computed.kcal_min),
                    kcalMax: String(computed.kcal_max),
                    protein: String(computed.protein_min),
                  })
                : ""}
            </button>
          </>
        )}
      </section>

      <section className="card flex flex-col gap-3" aria-labelledby="s-food">
        <h2 id="s-food" className="text-lg font-semibold">
          {t("food")}
        </h2>
        <h3 className="font-medium">{t("mode")}</h3>
        <div role="radiogroup" aria-label={t("mode")} className="flex flex-col gap-2">
          {MODE_OPTIONS.map((o) => (
            <Choice
              key={o.value}
              checked={v.nutrition_mode === o.value}
              onClick={() => set("nutrition_mode", o.value)}
              label={opt(`mode.${o.value}.label`, o.label)}
              sub={opt(`mode.${o.value}.hint`, o.hint)}
            />
          ))}
        </div>
        <h3 className="font-medium">{t("dontEat")}</h3>
        <Chips
          options={chips("exclude", EXCLUDE_OPTIONS)}
          selected={v.exclude_tags}
          onToggle={(x) => set("exclude_tags", toggle(v.exclude_tags, x))}
        />
        <h3 className="font-medium">{t("allergies")}</h3>
        <Chips
          options={chips("allergen", ALLERGEN_OPTIONS)}
          selected={v.allergens}
          onToggle={(x) => set("allergens", toggle(v.allergens, x))}
        />
      </section>

      <section className="card flex flex-col gap-3" aria-labelledby="s-style">
        <h2 id="s-style" className="text-lg font-semibold">
          {t("style")}
        </h2>
        <h3 className="font-medium">{t("breakfast")}</h3>
        <div role="radiogroup" aria-label={t("breakfast")} className="flex flex-col gap-2">
          {BREAKFAST_OPTIONS.map((o) => (
            <Choice
              key={o.value}
              checked={v.breakfast_style === o.value}
              onClick={() => set("breakfast_style", o.value)}
              label={opt(`breakfast.${o.value}.label`, o.label)}
              sub={opt(`breakfast.${o.value}.hint`, o.hint)}
            />
          ))}
        </div>
        <h3 className="font-medium">{t("shopping")}</h3>
        <div role="radiogroup" aria-label={t("shopping")} className="flex flex-col gap-2">
          {SHOPPING_OPTIONS.map((o) => (
            <Choice
              key={o.value}
              checked={v.shopping_style === o.value}
              onClick={() => set("shopping_style", o.value)}
              label={opt(`shopping.${o.value}.label`, o.label)}
              sub={opt(`shopping.${o.value}.hint`, o.hint)}
            />
          ))}
        </div>
      </section>

      <section className="card flex flex-col gap-3" aria-labelledby="s-kitchen">
        <h2 id="s-kitchen" className="text-lg font-semibold">
          {t("kitchen")}
        </h2>
        <p className="text-sm text-subtle">{t("kitchenNote")}</p>
        <Chips
          options={chips("equipment", EQUIPMENT_OPTIONS)}
          selected={v.equipment}
          onToggle={(x) => set("equipment", toggle(v.equipment, x) as Equipment[])}
        />
      </section>

      <details className="card flex flex-col gap-3">
        <summary className="cursor-pointer text-lg font-semibold">{t("more")}</summary>
        <div className="mt-3 flex flex-col gap-3">
          <div role="radiogroup" aria-label={t("sex")} className="grid grid-cols-2 gap-2">
            {SEX_OPTIONS.map((o) => (
              <Choice
                key={o.value}
                checked={v.sex === o.value}
                onClick={() => set("sex", o.value)}
                label={opt(`sex.${o.value}`, o.label)}
              />
            ))}
          </div>
          <NumberField id="age" label={t("age")} unit={t("years")} value={v.age} onChange={(x) => set("age", x)} />
          <NumberField id="height" label={t("height")} unit={t("cm")} value={v.height_cm} onChange={(x) => set("height_cm", x)} />
          <h3 className="font-medium">{t("activityQ")}</h3>
          <div role="radiogroup" aria-label={t("activity")} className="flex flex-col gap-2">
            {ACTIVITY_OPTIONS.map((o) => (
              <Choice
                key={o.value}
                checked={v.activity === o.value}
                onClick={() => set("activity", o.value)}
                label={opt(`activity.${o.value}.label`, o.label)}
                sub={opt(`activity.${o.value}.example`, o.example)}
              />
            ))}
          </div>
          <h3 className="font-medium">{t("pantry")}</h3>
          <p className="text-sm text-subtle">{t("pantryNote")}</p>
          <Chips options={chips("pantry", PANTRY_OPTIONS)} selected={v.pantry} onToggle={(x) => set("pantry", toggle(v.pantry, x))} />
        </div>
      </details>

      <footer
        className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-border bg-background/95 px-4 pt-3 pb-4 backdrop-blur"
        style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
      >
        {gen.error && (
          <p className="error" role="alert">
            {gen.error}
          </p>
        )}
        {gen.info && (
          <p className="rounded-xl border border-border px-4 py-3 text-sm" role="status">
            {gen.info}
          </p>
        )}
        <button type="button" className="btn-primary" onClick={submit} disabled={busy}>
          {gen.busy ? tg("creating") : saving ? tc("saving") : tg("createThe")}
        </button>
        <PlanLoading busy={gen.busy} step={gen.stepText} note={tg("loadingNote30")} recipes={teaser} seconds={30} />
      </footer>
    </div>
  );
}
