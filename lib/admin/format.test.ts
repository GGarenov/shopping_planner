import { describe, expect, it } from "vitest";
import { cohortCell, money, percent, weekLabel } from "./format";

describe("admin formatting", () => {
  it("weekLabel shows Monday to Sunday", () => {
    expect(weekLabel("2026-12-07")).toBe("07.12 – 13.12");
    expect(weekLabel("2026-12-28")).toBe("28.12 – 03.01");
  });

  it("percent rounds and has no value without a whole", () => {
    expect(percent(1, 3)).toBe("33%");
    expect(percent(0, 0)).toBe("—");
  });

  it("money drops zero cents", () => {
    expect(money(70)).toBe("70 €");
    expect(money(70.5)).toBe("70,50 €");
    expect(money(null)).toBe("—");
  });

  it("cohortCell leaves future weeks empty", () => {
    const today = new Date("2026-12-09T10:00:00Z");
    expect(cohortCell("2026-12-07", 0, 4, 4, today)).toBe("100%");
    expect(cohortCell("2026-12-07", 1, 0, 4, today)).toBe("");
    expect(cohortCell("2026-11-30", 1, 1, 4, today)).toBe("25%");
  });
});
