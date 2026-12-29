import { describe, expect, it } from "vitest";
import type { GrowthAnalysis } from "@/lib/growth/analysis";
import type { BayesSitarResult } from "@/lib/growth/bayes-sitar";
import { summarizeMaturity } from "@/lib/growth/maturity-summary";

const analysis = (overrides: Partial<GrowthAnalysis> = {}) =>
  ({
    peak: { status: "pending", age: null },
    timing: null,
    phvEstimate: { age: 14, equation: "Moore" },
    ...overrides,
  }) as GrowthAnalysis;

const bayes = (timing: BayesSitarResult["timing"]) =>
  ({
    phvAge: { median: 14.8, low: 14.2, high: 15.4 },
    phvCertainty: 0.85,
    timing,
  }) as BayesSitarResult;

const average = bayes({ early: 0, average: 0.8, late: 0.2 });

describe("summarizeMaturity", () => {
  it("prefers the observed peak and type", () => {
    const { spurt, type } = summarizeMaturity(
      analysis({
        peak: { status: "confirmed", age: 15.6 } as GrowthAnalysis["peak"],
        timing: { timing: "late", source: "observed", phvAge: 15.6 },
      }),
      average,
    );

    expect(spurt).toEqual({ age: 15.6, source: "observed", certainty: null });
    expect(type).toEqual({ timing: "late", source: "observed", certainty: null });
  });

  it("uses Bayes-SITAR instead of Moore and the presumed type", () => {
    const { spurt, type } = summarizeMaturity(
      analysis({ timing: { timing: "late", source: "presumed", phvAge: null } }),
      average,
    );

    expect(spurt).toEqual({ age: 14.8, source: "bayes-sitar", certainty: 0.85 });
    expect(type).toEqual({ timing: "average", source: "bayes-sitar", certainty: 0.8 });
  });

  it("keeps a manually set type", () => {
    const { type } = summarizeMaturity(
      analysis({ timing: { timing: "late", source: "manual", phvAge: null } }),
      average,
    );

    expect(type).toMatchObject({ timing: "late", source: "manual" });
  });

  it("leaves the type open when no type is likely enough", () => {
    const { type } = summarizeMaturity(
      analysis(),
      bayes({ early: 0.05, average: 0.5, late: 0.45 }),
    );

    expect(type).toEqual({ timing: null, source: "bayes-sitar", certainty: 0.5 });
  });

  it("falls back to Moore, but not for late maturers", () => {
    expect(summarizeMaturity(analysis(), null)).toEqual({
      spurt: { age: 14, source: "moore", certainty: null },
      type: { timing: null, source: null, certainty: null },
    });
    expect(
      summarizeMaturity(
        analysis({ timing: { timing: "late", source: "presumed", phvAge: null } }),
        null,
      ),
    ).toEqual({ spurt: null, type: { timing: "late", source: "presumed", certainty: null } });
  });
});
