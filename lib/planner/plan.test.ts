// End-to-end planner test on the repo's data files (SPEC §9: "one end-to-end test that generates a plan from fixture data").
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  breakfastRule,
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
