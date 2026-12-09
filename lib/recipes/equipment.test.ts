// Kitchen equipment: which way to cook a recipe with what the user has (agents/bug_fix_and_improvements.md, stage C).
import { describe, expect, it } from "vitest";
import { equipmentOf } from "@/lib/profile/options";
import { BASE_WAY, EQUIPMENT, pickWay, recipeWays, stepsForWay } from "./equipment";

const ovenDish = {
  equipment: ["stovetop", "oven"],
  alternatives: [{ id: "airfryer", equipment: ["stovetop", "airfryer"], steps: { "2": "В air fryer на 190 °C 15 минути." } }],
};
const salad = { equipment: [] };
const humus = { equipment: ["blender"] };

describe("pickWay", () => {
  it("no equipment set (older profiles): the recipe as written", () => {
    expect(pickWay(ovenDish, undefined)?.id).toBe(BASE_WAY);
    expect(pickWay(ovenDish, null)?.id).toBe(BASE_WAY);
  });

  it("with an air fryer, its way comes first, even when the oven is there too", () => {
    expect(pickWay(ovenDish, ["stovetop", "oven", "airfryer"])?.id).toBe("airfryer");
    expect(pickWay(ovenDish, ["stovetop", "airfryer"])?.id).toBe("airfryer");
  });

  it("without an air fryer: the recipe as written, if it fits", () => {
    expect(pickWay(ovenDish, ["stovetop", "oven"])?.id).toBe(BASE_WAY);
  });

  it("no way fits: null (the recipe is left out)", () => {
    expect(pickWay(ovenDish, ["stovetop"])).toBeNull();
    expect(pickWay(ovenDish, ["oven", "airfryer"])).toBeNull(); // still needs the stovetop
    expect(pickWay(humus, ["stovetop", "oven"])).toBeNull();
  });

  it("a recipe without cooking fits any kitchen; one without the field (old data) too", () => {
    expect(pickWay(salad, ["microwave"])?.id).toBe(BASE_WAY);
    expect(pickWay({}, ["microwave"])?.id).toBe(BASE_WAY);
    expect(recipeWays({})).toEqual([{ id: BASE_WAY, equipment: [] }]);
  });
});

describe("stepsForWay", () => {
  it("swaps in the replaced steps by number (from 1), keeps the rest", () => {
    expect(stepsForWay(["a", "b", "c"], { "2": "B" })).toEqual(["a", "B", "c"]);
    expect(stepsForWay(["a", "b"], undefined)).toEqual(["a", "b"]);
  });
});

describe("equipmentOf (profiles.options.equipment)", () => {
  it("profiles from before the question have everything", () => {
    expect(equipmentOf({})).toEqual([...EQUIPMENT]);
    expect(equipmentOf(null)).toEqual([...EQUIPMENT]);
    expect(equipmentOf({ equipment: [] })).toEqual([...EQUIPMENT]);
  });

  it("keeps the known ones in a fixed order, drops unknown values", () => {
    expect(equipmentOf({ equipment: ["airfryer", "toaster", "stovetop"] })).toEqual(["stovetop", "airfryer"]);
  });
});
