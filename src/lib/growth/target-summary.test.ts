import { describe, expect, it } from "vitest";
import { comparisonModels, formatRange, summarizeTarget } from "@/lib/growth/target-summary";
import type { GrowthComparisonAthlete, GrowthMeasurement } from "@/lib/types";

const measurement = (overrides: Partial<GrowthMeasurement> = {}): GrowthMeasurement => ({
  id: "m1",
  participant_id: "a1",
  measured_at: "2026-01-01",
  height_cm: 155,
  weight_kg: 43,
  sitting_height_cm: null,
  arm_span_cm: null,
  notes: null,
  created_at: "2026-01-01",
  ...overrides,
});

const athlete = (overrides: Partial<GrowthComparisonAthlete> = {}): GrowthComparisonAthlete => ({
  id: "a1",
  participant_id: "a1",
  name: "A",
  birth_year: 2012,
  participant_type: "athlete",
  sex: "male",
  birth_date: "2012-01-01",
  mother_height_cm: 170,
  father_height_cm: 184,
  maturity_override: null,
  maturity_delay_years: null,
  created_at: "2026-01-01",
  updated_at: "2026-01-01",
  measurements: [measurement()],
  reachTests: [],
  ...overrides,
});

describe("summarizeTarget", () => {
  it("nennt ohne Verzögerung einen einzelnen Wert", () => {
    const summary = summarizeTarget(athlete());

    expect(summary.isLate).toBe(false);
    expect(summary.primary).toBe("khamis-roche");
    expect(formatRange(summary.targets["khamis-roche"])).toBe("177");
    expect(formatRange(summary.reachedPercent, " %")).toBe("88 %");
  });

  it("zeigt mit Verzögerung die Spanne bis zum Entwicklungsalter", () => {
    const summary = summarizeTarget(athlete({ maturity_delay_years: 1 }));

    expect(summary.isLate).toBe(true);
    expect(formatRange(summary.targets["khamis-roche"])).toBe("177–181");
    expect(formatRange(summary.reachedPercent, " %")).toBe("85–88 %");
  });

  it("erkennt festgelegte Spätentwickler auch ohne Verzögerung", () => {
    const summary = summarizeTarget(athlete({ maturity_override: "late" }));

    expect(summary.isLate).toBe(true);
    expect(formatRange(summary.targets["khamis-roche"])).toBe("177");
  });

  it("nimmt ohne Gewicht die Elterngröße", () => {
    const summary = summarizeTarget(athlete({ measurements: [measurement({ weight_kg: null })] }));

    expect(summary.primary).toBe("mid-parent");
    expect(summary.targets["mid-parent"]?.[0]).toBeCloseTo(183.5);
  });

  it("meldet nie mehr als 100 %", () => {
    const summary = summarizeTarget(
      athlete({ measurements: [measurement({ height_cm: 195, weight_kg: null })] }),
    );

    expect(summary.reachedPercent).toEqual([100, 100]);
  });

  it("bleibt ohne Eltern und Messungen leer", () => {
    const summary = summarizeTarget(
      athlete({ measurements: [], mother_height_cm: null, father_height_cm: null }),
    );

    expect(summary.primary).toBeNull();
    expect(Object.values(summary.targets)).toEqual([null, null, null, null]);
    expect(formatRange(summary.reachedPercent, " %")).toBe("–");
  });

  it("nennt Mirwald/Sherar neben Khamis-Roche, ohne den Anteil zu ändern", () => {
    const without = summarizeTarget(athlete());
    const summary = summarizeTarget(
      athlete({ measurements: [measurement({ sitting_height_cm: 80 })] }),
    );

    expect(without.targets["mirwald-sherar"]).toBeNull();
    expect(summary.targets["mirwald-sherar"]).not.toBeNull();
    expect(summary.primary).toBe("khamis-roche");
    expect(summary.reachedPercent).toEqual(without.reachedPercent);
  });

  it("nimmt ohne Eltern Mirwald/Sherar für den Anteil", () => {
    const summary = summarizeTarget(
      athlete({ mother_height_cm: null, measurements: [measurement({ sitting_height_cm: 80 })] }),
    );

    expect(summary.primary).toBe("mirwald-sherar");
    expect(summary.reachedPercent).not.toBeNull();
  });
});

describe("Bayes-SITAR im Vergleich", () => {
  // Mit 15 noch immer gleichmäßig langsam gewachsen: Der Schub kommt spät.
  const measured = () =>
    athlete({
      birth_date: "2010-06-01",
      measurements: [138, 142.5, 147, 151.5, 155.5, 159.5].map((height_cm, i) =>
        measurement({ id: `m${i}`, measured_at: `${2020 + i}-12-01`, height_cm }),
      ),
    });

  it("ist mit genug Messungen das Hauptmodell und stuft ein", () => {
    const summary = summarizeTarget(measured());

    expect(summary.primary).toBe("bayes-sitar");
    expect(summary.isLate).toBe(true);
    expect(summary.reachedPercent?.[0]).toBeCloseTo(
      (159.5 / (summary.targets["bayes-sitar"]?.[0] ?? 1)) * 100,
    );
    expect(summary.targets["khamis-roche"]).not.toBeNull();
  });

  it("bekommt eine Spalte, sobald jemand einen Wert hat", () => {
    const models = comparisonModels([summarizeTarget(athlete()), summarizeTarget(measured())]);

    expect(models).toEqual(["bayes-sitar", "khamis-roche", "mirwald-sherar"]);
  });
});

describe("comparisonModels", () => {
  it("zeigt die Elterngröße nur, wenn sie einspringt", () => {
    const complete = summarizeTarget(athlete());
    const withoutWeight = summarizeTarget(
      athlete({ measurements: [measurement({ weight_kg: null })] }),
    );

    expect(comparisonModels([complete])).toEqual(["khamis-roche", "mirwald-sherar"]);
    expect(comparisonModels([complete, withoutWeight])).toContain("mid-parent");
  });
});
