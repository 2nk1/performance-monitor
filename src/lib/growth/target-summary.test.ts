import { describe, expect, it } from "vitest";
import { formatRange, summarizeTarget } from "@/lib/growth/target-summary";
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
    expect(summary.source).toBe("Khamis-Roche");
    expect(formatRange(summary.targetCm)).toBe("177");
    expect(formatRange(summary.reachedPercent, " %")).toBe("88 %");
  });

  it("zeigt mit Verzögerung die Spanne bis zum Entwicklungsalter", () => {
    const summary = summarizeTarget(athlete({ maturity_delay_years: 1 }));

    expect(summary.isLate).toBe(true);
    expect(formatRange(summary.targetCm)).toBe("177–181");
    expect(formatRange(summary.reachedPercent, " %")).toBe("85–88 %");
  });

  it("erkennt festgelegte Spätentwickler auch ohne Verzögerung", () => {
    const summary = summarizeTarget(athlete({ maturity_override: "late" }));

    expect(summary.isLate).toBe(true);
    expect(formatRange(summary.targetCm)).toBe("177");
  });

  it("nimmt ohne Gewicht die Elterngröße", () => {
    const summary = summarizeTarget(athlete({ measurements: [measurement({ weight_kg: null })] }));

    expect(summary.source).toBe("Elterngröße (Tanner)");
    expect(summary.targetCm?.[0]).toBeCloseTo(183.5);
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

    expect(summary.targetCm).toBeNull();
    expect(formatRange(summary.reachedPercent, " %")).toBe("–");
  });
});
