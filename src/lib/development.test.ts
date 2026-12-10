import { describe, expect, it } from "vitest";
import {
  buildDevelopmentData,
  buildHeightByTest,
  formatDevelopmentValue,
  getDevelopmentCriterionConfig,
} from "@/lib/development";
import { createTest } from "@/lib/test-utils";

function height(participantId: string, measuredAt: string, heightCm: number) {
  return { participant_id: participantId, measured_at: measuredAt, height_cm: heightCm };
}

describe("buildHeightByTest", () => {
  it("assigns each measurement to the nearest test of the same person", () => {
    const u13 = createTest({ test_date: "2025-01-10", age_group: "U13", participant: { id: "a" } });
    const u14 = createTest({ test_date: "2025-12-10", age_group: "U14", participant: { id: "a" } });

    const result = buildHeightByTest(
      [u13, u14],
      [height("a", "2025-01-10", 150), height("a", "2025-11-20", 157.5)],
    );

    expect(result.get(u13.id)).toBe(150);
    expect(result.get(u14.id)).toBe(157.5);
  });

  it("ignores measurements too far from any test or of other people", () => {
    const test = createTest({ test_date: "2025-06-01", participant: { id: "a" } });

    const result = buildHeightByTest(
      [test],
      [height("a", "2025-01-01", 150), height("b", "2025-06-01", 170)],
    );

    expect(result.size).toBe(0);
  });

  it("keeps the closest measurement when several fall on one test", () => {
    const test = createTest({ test_date: "2025-06-01", participant: { id: "a" } });

    const result = buildHeightByTest(
      [test],
      [height("a", "2025-05-01", 150), height("a", "2025-06-02", 152)],
    );

    expect(result.get(test.id)).toBe(152);
  });
});

describe("buildDevelopmentData with body height", () => {
  it("plots heights per age group with a norm band from athletes only", () => {
    const tests = [
      createTest({
        test_date: "2025-01-10",
        age_group: "U14",
        participant: { id: "a", name: "A" },
      }),
      createTest({
        test_date: "2025-01-10",
        age_group: "U14",
        participant: { id: "b", name: "B" },
      }),
      createTest({
        test_date: "2025-01-10",
        age_group: "U14",
        participant: { id: "r", name: "R", participant_type: "reference" },
      }),
    ];

    const data = buildDevelopmentData(tests, {
      metric: "body_height",
      birthYears: [],
      showReferences: true,
      heightMeasurements: [
        height("a", "2025-01-10", 150),
        height("b", "2025-01-12", 160),
        height("r", "2025-01-10", 190),
      ],
    });

    expect(data.points).toHaveLength(1);
    const [point] = data.points;
    expect(point.a).toBe(150);
    expect(point.b).toBe(160);
    expect(point.r).toBe(190);
    expect(point.hasNorm).toBe(true);
    // Ø 155, Std.-Abw. √50 – ohne die Referenz.
    expect(point.normRange[0]).toBeCloseTo(155 - Math.sqrt(50));
    expect(point.normRange[1]).toBeCloseTo(155 + Math.sqrt(50));
  });

  it("shows nothing without height measurements", () => {
    const data = buildDevelopmentData([createTest({ ball_control_count: 5 })], {
      metric: "body_height",
      birthYears: [],
      showReferences: true,
    });

    expect(data.series).toEqual([]);
    expect(data.points).toEqual([]);
  });

  it("still uses the performance value for performance metrics", () => {
    const data = buildDevelopmentData([createTest({ ball_control_count: 5 })], {
      metric: "ball_control",
      birthYears: [],
      showReferences: true,
    });

    expect(data.points[0]["participant-1"]).toBe(5);
  });
});

describe("getDevelopmentCriterionConfig", () => {
  it("has no better direction for body height", () => {
    expect(getDevelopmentCriterionConfig("body_height")).toMatchObject({
      label: "Körpergröße",
      unit: "cm",
      betterDirection: null,
    });
    expect(formatDevelopmentValue(157.46, "body_height")).toBe("157.5");
    expect(formatDevelopmentValue(157.46, "body_height", { axis: true })).toBe("157");
    expect(getDevelopmentCriterionConfig("sprint_93639").betterDirection).toBe("lower");
  });
});
