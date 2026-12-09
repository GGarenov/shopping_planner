// End-to-end planner test on the repo's data files (SPEC §9: "one end-to-end test that generates a plan from fixture data").
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  breakfastRule,
  DEFAULT_MAX_LEGUMES_PER_WEEK,
  hasLegumes,
  budgetMessageBg,
  generatePlan,
  MODE_RULES,
  NO_RECIPES_MESSAGE_BG,
  organicOffers,
  pickOffers,
  RED_MEAT,
  seededRandom,
  type PlanInput,
  type PlanOutput,
  type PlanProfile,
} from "./plan";
import { computeTargets } from "./targets";

const root = path.resolve(__dirname, "../..");
const read = (rel: string) => JSON.parse(readFileSync(path.join(root, rel), "utf8"));

const data: Omit<PlanInput, "profile"> = {
  ingredients: read("data/ingredients.json").ingredients,
  recipes: read("data/recipes.json").recipes,
  products: read("data/ebag_products.json").products,
};
// Generous solver time limits: alone the planner finishes in 2–3 s (Optimal), but next to ~170 other tests on a busy
// CI runner the default limits (tuned for production) can cut a solve short and make these tests flaky.
const testProfile: PlanProfile = {
  ...(read("data/profiles/test.json") as PlanProfile),
  stage1_time_limit_s: 30,
  stage2_time_limit_s: 30,
  deadline_s: 150,
};

describe("generatePlan (data/profiles/test.json)", () => {
  let out: PlanOutput;

  beforeAll(async () => {
    const res = await generatePlan({ ...data, profile: testProfile });
    if (!res.ok) throw new Error(`no plan: ${res.reason} — ${res.log.join(" | ")}`);
    out = res.output;
  }, 180_000);

  it("has 7 days × breakfast, lunch, dinner, snack", () => {
    expect(out.plan).toHaveLength(7);
    for (const day of out.plan) expect(day.meals.map((m) => m.slot)).toEqual(["breakfast", "lunch", "dinner", "snack"]);
  });

  it("every day is within the kcal range and above the protein minimum", () => {
    const tol = out.solver.stage2.kcal_window_widened_by;
    expect(tol).toBe(0);
    for (const day of out.plan) {
      expect(day.kcal).toBeGreaterThanOrEqual(out.targets.kcal_min);
      expect(day.kcal).toBeLessThanOrEqual(out.targets.kcal_max);
      expect(day.protein_g).toBeGreaterThanOrEqual(out.targets.protein_min);
    }
  });

  it("checkout fits the budget and equals the shopping list total", () => {
    expect(out.checkout_eur).toBeLessThanOrEqual(testProfile.budget_eur);
    const sum = out.shopping.reduce((a, s) => a + s.cost, 0);
    expect(out.checkout_eur).toBeCloseTo(sum, 2);
    expect(out.eaten_eur).toBeLessThanOrEqual(out.checkout_eur);
  });

  it("buys whole packs that cover what is eaten, and never buys pantry items", () => {
    for (const s of out.shopping) {
      expect(Number.isInteger(s.packs)).toBe(true);
      expect(s.packs).toBeGreaterThan(0);
      expect(s.usable_g + 1).toBeGreaterThanOrEqual(s.used_edible_g);
      expect(testProfile.pantry).not.toContain(s.ingredient_id);
    }
  });

  it("respects variety rules: ≤ 2× per recipe, ≥ 1 fish, ≤ 2 desserts", () => {
    const meals = out.plan.flatMap((d) => d.meals);
    const counts = new Map<string, number>();
    for (const m of meals) counts.set(m.recipe_id, (counts.get(m.recipe_id) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(testProfile.max_repeats ?? 4);
    for (const day of out.plan) expect(new Set(day.meals.map((m) => m.recipe_id)).size).toBe(day.meals.length); // never twice a day
    const recipes = new Map(data.recipes.map((r) => [r.id, r]));
    const fish = meals.filter(
      (m) => (m.slot === "lunch" || m.slot === "dinner") && ["fish", "seafood"].includes(recipes.get(m.recipe_id)?.protein ?? ""),
    );
    expect(fish.length).toBeGreaterThanOrEqual(1);
    expect(meals.filter((m) => recipes.get(m.recipe_id)?.treat).length).toBeLessThanOrEqual(2);
  });

  it("every meal has positive grams and macros that add up to the day totals", () => {
    for (const day of out.plan) {
      for (const m of day.meals) for (const i of m.items) expect(i.grams).toBeGreaterThan(0);
      expect(Math.abs(day.meals.reduce((a, m) => a + m.kcal, 0) - day.kcal)).toBeLessThanOrEqual(1);
    }
  });
});

describe("generatePlan — no plan possible", () => {
  it("budget too low: says so and names the cheapest plan it found", async () => {
    const res = await generatePlan({ ...data, profile: { ...testProfile, budget_eur: 15 } });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.reason).toBe("budget_too_low");
    expect(res.min_budget_eur).toBeGreaterThan(15);
    expect(res.message).toBe(budgetMessageBg(15, res.min_budget_eur!));
    expect(res.message).toMatch(/^С бюджет 15 € .* около \d+ €/);
  }, 180_000);

  it("not enough recipes for the diet: says so (vegan without vegan breakfasts)", async () => {
    // The data has a couple of vegan breakfasts since 2026-12; take them out so no breakfast fits the diet.
    const recipes = data.recipes.filter(
      (r) => !((r.diets as string[] | undefined)?.includes("vegan") && r.meal_types.includes("breakfast")),
    );
    const res = await generatePlan({ ...data, recipes, profile: { ...testProfile, diet: "vegan" } });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toBe("no_recipes");
      expect(res.message).toBe(NO_RECIPES_MESSAGE_BG);
    }
  });
});

describe("generatePlan — new plan", () => {
  it("avoid_recipes steers to a different week", async () => {
    const ids = (o: PlanOutput) => new Set(o.plan.flatMap((d) => d.meals.map((m) => m.recipe_id)));
    const first = await generatePlan({ ...data, profile: testProfile });
    if (!first.ok) throw new Error(first.reason);
    const prev = ids(first.output);
    // Variety is what is checked here, not the budget: give it room so the result does not depend on timing.
    const second = await generatePlan({ ...data, profile: { ...testProfile, budget_eur: 150, avoid_recipes: [...prev] } });
    if (!second.ok) throw new Error(second.reason);
    const shared = [...ids(second.output)].filter((id) => prev.has(id)).length;
    expect(shared).toBeLessThan(prev.size);
  }, 180_000);
});

describe("pickOffers", () => {
  const o = (price: number, usable_g: number, source = "usda") => ({ price, usable_g, per_g: price / usable_g, macros: { source } });

  it("counts the same pack (other flavours) once and keeps the cheapest pack", () => {
    const tub = [o(72.97, 2270), o(72.97, 2270), o(72.97, 2270)];
    const picked = pickOffers([...tub, o(36.49, 1000), o(39.17, 900), o(79.53, 908), o(1.68, 31)], 3);
    expect(picked.map((p) => p.price)).toEqual([72.97, 36.49, 39.17, 1.68]);
  });

  it("keeps the cheapest per gram first and prefers label macros among equal packs", () => {
    const picked = pickOffers([o(2, 100), o(1, 100), o(1, 100, "label")], 3);
    expect(picked[0]).toMatchObject({ price: 1, macros: { source: "label" } });
    expect(picked).toHaveLength(2);
  });
});

describe("variety rules (agents/plan_update.md, Phase 1)", () => {
  const recipes = new Map(data.recipes.map((r) => [r.id, r]));
  const ids = (o: PlanOutput) => o.plan.flatMap((d) => d.meals.map((m) => m.recipe_id));
  const breakfasts = (o: PlanOutput) => o.plan.flatMap((d) => d.meals.filter((m) => m.slot === "breakfast").map((m) => m.recipe_id));
  const plan = async (extra: Partial<PlanProfile>) => {
    const res = await generatePlan({ ...data, profile: { ...testProfile, ...extra } });
    if (!res.ok) throw new Error(`no plan: ${res.reason} — ${res.log.join(" | ")}`);
    return res.output;
  };

  it("breakfastRule scales to the number of days", () => {
    expect(breakfastRule("eggs", 7)).toEqual({ eggs: 4, other: 0 });
    expect(breakfastRule("mixed", 7)).toEqual({ eggs: 3, other: 2 });
    expect(breakfastRule("sweet", 7)).toEqual({ eggs: 0, other: 0 });
    expect(breakfastRule(null, 7)).toEqual({ eggs: 0, other: 0 });
    expect(breakfastRule("mixed", 3)).toEqual({ eggs: 2, other: 1 });
  });

  it("seededRandom: the same seed gives the same numbers", () => {
    const a = seededRandom(42),
      b = seededRandom(42),
      c = seededRandom(43);
    const xs = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(xs);
    expect(c()).not.toBe(xs[0]);
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it("mixed breakfasts: no breakfast more than 2×, at least 3 with eggs and 2 without; the same seed gives the same plan", async () => {
    const out = await plan({ breakfast_style: "mixed", variety_seed: 7 });
    const b = breakfasts(out);
    const counts = new Map<string, number>();
    for (const id of b) counts.set(id, (counts.get(id) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
    const eggs = b.filter((id) => recipes.get(id)?.protein === "eggs").length;
    expect(eggs).toBeGreaterThanOrEqual(3);
    expect(b.length - eggs).toBeGreaterThanOrEqual(2);
    expect(out.solver.variety_seed).toBe(7);
    expect(out.solver.variety_relaxed).toBeUndefined();
    const again = await plan({ breakfast_style: "mixed", variety_seed: 7 });
    expect(ids(again)).toEqual(ids(out));
  }, 180_000);

  it("egg breakfasts: at least 4 a week", async () => {
    const out = await plan({ breakfast_style: "eggs", variety_seed: 1 });
    expect(breakfasts(out).filter((id) => recipes.get(id)?.protein === "eggs").length).toBeGreaterThanOrEqual(4);
  }, 180_000);

  it("budget first: when the varied plan does not fit, the cheapest plan is made instead of 'budget too low'", async () => {
    // a 50 kg woman, 55 EUR: with this seed the varied week costs ~79 EUR, the cheapest ~53 EUR (2026-12-03 data)
    const res = await generatePlan({
      ...data,
      profile: {
        ...testProfile,
        sex: "female",
        age: 30,
        height_cm: 165,
        weight_kg: 50,
        budget_eur: 55,
        breakfast_style: "mixed",
        variety_seed: 5,
      },
    });
    if (!res.ok) throw new Error(`no plan: ${res.reason} — ${res.log.join(" | ")}`);
    expect(res.output.checkout_eur).toBeLessThanOrEqual(55 * 1.05);
    expect(res.output.solver.budget_fallback).toBe(true);
  }, 180_000);

  it("a vegetarian with a high protein target still gets a plan (variety rules dropped), without meat or fish", async () => {
    const out = await plan({ diet: "vegetarian", breakfast_style: "mixed", variety_seed: 4 });
    const meat = new Set(["chicken", "turkey", "pork", "beef", "mixed_meat", "fish", "seafood"]);
    for (const id of ids(out)) expect(meat.has(recipes.get(id)?.protein ?? "")).toBe(false);
  }, 180_000);
});

describe("nutrition modes (agents/plan_update.md, Phase 2)", () => {
  const recipes = new Map(data.recipes.map((r) => [r.id, r]));
  const mains = (o: PlanOutput) => o.plan.flatMap((d) => d.meals.filter((m) => m.slot === "lunch" || m.slot === "dinner"));
  const protein = (id: string) => recipes.get(id)?.protein ?? "";
  const plan = async (extra: Partial<PlanProfile>) => {
    const res = await generatePlan({ ...data, profile: { ...testProfile, breakfast_style: "mixed", variety_seed: 3, ...extra } });
    if (!res.ok) throw new Error(`no plan: ${res.reason} — ${res.log.join(" | ")}`);
    return res.output;
  };

  it("MODE_RULES: Mediterranean 3 fish / 1 red meat, Vegetarian filters vegetarian, High protein prefers its tag", () => {
    expect(MODE_RULES.mediterranean).toMatchObject({ min_fish: 3, max_red_meat: 1, prefer: { tag: "mediterranean" } });
    expect(MODE_RULES.vegetarian.diet).toBe("vegetarian");
    expect(MODE_RULES.high_protein.prefer?.tag).toBe("high_protein");
    expect(MODE_RULES.balanced).toEqual({});
    expect([...RED_MEAT].sort()).toEqual(["beef", "mixed_meat", "pork"]);
  });

  it("Mediterranean: at least 3 fish and at most 1 red meat lunch/dinner, mostly Mediterranean dishes", async () => {
    const out = await plan({ nutrition_mode: "mediterranean" });
    const m = mains(out);
    expect(m.filter((x) => ["fish", "seafood"].includes(protein(x.recipe_id))).length).toBeGreaterThanOrEqual(3);
    expect(m.filter((x) => RED_MEAT.has(protein(x.recipe_id))).length).toBeLessThanOrEqual(1);
    expect(m.filter((x) => recipes.get(x.recipe_id)?.tags?.includes("mediterranean")).length).toBeGreaterThanOrEqual(5);
    expect(out.solver.nutrition_mode).toBe("mediterranean");
    expect(out.solver.variety_relaxed).toBeUndefined();
  }, 180_000);

  it("Vegetarian mode (no diet set): no meat or fish", async () => {
    const out = await plan({ nutrition_mode: "vegetarian", diet: null });
    const meat = new Set(["chicken", "turkey", "pork", "beef", "mixed_meat", "fish", "seafood"]);
    for (const d of out.plan) for (const x of d.meals) expect(meat.has(protein(x.recipe_id)), x.recipe_id).toBe(false);
  }, 180_000);

  it("High protein: 2.2 g/kg target met every day, mostly high-protein dishes", async () => {
    const out = await plan({ nutrition_mode: "high_protein" });
    expect(out.targets.protein_min).toBe(computeTargets({ ...testProfile, nutrition_mode: "high_protein" }).protein_min);
    expect(out.targets.protein_min).toBe(170);
    for (const d of out.plan) expect(d.protein_g).toBeGreaterThanOrEqual(170);
    const meals = out.plan.flatMap((d) => d.meals.filter((x) => x.slot !== "snack"));
    const tagged = meals.filter((x) => recipes.get(x.recipe_id)?.tags?.includes("high_protein")).length;
    expect(tagged / meals.length).toBeGreaterThanOrEqual(0.6);
  }, 180_000);
});

describe("shopping style Quality / Organic (agents/plan_update.md, Phase 3)", () => {
  const offer = (price: number, usable_g: number, organic = false) => ({ price, usable_g, per_g: price / usable_g, product: { organic } });

  it("organicOffers adds the cheapest organic per gram and the cheapest organic pack, if not picked already", () => {
    const cheap = offer(1, 500);
    const bioBig = offer(6, 1000, true); // 0.006 per g
    const bioSmall = offer(4, 400, true); // 0.01 per g, cheaper pack
    const bioDear = offer(9, 500, true);
    expect(organicOffers([cheap, bioBig, bioSmall, bioDear], [cheap])).toEqual([bioBig, bioSmall]);
    expect(organicOffers([cheap, bioBig], [cheap, bioBig])).toEqual([]);
    expect(organicOffers([cheap], [cheap])).toEqual([]);
  });

  it("Quality buys organic products where they exist and stays within the budget", async () => {
    const run = async (shopping_style: "balanced" | "quality") => {
      const res = await generatePlan({ ...data, profile: { ...testProfile, breakfast_style: "mixed", variety_seed: 1, shopping_style } });
      if (!res.ok) throw new Error(`no plan: ${res.reason} — ${res.log.join(" | ")}`);
      return res.output;
    };
    const quality = await run("quality");
    const organic = quality.shopping.filter((s) => s.organic);
    expect(organic.length).toBeGreaterThanOrEqual(3);
    expect(quality.checkout_eur).toBeLessThanOrEqual(testProfile.budget_eur);
    expect(quality.solver.shopping_style).toBe("quality");
    // every product marked organic in the list is organic in the data
    const products = new Map(data.products.map((p) => [p.ebag_id, p]));
    for (const s of organic) expect(products.get(s.ebag_id)?.organic).toBe(true);
    const balanced = await run("balanced");
    expect(organic.length).toBeGreaterThan(balanced.shopping.filter((s) => s.organic).length);
  }, 180_000);

  it("Quality never goes over a tight budget for organic products", async () => {
    // test profile (96 kg man): a Balanced week costs ~86–88 EUR (seed 1, 2026-12-03 data)
    const res = await generatePlan({
      ...data,
      profile: { ...testProfile, budget_eur: 90, breakfast_style: "mixed", variety_seed: 1, shopping_style: "quality" },
    });
    if (!res.ok) throw new Error(`no plan: ${res.reason} — ${res.log.join(" | ")}`);
    expect(res.output.checkout_eur).toBeLessThanOrEqual(90);
  }, 180_000);
});

describe("«Не ям»: бобови и паста (agents/bug_fix_and_improvements.md, етап A)", () => {
  const ingredients = new Map(data.ingredients.map((i) => [i.id, i]));
  const recipes = new Map(data.recipes.map((r) => [r.id, r]));

  it("legumes and pasta are tagged on the ingredients and reach the recipes, salads with chickpeas included", () => {
    for (const id of ["lentils_red", "lentils_brown", "chickpeas_dry", "chickpeas_canned", "beans_white_dry", "beans_canned"])
      expect(ingredients.get(id)?.tags, id).toContain("legumes");
    for (const id of ["pasta", "pasta_wholewheat"]) expect(ingredients.get(id)?.tags, id).toContain("pasta");
    for (const id of ["bob_chorba_dzhodzhen", "leshta_yahniya", "salata_nahut_krastavitsa_domati"])
      expect(recipes.get(id)?.exclusion_tags, id).toContain("legumes");
    expect(recipes.get("pasta_boloneze")?.exclusion_tags).toContain("pasta");
  });

  it("with legumes and pasta excluded, no meal of the week uses them", async () => {
    const res = await generatePlan({
      ...data,
      profile: { ...testProfile, exclude_tags: ["legumes", "pasta"], breakfast_style: "mixed", variety_seed: 5 },
    });
    if (!res.ok) throw new Error(`no plan: ${res.reason} — ${res.log.join(" | ")}`);
    for (const d of res.output.plan)
      for (const m of d.meals)
        for (const it of m.items) {
          const tags = ingredients.get(it.id)?.tags ?? [];
          expect(tags.includes("legumes") || tags.includes("pasta"), `${m.recipe_id}: ${it.id}`).toBe(false);
        }
  }, 180_000);
});

describe("legume cap (agents/bug_fix_and_improvements.md, A6)", () => {
  const recipes = new Map(data.recipes.map((r) => [r.id, r]));
  const legumeMeals = (o: PlanOutput) => o.plan.flatMap((d) => d.meals).filter((m) => hasLegumes(recipes.get(m.recipe_id)!));

  it("by default at most 2 meals with legumes a week (they were half the lunches and dinners)", async () => {
    expect(DEFAULT_MAX_LEGUMES_PER_WEEK).toBe(2);
    for (const variety_seed of [1, 3]) {
      const res = await generatePlan({ ...data, profile: { ...testProfile, breakfast_style: "mixed", variety_seed } });
      if (!res.ok) throw new Error(`no plan: ${res.reason} — ${res.log.join(" | ")}`);
      expect(legumeMeals(res.output).length).toBeLessThanOrEqual(2);
      expect(res.output.solver.variety_relaxed).toBeUndefined();
    }
  }, 300_000);

  it("the cap is a setting: null lifts it", async () => {
    const res = await generatePlan({
      ...data,
      profile: { ...testProfile, breakfast_style: "mixed", variety_seed: 1, max_legumes_per_week: null },
    });
    if (!res.ok) throw new Error(`no plan: ${res.reason} — ${res.log.join(" | ")}`);
    expect(legumeMeals(res.output).length).toBeGreaterThan(2);
  }, 180_000);
});

describe("kitchen equipment on the recipes (agents/bug_fix_and_improvements.md, stage B)", () => {
  const EQUIPMENT = ["stovetop", "oven", "airfryer", "microwave", "blender"];
  type Alt = { id: string; equipment: string[]; steps?: Record<string, string> };
  const all = data.recipes as ((typeof data.recipes)[number] & { equipment?: string[]; alternatives?: Alt[]; steps: string[] })[];
  const byId = new Map(all.map((r) => [r.id, r]));

  it("every recipe says what it needs, with known equipment; alternatives replace real steps", () => {
    for (const r of all) {
      expect(Array.isArray(r.equipment), r.id).toBe(true);
      for (const e of r.equipment!) expect(EQUIPMENT, r.id).toContain(e);
      for (const a of r.alternatives ?? []) {
        for (const e of a.equipment) expect(EQUIPMENT, `${r.id} / ${a.id}`).toContain(e);
        for (const n of Object.keys(a.steps ?? {}))
          expect(Number(n) >= 1 && Number(n) <= r.steps.length, `${r.id} / ${a.id} step ${n}`).toBe(true);
      }
    }
  });

  it("spot checks: salads need nothing, oven dishes say oven, air fryer variants swap the oven out", () => {
    expect(byId.get("shopska_salata")?.equipment).toEqual([]);
    expect(byId.get("musaka")?.equipment).toEqual(["stovetop", "oven"]);
    expect(byId.get("domashen_humus_hlyab_zelenchutsi")?.equipment).toEqual(["blender"]);
    const af = byId.get("kebapcheta_furna_pecheni_chushki")?.alternatives?.find((a) => a.id === "airfryer");
    expect(af?.equipment).toEqual(["airfryer"]);
    expect(af?.steps?.["3"]).toMatch(/200 °C/);
    // Big trays with liquid do not fit an air fryer.
    expect(byId.get("musaka")?.alternatives).toBeUndefined();
  });

  it("with only a stovetop and an air fryer, and no legumes or pasta, there are still enough recipes for every meal", () => {
    const kit = ["stovetop", "airfryer"];
    const fits = (r: (typeof all)[number]) =>
      [r.equipment!, ...(r.alternatives ?? []).map((a) => a.equipment)].some((o) => o.every((e) => kit.includes(e))) &&
      !r.exclusion_tags?.some((t) => t === "legumes" || t === "pasta");
    const usable = all.filter(fits);
    const count = (types: string[]) => usable.filter((r) => r.meal_types.some((m) => types.includes(m))).length;
    expect(count(["breakfast"])).toBeGreaterThanOrEqual(20);
    expect(count(["lunch"])).toBeGreaterThanOrEqual(50);
    expect(count(["dinner"])).toBeGreaterThanOrEqual(50);
    expect(count(["snack", "dessert"])).toBeGreaterThanOrEqual(15);
  });
});

describe("«С какво готвиш?» in the planner (agents/bug_fix_and_improvements.md, stage C)", () => {
  type Alt = { id: string; equipment: string[] };
  const byId = new Map(
    (data.recipes as ((typeof data.recipes)[number] & { equipment?: string[]; alternatives?: Alt[] })[]).map((r) => [r.id, r]),
  );

  it("stovetop + air fryer, no legumes or pasta: every meal can be cooked with them, oven dishes come as air fryer", async () => {
    const kit = ["stovetop", "airfryer"];
    const res = await generatePlan({
      ...data,
      profile: { ...testProfile, equipment: kit, exclude_tags: ["legumes", "pasta"], breakfast_style: "mixed", variety_seed: 2 },
    });
    if (!res.ok) throw new Error(`no plan: ${res.reason} — ${res.log.join(" | ")}`);
    const meals = res.output.plan.flatMap((d) => d.meals);
    for (const m of meals) {
      const r = byId.get(m.recipe_id)!;
      const used = m.way ? r.alternatives!.find((a) => a.id === m.way)!.equipment : (r.equipment ?? []);
      for (const e of used) expect(kit, `${m.recipe_id} (${m.way ?? "as written"})`).toContain(e);
    }
    // Recipes written for the oven are there only by their air fryer way.
    for (const m of meals.filter((x) => byId.get(x.recipe_id)!.equipment?.includes("oven"))) expect(m.way, m.recipe_id).toBe("airfryer");
  }, 180_000);

  it("with an air fryer, the bonus makes it used in a good part of the week (without it: 3–6 of 28 meals)", async () => {
    const usesAirfryer = (m: { recipe_id: string; way?: string }) =>
      m.way === "airfryer" || !!byId.get(m.recipe_id)!.equipment?.includes("airfryer");
    const run = async (eur?: number) => {
      const res = await generatePlan({
        ...data,
        profile: {
          ...testProfile,
          equipment: ["stovetop", "airfryer"],
          exclude_tags: ["legumes", "pasta"],
          breakfast_style: "mixed",
          variety_seed: 1,
          ...(eur != null ? { airfryer_prefer_eur: eur } : {}),
        },
      });
      if (!res.ok) throw new Error(`no plan: ${res.reason}`);
      return res.output.plan.flatMap((d) => d.meals).filter(usesAirfryer).length;
    };
    const [without, withBonus] = [await run(0), await run()];
    expect(withBonus).toBeGreaterThan(without);
    expect(withBonus).toBeGreaterThanOrEqual(10);
  }, 360_000);

  it("a kitchen that can cook almost nothing gets no plan instead of an impossible one", async () => {
    const res = await generatePlan({ ...data, profile: { ...testProfile, equipment: ["microwave"], diagnose: false } });
    expect(res.ok).toBe(false);
  }, 180_000);
});
