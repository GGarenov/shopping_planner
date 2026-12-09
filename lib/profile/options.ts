// Choices shown during onboarding. Keys match data/ingredients.json (tags, allergens, ingredient ids)
// and the planner (scripts/plan.mjs). `label` is only the Bulgarian fallback: render labels via next-intl namespace
// "options" — options.sex.<v>, options.activity.<v>.label/.example, options.goal.<v>.label/.hint,
// options.mode.<v>.label/.hint, options.exclude.<v>, options.allergen.<v>, options.pantry.<v>.
import type { BreakfastStyle, ShoppingStyle } from "@/lib/planner/plan";
import type { Activity, Goal, NutritionMode, Sex } from "@/lib/planner/targets";
import { EQUIPMENT, type Equipment } from "@/lib/recipes/equipment";

export type { BreakfastStyle, NutritionMode, ShoppingStyle };

/** profiles.diet: the ingredient filter. Not chosen in the UI any more: it follows the nutrition mode (dietForMode).
 *  "pescatarian" was removed (migration 20261203000000_nutrition_mode.sql); "low_carb" is an old unused value. */
export type Diet = "vegetarian" | "vegan" | "low_carb";

export const SEX_OPTIONS: { value: Sex; label: string }[] = [
  { value: "male", label: "Мъж" },
  { value: "female", label: "Жена" },
];

export const ACTIVITY_OPTIONS: { value: Activity; label: string; example: string }[] = [
  { value: "sedentary", label: "Заседнал", example: "Офис работа, почти без движение и спорт" },
  { value: "light", label: "Лека активност", example: "1–3 тренировки седмично или много ходене" },
  { value: "moderate", label: "Умерена активност", example: "3–5 тренировки седмично" },
  { value: "high", label: "Висока активност", example: "6–7 тренировки седмично или физически труд" },
];

export const GOAL_OPTIONS: { value: Goal; label: string; hint: string }[] = [
  { value: "lose", label: "Отслабване", hint: "Дефицит до 20 %, повече протеин" },
  { value: "maintain", label: "Поддържане", hint: "Колкото изразходваш" },
  { value: "gain", label: "Качване на мускулна маса", hint: "+300 kcal на ден" },
];

/** Nutrition mode (labels: options.mode.<v>.label/.hint). Column profiles.nutrition_mode. Vegetarian replaces the old
 *  Diet field; vegan is not offered (too few vegan recipes for a week). */
export const MODE_OPTIONS: { value: NutritionMode; label: string; hint: string }[] = [
  { value: "balanced", label: "Балансирано", hint: "От всичко по малко" },
  { value: "high_protein", label: "Високо протеиново", hint: "Повече протеин, за тренировки" },
  { value: "mediterranean", label: "Средиземноморско", hint: "Риба 3 пъти седмично, червено месо най-много веднъж" },
  { value: "vegetarian", label: "Вегетарианско", hint: "Без месо и риба" },
];

export const DEFAULT_MODE: NutritionMode = "balanced";

/** The profile's mode; profiles made before the column existed: vegetarian when the diet was vegetarian or vegan. */
export function nutritionMode(p: { nutrition_mode?: string | null; diet?: string | null } | null | undefined): NutritionMode {
  const m = p?.nutrition_mode;
  if (MODE_OPTIONS.some((o) => o.value === m)) return m as NutritionMode;
  return p?.diet === "vegetarian" || p?.diet === "vegan" ? "vegetarian" : DEFAULT_MODE;
}

/** profiles.diet for a mode: the Vegetarian mode filters vegetarian (a vegan profile stays vegan), the others nothing. */
export const dietForMode = (mode: NutritionMode, current?: string | null): Diet | null =>
  mode === "vegetarian" ? (current === "vegan" ? "vegan" : "vegetarian") : null;

/** Breakfasts in the plan (labels: options.breakfast.<v>.label/.hint). Stored in profiles.options. */
export const BREAKFAST_OPTIONS: { value: BreakfastStyle; label: string; hint: string }[] = [
  { value: "eggs", label: "Предимно яйца", hint: "Поне 4 закуски с яйца седмично" },
  { value: "mixed", label: "Смесено", hint: "Яйца и нещо сладко или млечно" },
  { value: "sweet", label: "Сладко и млечно", hint: "Овесени ядки, йогурт, извара" },
];

/** How to spend the budget (labels: options.shopping.<v>.label/.hint). Stored in profiles.options. */
export const SHOPPING_OPTIONS: { value: ShoppingStyle; label: string; hint: string }[] = [
  { value: "economical", label: "Икономично", hint: "Най-евтиният план, по-често едни и същи ястия" },
  { value: "balanced", label: "Баланс", hint: "Повече разнообразие за малко повече пари" },
  { value: "quality", label: "Качество / Био", hint: "Био продукти, когато eBag ги има, в рамките на бюджета" },
];

export const DEFAULT_BREAKFAST: BreakfastStyle = "mixed";
export const DEFAULT_SHOPPING: ShoppingStyle = "balanced";

/** The two plan styles from profiles.options, with the defaults for profiles made before they existed. */
export function planStyles(options: Record<string, unknown> | null | undefined): {
  breakfast_style: BreakfastStyle;
  shopping_style: ShoppingStyle;
} {
  const b = options?.breakfast_style;
  const s = options?.shopping_style;
  return {
    breakfast_style: BREAKFAST_OPTIONS.some((o) => o.value === b) ? (b as BreakfastStyle) : DEFAULT_BREAKFAST,
    shopping_style: SHOPPING_OPTIONS.some((o) => o.value === s) ? (s as ShoppingStyle) : DEFAULT_SHOPPING,
  };
}

/** Kitchen equipment (labels: options.equipment.<v>). Stored in profiles.options.equipment; at least one. */
export const EQUIPMENT_OPTIONS: { value: Equipment; label: string }[] = [
  { value: "stovetop", label: "Котлон / тиган" },
  { value: "oven", label: "Фурна" },
  { value: "airfryer", label: "Air fryer" },
  { value: "microwave", label: "Микровълнова" },
  { value: "blender", label: "Блендер / пасатор" },
];

/** The user's equipment from profiles.options; everything for profiles made before the question existed. */
export function equipmentOf(options: Record<string, unknown> | null | undefined): Equipment[] {
  const e = options?.equipment;
  const list = Array.isArray(e) ? EQUIPMENT.filter((x) => e.includes(x)) : [];
  return list.length ? list : [...EQUIPMENT];
}

/** Ingredient `tags` the user can exclude ("I don't eat …"). */
export const EXCLUDE_OPTIONS: { value: string; label: string }[] = [
  { value: "pork", label: "Свинско" },
  { value: "red_meat", label: "Червено месо" },
  { value: "poultry", label: "Птиче месо" },
  { value: "fish", label: "Риба" },
  { value: "seafood", label: "Морски дарове" },
  { value: "eggs", label: "Яйца" },
  { value: "dairy", label: "Млечни продукти" },
  { value: "gluten", label: "Глутен" },
  { value: "nuts", label: "Ядки" },
  { value: "legumes", label: "Бобови (боб, леща, нахут)" },
  { value: "pasta", label: "Паста" },
];

/** Ingredient `allergens` (EU list subset present in the data). */
export const ALLERGEN_OPTIONS: { value: string; label: string }[] = [
  { value: "gluten", label: "Глутен" },
  { value: "milk", label: "Мляко" },
  { value: "eggs", label: "Яйца" },
  { value: "fish", label: "Риба" },
  { value: "crustaceans", label: "Ракообразни" },
  { value: "nuts", label: "Ядки" },
  { value: "peanuts", label: "Фъстъци" },
  { value: "soy", label: "Соя" },
  { value: "sesame", label: "Сусам" },
  { value: "mustard", label: "Горчица" },
  { value: "sulphites", label: "Сулфити" },
];

/** Ingredient ids that can be marked as "already at home" (not bought). */
export const PANTRY_OPTIONS: { value: string; label: string }[] = [
  { value: "salt", label: "Сол" },
  { value: "black_pepper", label: "Черен пипер" },
  { value: "paprika", label: "Червен пипер" },
  { value: "sunflower_oil", label: "Слънчогледово олио" },
  { value: "olive_oil", label: "Зехтин" },
  { value: "vinegar", label: "Оцет" },
  { value: "sugar", label: "Захар" },
  { value: "flour_wheat", label: "Брашно" },
  { value: "honey", label: "Мед" },
  { value: "baking_powder", label: "Бакпулвер" },
  { value: "cinnamon", label: "Канела" },
  { value: "cumin", label: "Кимион" },
  { value: "oregano", label: "Риган" },
  { value: "soy_sauce", label: "Соев сос" },
  { value: "mustard", label: "Горчица" },
  { value: "garlic", label: "Чесън" },
  { value: "lemon", label: "Лимон" },
];

/** Same defaults as data/profiles/test.json. */
export const DEFAULT_PANTRY = ["salt", "black_pepper", "paprika", "sunflower_oil", "vinegar", "sugar"];
