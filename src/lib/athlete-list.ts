import type { Participant } from "@/lib/types";

export type ParticipantTypeFilter = "all" | "athlete" | "reference";
export type AthleteListSort = "name" | "birth_year_desc" | "birth_year_asc";

export type AthleteListFilter = {
  query: string;
  type: ParticipantTypeFilter;
  /** Leeres Array = alle Jahrgänge. Gilt nur für Athlet:innen. */
  birthYears: number[];
  sort: AthleteListSort;
};

export const defaultAthleteListFilter: AthleteListFilter = {
  query: "",
  type: "all",
  birthYears: [],
  sort: "name",
};

type ListParticipant = Pick<Participant, "name" | "birth_year" | "participant_type">;

/** Kleinschreibung, ohne Akzente/Umlaut-Punkte, damit „muller“ auch „Müller“ findet. */
export function normalizeSearchText(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").toLowerCase().trim();
}

/**
 * Jedes Suchwort muss im Namen oder im Jahrgang vorkommen
 * („max 2011“ findet Max Mustermann, Jahrgang 2011).
 */
export function matchesSearchQuery(participant: ListParticipant, query: string): boolean {
  const terms = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) {
    return true;
  }

  const haystack = normalizeSearchText(`${participant.name} ${participant.birth_year ?? ""}`);
  return terms.every((term) => haystack.includes(term));
}

export function matchesAthleteListFilter(
  participant: ListParticipant,
  filter: AthleteListFilter,
): boolean {
  if (filter.type !== "all" && participant.participant_type !== filter.type) {
    return false;
  }

  // Bei aktivem Jahrgangsfilter fallen Referenzen (ohne Jahrgangskonzept) und
  // Athlet:innen ohne Jahrgang heraus, sonst würden sie jede Auswahl verwässern.
  // Im Modus „Referenzen“ wird der Jahrgangsfilter ignoriert.
  if (
    filter.type !== "reference" &&
    filter.birthYears.length > 0 &&
    (participant.participant_type === "reference" ||
      participant.birth_year === null ||
      !filter.birthYears.includes(participant.birth_year))
  ) {
    return false;
  }

  return matchesSearchQuery(participant, filter.query);
}

const nameCollator = new Intl.Collator("de", { sensitivity: "base" });

export function compareParticipants<T extends ListParticipant>(
  a: T,
  b: T,
  sort: AthleteListSort,
): number {
  if (sort !== "name") {
    // Ohne Jahrgang immer ans Ende, unabhängig von der Richtung.
    if (a.birth_year === null && b.birth_year !== null) return 1;
    if (b.birth_year === null && a.birth_year !== null) return -1;
    if (a.birth_year !== null && b.birth_year !== null && a.birth_year !== b.birth_year) {
      return sort === "birth_year_desc" ? b.birth_year - a.birth_year : a.birth_year - b.birth_year;
    }
  }

  return nameCollator.compare(a.name, b.name);
}

export function filterAndSortParticipants<T extends ListParticipant>(
  participants: T[],
  filter: AthleteListFilter,
): T[] {
  return participants
    .filter((participant) => matchesAthleteListFilter(participant, filter))
    .sort((a, b) => compareParticipants(a, b, filter.sort));
}

/** Absteigend sortierte Jahrgänge der Athlet:innen (Referenzen haben keinen Jahrgang). */
export function collectBirthYears(participants: ListParticipant[]): number[] {
  return [
    ...new Set(
      participants
        .filter((participant) => participant.participant_type === "athlete")
        .map((participant) => participant.birth_year)
        .filter((year): year is number => year !== null),
    ),
  ].sort((a, b) => b - a);
}

export function countByType(
  participants: ListParticipant[],
): Record<ParticipantTypeFilter, number> {
  const athletes = participants.filter((p) => p.participant_type === "athlete").length;
  return {
    all: participants.length,
    athlete: athletes,
    reference: participants.length - athletes,
  };
}

const typeValues: ParticipantTypeFilter[] = ["all", "athlete", "reference"];
const sortValues: AthleteListSort[] = ["name", "birth_year_desc", "birth_year_asc"];

/** Liest den Filter aus der URL, damit Links und Zurück-Navigation den Zustand behalten. */
export function parseAthleteListFilter(params: URLSearchParams): AthleteListFilter {
  const type = params.get("type");
  const sort = params.get("sort");
  const years = (params.get("years") ?? "")
    .split(",")
    .map((value) => Number.parseInt(value, 10))
    .filter((value) => Number.isInteger(value));

  return {
    query: params.get("q") ?? "",
    type: typeValues.includes(type as ParticipantTypeFilter)
      ? (type as ParticipantTypeFilter)
      : defaultAthleteListFilter.type,
    birthYears: [...new Set(years)],
    sort: sortValues.includes(sort as AthleteListSort)
      ? (sort as AthleteListSort)
      : defaultAthleteListFilter.sort,
  };
}

/** Schreibt den Filter in die URL; Standardwerte werden weggelassen. */
export function applyAthleteListFilter(
  params: URLSearchParams,
  filter: AthleteListFilter,
): URLSearchParams {
  const next = new URLSearchParams(params);
  const set = (key: string, value: string, isDefault: boolean) => {
    if (isDefault) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
  };

  set("q", filter.query, filter.query.trim() === "");
  set("type", filter.type, filter.type === defaultAthleteListFilter.type);
  set(
    "years",
    [...filter.birthYears].sort((a, b) => b - a).join(","),
    filter.birthYears.length === 0,
  );
  set("sort", filter.sort, filter.sort === defaultAthleteListFilter.sort);
  return next;
}

export function isFilterActive(filter: AthleteListFilter): boolean {
  return (
    filter.query.trim() !== "" ||
    filter.type !== defaultAthleteListFilter.type ||
    (filter.type !== "reference" && filter.birthYears.length > 0)
  );
}
