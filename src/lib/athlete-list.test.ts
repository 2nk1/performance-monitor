import { describe, expect, it } from "vitest";
import {
  applyAthleteListFilter,
  collectBirthYears,
  countByType,
  defaultAthleteListFilter,
  filterAndSortParticipants,
  isFilterActive,
  matchesSearchQuery,
  parseAthleteListFilter,
  type AthleteListFilter,
} from "@/lib/athlete-list";

const people = [
  { name: "Lena Müller", birth_year: 2011, participant_type: "athlete" as const },
  { name: "Ömer Yılmaz", birth_year: 2012, participant_type: "athlete" as const },
  { name: "anna Schmidt", birth_year: 2011, participant_type: "athlete" as const },
  { name: "Ben Ohne", birth_year: null, participant_type: "athlete" as const },
  { name: "Profi Referenz", birth_year: null, participant_type: "reference" as const },
];

function filter(overrides: Partial<AthleteListFilter> = {}): AthleteListFilter {
  return { ...defaultAthleteListFilter, ...overrides };
}

function names(list: { name: string }[]) {
  return list.map((p) => p.name);
}

describe("matchesSearchQuery", () => {
  it("ignores case and diacritics", () => {
    expect(matchesSearchQuery(people[0], "MULLER")).toBe(true);
    expect(matchesSearchQuery(people[1], "omer")).toBe(true);
  });

  it("requires every term to match name or birth year", () => {
    expect(matchesSearchQuery(people[0], "lena 2011")).toBe(true);
    expect(matchesSearchQuery(people[0], "lena 2012")).toBe(false);
  });

  it("matches everything for an empty query", () => {
    expect(matchesSearchQuery(people[3], "   ")).toBe(true);
  });
});

describe("filterAndSortParticipants", () => {
  it("sorts by name with German collation by default", () => {
    expect(names(filterAndSortParticipants(people, filter()))).toEqual([
      "anna Schmidt",
      "Ben Ohne",
      "Lena Müller",
      "Ömer Yılmaz",
      "Profi Referenz",
    ]);
  });

  it("filters by participant type", () => {
    expect(names(filterAndSortParticipants(people, filter({ type: "reference" })))).toEqual([
      "Profi Referenz",
    ]);
    expect(filterAndSortParticipants(people, filter({ type: "athlete" }))).toHaveLength(4);
  });

  it("filters by birth year and drops references and athletes without year", () => {
    expect(names(filterAndSortParticipants(people, filter({ birthYears: [2011] })))).toEqual([
      "anna Schmidt",
      "Lena Müller",
    ]);
  });

  it("ignores the birth year filter in reference mode", () => {
    expect(
      names(filterAndSortParticipants(people, filter({ type: "reference", birthYears: [2011] }))),
    ).toEqual(["Profi Referenz"]);
  });

  it("sorts by birth year in both directions, missing years last", () => {
    expect(
      names(
        filterAndSortParticipants(people, filter({ type: "athlete", sort: "birth_year_desc" })),
      ),
    ).toEqual(["Ömer Yılmaz", "anna Schmidt", "Lena Müller", "Ben Ohne"]);
    expect(
      names(filterAndSortParticipants(people, filter({ type: "athlete", sort: "birth_year_asc" }))),
    ).toEqual(["anna Schmidt", "Lena Müller", "Ömer Yılmaz", "Ben Ohne"]);
  });
});

describe("collectBirthYears / countByType", () => {
  it("collects distinct athlete birth years descending", () => {
    expect(collectBirthYears(people)).toEqual([2012, 2011]);
  });

  it("counts per type", () => {
    expect(countByType(people)).toEqual({ all: 5, athlete: 4, reference: 1 });
  });
});

describe("URL round trip", () => {
  it("omits defaults and restores the filter", () => {
    const state = filter({ query: "lena", type: "athlete", birthYears: [2011, 2012] });
    const params = applyAthleteListFilter(new URLSearchParams("other=1"), state);

    expect(params.toString()).toBe("other=1&q=lena&type=athlete&years=2012%2C2011");
    expect(parseAthleteListFilter(params)).toEqual({ ...state, birthYears: [2012, 2011] });
    expect(applyAthleteListFilter(params, defaultAthleteListFilter).toString()).toBe("other=1");
  });

  it("falls back to defaults for invalid values", () => {
    expect(parseAthleteListFilter(new URLSearchParams("type=x&sort=y&years=a,2010"))).toEqual(
      filter({ birthYears: [2010] }),
    );
  });
});

describe("isFilterActive", () => {
  it("does not count sort or ignored birth years as active filter", () => {
    expect(isFilterActive(filter({ sort: "birth_year_asc" }))).toBe(false);
    expect(isFilterActive(filter({ birthYears: [2011] }))).toBe(true);
  });
});
