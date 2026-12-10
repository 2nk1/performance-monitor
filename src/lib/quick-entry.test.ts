import { describe, expect, it } from "vitest";
import {
  buildQuickEntryPlan,
  computeQuickEntryLive,
  emptyQuickEntry,
  nextQuickEntry,
  parseBirthInput,
  parseDecimal,
  summarizeQuickEntry,
  type QuickEntryValues,
} from "@/lib/quick-entry";

function values(overrides: Partial<QuickEntryValues> = {}): QuickEntryValues {
  return { ...emptyQuickEntry("2026-12-10", "U14"), ...overrides };
}

describe("parseDecimal", () => {
  it("accepts comma and dot, empty is null, garbage is NaN", () => {
    expect(parseDecimal("162,4")).toBe(162.4);
    expect(parseDecimal(" 162.4 ")).toBe(162.4);
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("1,2,3")).toBeNaN();
    expect(parseDecimal("abc")).toBeNaN();
  });
});

describe("parseBirthInput", () => {
  it("parses German and ISO dates into date and year", () => {
    expect(parseBirthInput("12.3.2011")).toEqual({
      ok: true,
      birthDate: "2011-03-12",
      birthYear: 2011,
    });
    expect(parseBirthInput("2011-03-12")).toEqual({
      ok: true,
      birthDate: "2011-03-12",
      birthYear: 2011,
    });
  });

  it("parses a bare year into the year only", () => {
    expect(parseBirthInput("2011")).toEqual({ ok: true, birthDate: null, birthYear: 2011 });
  });

  it("returns nulls for empty input", () => {
    expect(parseBirthInput("  ")).toEqual({ ok: true, birthDate: null, birthYear: null });
  });

  it("rejects impossible dates, out-of-range years and other formats", () => {
    expect(parseBirthInput("31.02.2011").ok).toBe(false);
    expect(parseBirthInput("1850").ok).toBe(false);
    expect(parseBirthInput("03/12/2011").ok).toBe(false);
  });
});

describe("buildQuickEntryPlan", () => {
  it("requires a name", () => {
    const result = buildQuickEntryPlan(values(), "athlete");
    expect(result).toEqual({ ok: false, errors: { name: "Name fehlt." } });
  });

  it("creates only the participant when nothing else is filled", () => {
    const result = buildQuickEntryPlan(values({ name: " Lena ", birth: "2011" }), "athlete");
    expect(result).toEqual({
      ok: true,
      plan: {
        participant: { name: "Lena", participantType: "athlete", birthDate: null, birthYear: 2011 },
        profile: null,
        measurement: null,
        test: null,
      },
    });
  });

  it("builds every record from a full entry, sharing date and notes", () => {
    const result = buildQuickEntryPlan(
      values({
        name: "Lena",
        birth: "12.03.2012",
        sex: "female",
        motherHeight: "170",
        fatherHeight: "185,5",
        height: "158,2",
        weight: "45",
        sittingHeight: "82",
        armSpan: "160",
        reachHeight: "205",
        jumpReach: "250",
        sprint: "9,8",
        ballControl: "12",
        notes: "Halle",
      }),
      "athlete",
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.profile).toEqual({
      sex: "female",
      motherHeight: 170,
      fatherHeight: 185.5,
      maturityOverride: null,
      maturityDelay: null,
    });
    expect(result.plan.measurement).toEqual({
      measuredAt: "2026-12-10",
      height: 158.2,
      weight: 45,
      sittingHeight: 82,
      armSpan: 160,
      notes: "Halle",
    });
    expect(result.plan.test).toEqual({
      testDate: "2026-12-10",
      ageGroup: "U14",
      reachHeight: 205,
      jumpReach: 250,
      sprint: 9.8,
      ballControl: 12,
      notes: "Halle",
    });
  });

  it("reports field errors instead of saving half", () => {
    const result = buildQuickEntryPlan(
      values({
        name: "Lena",
        birth: "31.02.2012",
        weight: "45",
        reachHeight: "250",
        jumpReach: "205",
        ballControl: "3,5",
        motherHeight: "170",
      }),
      "athlete",
    );

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(
      ["ballControl", "birth", "height", "jumpReach", "sex"].sort(),
    );
  });

  it("rejects a sitting height not below the body height", () => {
    const result = buildQuickEntryPlan(
      values({ name: "Lena", height: "150", sittingHeight: "150" }),
      "athlete",
    );
    expect(result.ok ? null : result.errors.sittingHeight).toBeTruthy();
  });

  it("needs a date once measurement or test values are present", () => {
    const result = buildQuickEntryPlan(
      values({ name: "Lena", measuredAt: "", sprint: "9,8" }),
      "athlete",
    );
    expect(result.ok ? null : result.errors.measuredAt).toBe("Datum fehlt.");
  });

  it("ignores athlete-only fields for references", () => {
    const result = buildQuickEntryPlan(
      values({ name: "Profi", birth: "kaputt", sex: "male", height: "abc", sprint: "9,1" }),
      "reference",
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.participant).toEqual({
      name: "Profi",
      participantType: "reference",
      birthDate: null,
      birthYear: null,
    });
    expect(result.plan.profile).toBeNull();
    expect(result.plan.measurement).toBeNull();
    expect(result.plan.test?.sprint).toBe(9.1);
  });
});

describe("nextQuickEntry", () => {
  it("keeps date and age group, clears everything else", () => {
    const next = nextQuickEntry(values({ name: "Lena", height: "150", ageGroup: "U13" }));
    expect(next).toEqual(emptyQuickEntry("2026-12-10", "U13"));
  });
});

describe("summarizeQuickEntry", () => {
  it("shows a short status per record", () => {
    expect(
      summarizeQuickEntry(
        values({ name: "Lena", height: "150", reachHeight: "200", sprint: "9", ballControl: "3" }),
        "athlete",
      ),
    ).toEqual([
      { label: "Athlet:in", saved: true, status: "✓" },
      { label: "Messung", saved: true, status: "✓" },
      { label: "Leistungstest", saved: true, status: "3/4 ✓" },
      { label: "Wachstumsprofil", saved: false, status: "–" },
    ]);
  });

  it("has only participant and test rows for references", () => {
    expect(summarizeQuickEntry(values({ name: "Profi" }), "reference")).toEqual([
      { label: "Referenz", saved: true, status: "✓" },
      { label: "Leistungstest", saved: false, status: "–" },
    ]);
  });
});

describe("computeQuickEntryLive", () => {
  it("computes ratios and flags implausible values", () => {
    const live = computeQuickEntryLive(
      values({ height: "150", sittingHeight: "78", reachHeight: "211,5", jumpReach: "251,5" }),
      "athlete",
    );

    expect(live.jumpHeight).toEqual({ value: 40, warn: false });
    expect(live.legLength).toBe(72);
    expect(live.sittingRatio?.value).toBeCloseTo(0.52);
    expect(live.sittingRatio?.warn).toBe(false);
    expect(live.reachRatio?.value).toBeCloseTo(1.41);
    expect(live.reachRatio?.warn).toBe(true);
  });

  it("needs a full birth date for age-based values", () => {
    const base = {
      sex: "male",
      height: "160",
      weight: "48",
      sittingHeight: "82",
      motherHeight: "168",
      fatherHeight: "182",
    };
    const withYear = computeQuickEntryLive(values({ ...base, birth: "2013" }), "athlete");
    expect(withYear.age).toBeNull();
    expect(withYear.maturityOffset).toBeNull();

    const withDate = computeQuickEntryLive(values({ ...base, birth: "10.12.2013" }), "athlete");
    expect(withDate.age).toBeCloseTo(13, 1);
    expect(withDate.maturityOffset).not.toBeNull();
    expect(withDate.ageAtPhv).toBeCloseTo((withDate.age ?? 0) - (withDate.maturityOffset ?? 0), 5);
    expect(withDate.khamisRoche).toBeGreaterThan(160);
    expect(withDate.khamisRochePercent).toBeLessThan(100);
  });

  it("only computes the jump height for references", () => {
    const live = computeQuickEntryLive(
      values({ height: "150", reachHeight: "200", jumpReach: "250" }),
      "reference",
    );
    expect(live.jumpHeight?.value).toBe(50);
    expect(live.reachRatio).toBeNull();
  });
});
