import { describe, expect, it } from "vitest";
import { buildGrowthAnalysis } from "@/lib/growth/analysis";
import {
  BAYES_SITAR_POPULATION,
  bayesSitarMissing,
  predictBayesSitar,
} from "@/lib/growth/bayes-sitar";
import { buildBayesSitarPrediction } from "@/lib/growth/bayes-sitar-prediction";
import { referenceAt } from "@/lib/growth/percentiles";
import type { GrowthMeasurement, GrowthProfile, GrowthSex } from "@/lib/types";

/** Kind aus dem Modell: Median mit verschobenem Schub (`shift` > 0 = später). */
function child(sex: GrowthSex, shift: number, from: number, to: number, scale = 1) {
  const { curve, t0 } = BAYES_SITAR_POPULATION[sex];
  const factor = (t0 + shift) / t0;

  return Array.from({ length: Math.round((to - from) * 2) + 1 }, (_, i) => {
    const age = from + i / 2;
    const x = age / factor - curve.theta;
    const height =
      curve.h1 -
      (2 * (curve.h1 - curve.hTheta)) / (Math.exp(curve.s0 * x) + Math.exp(curve.s1 * x));

    return { age, height_cm: height * scale };
  });
}

const predict = (samples: ReturnType<typeof child>, midParentCm: number | null = null) => {
  const result = predictBayesSitar({ sex: "male", samples, midParentCm });
  if (!result) throw new Error("keine Prognose");
  return result;
};

describe("Bayes-SITAR", () => {
  it.each(["male", "female"] as const)(
    "starts from a curve close to the KiGGS median (%s)",
    (sex) => {
      for (const { age, height_cm } of child(sex, 0, 7, 18)) {
        // Der Schub des mittleren Kindes ist steiler als der Median des Querschnitts.
        expect(Math.abs(height_cm - (referenceAt(sex, age)?.p50 ?? 0))).toBeLessThan(2);
      }
    },
  );

  it("tells early, average and late maturers apart once the spurt was observed", () => {
    const early = predict(child("male", -1.8, 8, 15));
    const average = predict(child("male", 0.2, 8, 16));
    const late = predict(child("male", 2, 8, 17));

    expect(early.timing.early).toBeGreaterThan(0.8);
    expect(average.timing.average).toBeGreaterThan(0.8);
    expect(late.timing.late).toBeGreaterThan(0.7);
    expect(early.phvAge.median).toBeLessThan(average.phvAge.median);
    expect(average.phvAge.median).toBeLessThan(late.phvAge.median);
  });

  it("recovers the adult height regardless of timing", () => {
    for (const shift of [-1.5, 0, 1.5]) {
      const { adultHeight } = predict(child("male", shift, 8, 16));
      const target = BAYES_SITAR_POPULATION.male.curve.h1;
      expect(adultHeight.low).toBeLessThan(target);
      expect(adultHeight.high).toBeGreaterThan(target);
      expect(Math.abs(adultHeight.median - target)).toBeLessThan(3);
    }
  });

  it("stays uncertain before the spurt and narrows with more measurements", () => {
    const before = predict(child("male", 1.5, 8, 11));
    const after = predict(child("male", 1.5, 8, 17));
    const width = (interval: { low: number; high: number }) => interval.high - interval.low;

    expect(width(before.phvAge)).toBeGreaterThan(1.5);
    expect(width(after.phvAge)).toBeLessThan(width(before.phvAge));
    expect(before.phvCertainty).toBeLessThan(0.6);
    expect(after.phvCertainty).toBeGreaterThan(0.85);
    expect(width(after.adultHeight)).toBeLessThan(width(before.adultHeight));
  });

  it("reads a small child with tall parents as later than one with short parents", () => {
    const samples = child("male", 0, 8, 12, 0.95);
    const tall = predict(samples, 188);
    const short = predict(samples, 170);

    expect(tall.adultHeight.median).toBeGreaterThan(short.adultHeight.median);
    expect(tall.phvAge.median).toBeGreaterThan(short.phvAge.median);
  });

  it("continues from the last measurement to the adult height", () => {
    const samples = child("male", 0, 8, 13);
    const { curve, adultHeight, timing } = predict(samples);

    expect(curve.ages[0]).toBe(13);
    expect(Math.abs(curve.heights[0] - samples[samples.length - 1].height_cm)).toBeLessThan(0.5);
    expect(curve.heights.at(-1)).toBe(adultHeight.median);
    expect(timing.early + timing.average + timing.late).toBeCloseTo(1, 6);
  });

  it("copes with two measurements on the same day and ignores the order", () => {
    const samples = child("male", 0, 8, 13);
    const doubled = predict([...samples, samples[4]].reverse());

    expect(doubled.adultHeight.median).toBeCloseTo(predict(samples).adultHeight.median, 0);
  });

  it("names what is missing", () => {
    const samples = child("male", 0, 8, 10);

    expect(bayesSitarMissing(samples)).toEqual([]);
    expect(bayesSitarMissing(samples.slice(0, 2))).toEqual(["mind. 3 Messungen ab 7 Jahren"]);
    expect(bayesSitarMissing([{ age: 5 }, { age: 6 }, { age: 8 }])).toHaveLength(1);
    expect(bayesSitarMissing([{ age: 9 }, { age: 9.1 }, { age: 9.2 }])).toEqual([
      "Messungen über mind. 1 Jahr",
    ]);
  });
});

describe("buildBayesSitarPrediction", () => {
  const profile: GrowthProfile = {
    participant_id: "p1",
    sex: "male",
    birth_date: "2012-01-01",
    mother_height_cm: 170,
    father_height_cm: 185,
    maturity_override: null,
    maturity_delay_years: null,
    created_at: "",
    updated_at: "",
  };
  const measurements = [140, 145, 150].map((height_cm, i): GrowthMeasurement => ({
    id: `m${i}`,
    participant_id: "p1",
    measured_at: `${2022 + i}-01-01`,
    height_cm,
    weight_kg: null,
    sitting_height_cm: null,
    arm_span_cm: null,
    notes: null,
    created_at: "",
  }));

  it("uses the parents when both heights are known", () => {
    const build = (current: GrowthProfile) =>
      buildBayesSitarPrediction(current, buildGrowthAnalysis(current, measurements).points);

    expect(build(profile).result?.usesParents).toBe(true);
    expect(build(profile).prediction.value).not.toBeNull();
    expect(build({ ...profile, father_height_cm: null }).result?.usesParents).toBe(false);
  });

  it("returns the tile without a value when measurements are missing", () => {
    const { prediction, result } = buildBayesSitarPrediction(profile, []);

    expect(result).toBeNull();
    expect(prediction.value).toBeNull();
    expect(prediction.missing).toHaveLength(1);
  });
});
