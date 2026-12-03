// Variety report for the planner (agents/plan_update.md): runs fixed reference profiles against the local data
// files and prints a markdown table, so plans before and after a planner change can be compared.
//   node scripts/plan_variety_report.mjs            (npm run plan:variety)
//   node scripts/plan_variety_report.mjs --old      the same profiles with the pre-Phase-1 settings
//   node scripts/plan_variety_report.mjs --modes    both profiles in the four nutrition modes (Phase 2)
// Uses data/ebag_products.json: refresh it first for current prices
//   (npm run ebag:sync -- --dry-run --no-details --export: crawls eBag, writes nothing to the database).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generatePlan } from "../lib/planner/plan.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (p) => JSON.parse(fs.readFileSync(path.resolve(ROOT, p), "utf8"));
const base = readJson("data/profiles/test.json");
const ingredients = readJson("data/ingredients.json").ingredients;
const recipes = readJson("data/recipes.json").recipes;
const products = readJson("data/ebag_products.json").products;
const byId = new Map(recipes.map((r) => [r.id, r]));

// Reference profiles: only sex/age/height/weight differ from data/profiles/test.json (100 EUR, light activity, lose).
const MALE = { ...base, name: "male_94", sex: "male", age: 34, height_cm: 180, weight_kg: 94 };
const FEMALE = { ...base, name: "female_50", sex: "female", age: 30, height_cm: 165, weight_kg: 50 };

async function run(label, profile) {
  const res = await generatePlan({ profile, ingredients, recipes, products });
  if (!res.ok) return { label, ok: false, reason: res.reason };
  const out = res.output;
  const meals = out.plan.flatMap((d) => d.meals);
  const breakfasts = meals.filter((m) => m.slot === "breakfast");
  const mains = meals.filter((m) => m.slot === "lunch" || m.slot === "dinner");
  const protein = (m) => byId.get(m.recipe_id)?.protein ?? "";
  const tagged = (list, tag) => list.filter((m) => byId.get(m.recipe_id)?.tags?.includes(tag)).length;
  return {
    label,
    ok: true,
    targets: `${out.targets?.kcal ?? "?"} kcal, ${out.targets?.protein_min ?? "?"} g P`,
    ids: new Set(meals.map((m) => m.recipe_id)),
    distinct: new Set(meals.map((m) => m.recipe_id)).size,
    meals: meals.length,
    breakfasts: new Set(breakfasts.map((m) => m.recipe_id)).size,
    eggs: breakfasts.filter((m) => byId.get(m.recipe_id)?.protein === "eggs").length,
    fish: mains.filter((m) => ["fish", "seafood"].includes(protein(m))).length,
    redMeat: mains.filter((m) => ["pork", "beef", "mixed_meat"].includes(protein(m))).length,
    meatFree: mains.filter((m) => !["chicken", "turkey", "pork", "beef", "mixed_meat", "fish", "seafood"].includes(protein(m))).length,
    highProtein: tagged(
      meals.filter((m) => m.slot !== "snack"),
      "high_protein",
    ),
    mediterranean: tagged(mains, "mediterranean"),
    checkout: out.checkout_eur,
    relaxed: !!out.solver.variety_relaxed,
    fallback: !!out.solver.budget_fallback,
    seconds: out.solver.total_seconds,
    week: out.plan.map((d) => d.meals.map((m) => `${m.slot[0].toUpperCase()}: ${m.recipe_id}`).join(", ")),
  };
}

const overlap = (a, b) => (a.ok && b.ok ? `${[...a.ids].filter((x) => b.ids.has(x)).length}/${a.distinct}` : "–");

// --old: the planner as it was before Phase 1 (cheapest plan, no breakfast rules, no randomness), for comparison.
const OLD = process.argv.includes("--old")
  ? {
      shopping_style: "economical",
      breakfast_style: null,
      max_repeats_per_slot: {},
      variety_seed: null,
      candidates_by_slot: { breakfast: 6 },
      avoid_penalty_eur: 0.4,
    }
  : null;
const P = (profile, extra = {}) => ({ ...profile, breakfast_style: "mixed", ...extra, ...(OLD ?? {}) });

if (process.argv.includes("--modes")) {
  const modes = ["balanced", "high_protein", "mediterranean", "vegetarian"];
  const rows = [];
  for (const [name, profile, seed] of [
    ["Male 94 kg", MALE, 1],
    ["Female 50 kg", FEMALE, 2],
  ])
    for (const mode of modes) rows.push(await run(`${name}, ${mode}`, P(profile, { variety_seed: seed, nutrition_mode: mode })));
  console.log(`Data: ${recipes.length} recipes, ${products.length} products — nutrition modes, same seed per person
`);
  console.log(
    "| Scenario | Targets | Fish / red meat / meat-free mains (of 14) | Mediterranean mains | High-protein meals (of 21) | Distinct recipes | Checkout EUR | Time s |",
  );
  console.log("|---|---|---|---|---|---|---|---|");
  for (const r of rows)
    console.log(
      r.ok
        ? `| ${r.label}${r.relaxed ? " (variety rules relaxed)" : ""}${r.fallback ? " (cheapest plan: budget)" : ""} | ${r.targets} | ${r.fish} / ${r.redMeat} / ${r.meatFree} | ${r.mediterranean} | ${r.highProtein} | ${r.distinct} | ${r.checkout.toFixed(2)} | ${r.seconds.toFixed(1)} |`
        : `| ${r.label} | no plan: ${r.reason} | | | | | | |`,
    );
  process.exit(0);
}

const male = await run("Male 94 kg, lose", P(MALE, { variety_seed: 1 }));
const female = await run("Female 50 kg, lose", P(FEMALE, { variety_seed: 2 }));
const maleNew = await run("Male 94 kg, new plan", P(MALE, { variety_seed: 3, avoid_recipes: male.ok ? [...male.ids] : [] }));
const rows = [male, female, maleNew];
rows.push(await run("Male 94 kg, vegetarian", P(MALE, { variety_seed: 4, nutrition_mode: "vegetarian" })));
rows.push(await run("Female 50 kg, vegetarian", P(FEMALE, { variety_seed: 5, nutrition_mode: "vegetarian" })));
if (!OLD) {
  rows.push(await run("Male 94 kg, economical", P(MALE, { variety_seed: 1, shopping_style: "economical" })));
  rows.push(await run("Male 94 kg, breakfast eggs", P(MALE, { variety_seed: 1, breakfast_style: "eggs" })));
  rows.push(await run("Male 94 kg, breakfast sweet", P(MALE, { variety_seed: 1, breakfast_style: "sweet" })));
}

console.log(
  `Data: ${recipes.length} recipes, ${products.length} products (${readJson("data/ebag_products.json")._about?.fetched ?? "?"})${OLD ? " — OLD planner settings" : ""}
`,
);
console.log("| Scenario | Targets | Distinct recipes / meals | Distinct breakfasts | Egg breakfasts | Checkout EUR | Time s |");
console.log("|---|---|---|---|---|---|---|");
for (const r of rows)
  console.log(
    r.ok
      ? `| ${r.label}${r.relaxed ? " (variety rules relaxed)" : ""}${r.fallback ? " (cheapest plan: budget)" : ""} | ${r.targets} | ${r.distinct}/${r.meals} | ${r.breakfasts}/7 | ${r.eggs}/7 | ${r.checkout.toFixed(2)} | ${r.seconds.toFixed(1)} |`
      : `| ${r.label} | no plan: ${r.reason} | | | | | |`,
  );
console.log(`
Shared recipes male vs female: ${overlap(male, female)}; male first plan vs "new plan": ${overlap(male, maleNew)}`);
for (const r of rows.filter((r) => r.ok)) {
  console.log(`
${r.label}:`);
  r.week.forEach((d, i) => console.log(`  Day ${i + 1}: ${d}`));
}
