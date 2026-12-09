// Kitchen equipment (agents/bug_fix_and_improvements.md, stages B and C). Every recipe lists what it needs as written
// (`equipment`, [] = no cooking) and may have other ways to cook it (`alternatives`, e.g. an air fryer instead of the
// oven) with replacement texts for some steps. The user says what they have; a recipe fits when one of its ways does.

export const EQUIPMENT = ["stovetop", "oven", "airfryer", "microwave", "blender"] as const;
export type Equipment = (typeof EQUIPMENT)[number];

/** The id of the way a recipe is written. */
export const BASE_WAY = "base";

export interface RecipeAlternative {
  id: string;
  equipment: string[];
  /** Step number (from 1) → replacement text. */
  steps?: Record<string, string>;
}
export interface RecipeWays {
  equipment?: string[];
  alternatives?: RecipeAlternative[];
}
export interface Way {
  id: string;
  equipment: string[];
  steps?: Record<string, string>;
}

/** The ways to cook a recipe: as written first, then its alternatives. A recipe without `equipment` (data from before
 *  stage B) counts as needing nothing, so it is never filtered out. */
export function recipeWays(r: RecipeWays): Way[] {
  return [{ id: BASE_WAY, equipment: r.equipment ?? [] }, ...(r.alternatives ?? [])];
}

const fits = (w: Way, kit: readonly string[]) => w.equipment.every((e) => kit.includes(e));

/**
 * The way to cook a recipe with the user's equipment, or null when none fits. `kit` null/undefined = everything
 * (profiles from before the question): the recipe as written. With an air fryer, a way that uses it comes first (it
 * is quicker than the oven and the reason people tick it); otherwise the recipe as written, then the alternatives.
 */
export function pickWay(r: RecipeWays, kit: readonly string[] | null | undefined): Way | null {
  const ways = recipeWays(r);
  if (!kit) return ways[0]!;
  const ok = ways.filter((w) => fits(w, kit));
  if (!ok.length) return null;
  if (kit.includes("airfryer")) {
    const af = ok.find((w) => w.equipment.includes("airfryer"));
    if (af) return af;
  }
  return ok[0]!;
}

/** The recipe's steps for a way: the replaced ones swapped in. `replaced` are the way's texts (in the user's language). */
export function stepsForWay(steps: string[], replaced: Record<string, string> | undefined): string[] {
  if (!replaced) return steps;
  return steps.map((s, i) => replaced[String(i + 1)] ?? s);
}
