// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computeTargets } from "@/lib/planner/targets";
import { apiError, json, renderWithIntl } from "@/test/render";
import { router } from "@/test/setup";
import { PlanSettingsForm, type SettingsValues } from "./PlanSettingsForm";

const savePlanSettings = vi.fn<(input: unknown) => Promise<{ error?: string }>>(async () => ({}));
vi.mock("./actions", () => ({ savePlanSettings: (i: unknown) => savePlanSettings(i) }));

// The tester profile from the first round of feedback: woman, 39, 161 cm, 52 kg, light activity, losing weight.
const initial: SettingsValues = {
  sex: "female",
  age: "39",
  height_cm: "161",
  weight_kg: "52",
  activity: "light",
  goal: "lose",
  budget_eur: "80",
  nutrition_mode: "balanced",
  exclude_tags: ["pork"],
  allergens: [],
  pantry: ["salt"],
  breakfast_style: "mixed",
  shopping_style: "balanced",
  equipment: ["stovetop", "oven", "airfryer", "microwave", "blender"],
  manual: false,
  kcal_min: "",
  kcal_max: "",
  protein_min: "",
  kcal_tolerance: 100,
};
const body = { sex: "female", age: 39, height_cm: 161, activity: "light", kcal_tolerance: 100 } as const;

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async () => json({ id: "new-plan", seconds: 5, varied: null }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const targetsText = () => screen.getByRole("region", { name: "Калории и протеин на ден" }).textContent ?? "";
const submit = () => screen.getByRole("button", { name: "Създай плана" });

describe("PlanSettingsForm («Нов план»)", () => {
  it("shows the current settings and the daily targets computed from them", () => {
    renderWithIntl(<PlanSettingsForm initial={initial} />);
    const t = computeTargets({ ...body, weight_kg: 52, goal: "lose" });
    expect(screen.getByLabelText("Тегло")).toHaveValue("52");
    expect(screen.getByLabelText("Друга сума")).toHaveValue("80");
    expect(targetsText()).toContain(`${t.kcal_min}–${t.kcal_max}`);
    expect(targetsText()).toContain(`≥ ${t.protein_min}`);
  });

  it("recalculates the targets live while the weight or goal changes", async () => {
    const { user } = renderWithIntl(<PlanSettingsForm initial={initial} />);
    const weight = screen.getByLabelText("Тегло");
    await user.clear(weight);
    await user.type(weight, "70");
    const t70 = computeTargets({ ...body, weight_kg: 70, goal: "lose" });
    expect(targetsText()).toContain(`${t70.kcal_min}–${t70.kcal_max}`);
    await user.click(screen.getByRole("radio", { name: /Поддържане/ }));
    const maintain = computeTargets({ ...body, weight_kg: 70, goal: "maintain" });
    expect(targetsText()).toContain(`${maintain.kcal_min}–${maintain.kcal_max}`);
  });

  it("saves the settings, then creates the plan and opens it", async () => {
    const { user } = renderWithIntl(<PlanSettingsForm initial={initial} />);
    await user.click(screen.getByRole("radio", { name: "100 €" }));
    await user.click(screen.getByRole("radio", { name: /Предимно яйца/ }));
    await user.click(screen.getByRole("radio", { name: /Икономично/ }));
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/plan"));
    expect(savePlanSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        budget_eur: "100",
        weight_kg: "52",
        exclude_tags: ["pork"],
        breakfast_style: "eggs",
        shopping_style: "economical",
        targets: { mode: "auto" },
      }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1); // making a plan is never retried automatically
    expect(fetchMock).toHaveBeenCalledWith("/api/plan", expect.objectContaining({ method: "POST" }));
  });

  it("the nutrition mode changes the protein target live and is saved", async () => {
    const { user } = renderWithIntl(<PlanSettingsForm initial={initial} />);
    await user.click(screen.getByRole("radio", { name: /Високо протеиново/ }));
    const hp = computeTargets({ ...body, weight_kg: 52, goal: "lose", nutrition_mode: "high_protein" });
    expect(hp.protein_min).toBeGreaterThan(computeTargets({ ...body, weight_kg: 52, goal: "lose" }).protein_min);
    expect(targetsText()).toContain(`≥ ${hp.protein_min}`);
    await user.click(screen.getByRole("radio", { name: /Средиземноморско/ }));
    await user.click(submit());
    await waitFor(() => expect(savePlanSettings).toHaveBeenCalledWith(expect.objectContaining({ nutrition_mode: "mediterranean" })));
  });

  it("the third shopping style, Quality / Organic, can be chosen and is saved", async () => {
    const { user } = renderWithIntl(<PlanSettingsForm initial={initial} />);
    await user.click(screen.getByRole("radio", { name: /Качество \/ Био/ }));
    await user.click(submit());
    await waitFor(() => expect(savePlanSettings).toHaveBeenCalledWith(expect.objectContaining({ shopping_style: "quality" })));
  });

  it("manual targets start from the computed values and are sent as manual", async () => {
    const { user } = renderWithIntl(<PlanSettingsForm initial={initial} />);
    const t = computeTargets({ ...body, weight_kg: 52, goal: "lose" });
    await user.click(screen.getByRole("button", { name: "Задай ги ръчно" }));
    expect(screen.getByLabelText("kcal от")).toHaveValue(String(t.kcal_min));
    const protein = screen.getByLabelText("Протеин поне");
    await user.clear(protein);
    await user.type(protein, "90");
    await user.click(submit());
    await waitFor(() =>
      expect(savePlanSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          targets: { mode: "manual", kcal_min: String(t.kcal_min), kcal_max: String(t.kcal_max), protein_min: "90" },
        }),
      ),
    );
  });

  it("«Потвърди» checks the manual targets and shows them as a readable summary", async () => {
    const { user } = renderWithIntl(<PlanSettingsForm initial={initial} />);
    await user.click(screen.getByRole("button", { name: "Задай ги ръчно" }));
    for (const [label, value] of [
      ["kcal от", "1974"],
      ["kcal до", "2174"],
      ["Протеин поне", "170"],
    ] as const) {
      await user.clear(screen.getByLabelText(label));
      await user.type(screen.getByLabelText(label), value);
    }
    await user.click(screen.getByRole("button", { name: "Потвърди" }));
    expect(screen.queryByLabelText("kcal от")).not.toBeInTheDocument();
    expect(targetsText()).toContain("1974–2174");
    expect(targetsText()).toContain("≥ 170");
    await user.click(screen.getByRole("button", { name: "Промени" }));
    expect(screen.getByLabelText("kcal от")).toHaveValue("1974");
  });

  it("«Потвърди» keeps the fields open and explains when the targets are not valid", async () => {
    const { user } = renderWithIntl(<PlanSettingsForm initial={initial} />);
    await user.click(screen.getByRole("button", { name: "Задай ги ръчно" }));
    await user.clear(screen.getByLabelText("kcal до"));
    await user.type(screen.getByLabelText("kcal до"), "1050");
    await user.clear(screen.getByLabelText("kcal от"));
    await user.type(screen.getByLabelText("kcal от"), "1000");
    await user.click(screen.getByRole("button", { name: "Потвърди" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Диапазонът трябва да е поне 100 kcal");
    expect(screen.getByLabelText("kcal от")).toBeInTheDocument();
  });

  it("targets already set by hand open as a summary, not as fields", () => {
    renderWithIntl(<PlanSettingsForm initial={{ ...initial, manual: true, kcal_min: "1800", kcal_max: "2000", protein_min: "120" }} />);
    expect(targetsText()).toContain("1800–2000");
    expect(screen.queryByLabelText("kcal от")).not.toBeInTheDocument();
  });

  it("the kcal fields get the full column width (no empty unit column squeezing them)", async () => {
    const { user } = renderWithIntl(<PlanSettingsForm initial={initial} />);
    await user.click(screen.getByRole("button", { name: "Задай ги ръчно" }));
    expect(screen.getByLabelText("kcal от").nextElementSibling).toBeNull();
    expect(screen.getByLabelText("Протеин поне").nextElementSibling).toHaveTextContent("г на ден");
  });

  it("«С какво готвиш?»: everything is ticked for older profiles; unticking the oven saves the rest", async () => {
    const { user } = renderWithIntl(<PlanSettingsForm initial={initial} />);
    const oven = screen.getByRole("button", { name: "Фурна" });
    expect(oven).toHaveAttribute("aria-pressed", "true");
    await user.click(oven);
    expect(oven).toHaveAttribute("aria-pressed", "false");
    await user.click(submit());
    await waitFor(() =>
      expect(savePlanSettings).toHaveBeenCalledWith(
        expect.objectContaining({ equipment: ["stovetop", "airfryer", "microwave", "blender"] }),
      ),
    );
  });

  it("a rejected setting is shown and no plan is made", async () => {
    savePlanSettings.mockResolvedValueOnce({ error: "Бюджет поне 20 €" });
    const { user } = renderWithIntl(<PlanSettingsForm initial={{ ...initial, budget_eur: "5" }} />);
    await user.click(submit());
    expect(await screen.findByRole("alert")).toHaveTextContent("Бюджет поне 20 €");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("the planner's own message is shown when no plan fits (e.g. budget too low)", async () => {
    fetchMock.mockResolvedValueOnce(apiError(422, "budget_too_low", "С бюджет 20 € не успяхме…", { min_budget_eur: 51 }));
    const { user } = renderWithIntl(<PlanSettingsForm initial={initial} />);
    await user.click(submit());
    expect(await screen.findByRole("alert")).toHaveTextContent("С бюджет 20 € не успяхме…");
    expect(router.push).not.toHaveBeenCalled();
  });

  it("no connection while making the plan: says so, and does not retry by itself", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { user } = renderWithIntl(<PlanSettingsForm initial={initial} />);
    await user.click(submit());
    expect(await screen.findByRole("alert")).toHaveTextContent("Няма връзка. Провери интернета и опитай отново.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
