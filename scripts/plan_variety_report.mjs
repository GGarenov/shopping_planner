// Variety report for the planner (agents/plan_update.md): runs fixed reference profiles against the local data
// files and prints a markdown table, so plans before and after a planner change can be compared.
//   node scripts/plan_variety_report.mjs            (npm run plan:variety)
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
  return {
    label,
    ok: true,
    targets: `${out.targets?.kcal ?? "?"} kcal, ${out.targets?.protein_min ?? "?"} g P`,
    ids: new Set(meals.map((m) => m.recipe_id)),
    distinct: new Set(meals.map((m) => m.recipe_id)).size,
    meals: meals.length,
    breakfasts: new Set(breakfasts.map((m) => m.recipe_id)).size,
    eggs: breakfasts.filter((m) => byId.get(m.recipe_id)?.protein === "eggs").length,
    checkout: out.checkout_eur,
    seconds: out.solver.total_seconds,
    week: out.plan.map((d) => d.meals.map((m) => `${m.slot[0].toUpperCase()}: ${m.recipe_id}`).join(", ")),
  };
}

const overlap = (a, b) => (a.ok && b.ok ? `${[...a.ids].filter((x) => b.ids.has(x)).length}/${a.distinct}` : "–");

const male = await run("Male 94 kg, lose", MALE);
const female = await run("Female 50 kg, lose", FEMALE);
const maleNew = await run("Male 94 kg, new plan", { ...MALE, avoid_recipes: male.ok ? [...male.ids] : [] });
const veg = await run("Male 94 kg, vegetarian", { ...MALE, diet: "vegetarian" });
const rows = [male, female, maleNew, veg];

console.log(
  `Data: ${recipes.length} recipes, ${products.length} products (${readJson("data/ebag_products.json")._about?.fetched ?? "?"})\n`,
);
console.log("| Scenario | Targets | Distinct recipes / meals | Distinct breakfasts | Egg breakfasts | Checkout EUR | Time s |");
console.log("|---|---|---|---|---|---|---|");
for (const r of rows)
  console.log(
    r.ok
      ? `| ${r.label} | ${r.targets} | ${r.distinct}/${r.meals} | ${r.breakfasts}/7 | ${r.eggs}/7 | ${r.checkout.toFixed(2)} | ${r.seconds.toFixed(1)} |`
      : `| ${r.label} | no plan: ${r.reason} | | | | | |`,
  );
console.log(`\nShared recipes male vs female: ${overlap(male, female)}; male first plan vs "new plan": ${overlap(male, maleNew)}`);
for (const r of rows.filter((r) => r.ok)) {
  console.log(`\n${r.label}:`);
  r.week.forEach((d, i) => console.log(`  Day ${i + 1}: ${d}`));
}
