import { ageGroupOrder } from "@/lib/constants";
import { computeAgeGroupStats } from "@/lib/age-group-stats";
import { buildParticipantLabel, getComparisonMetricValue, metricConfig } from "@/lib/metrics";
import { matchesParticipantFilter } from "@/lib/participant-filter";
import type { ComparisonTest, DevelopmentMetric, HeightMeasurement } from "@/lib/types";

/**
 * Kriterien der Leistungsentwicklung: die Leistungs-Messgrößen plus die
 * Körpergröße. Die Größe ist keine Leistung (kein „besser“), steht aber zur
 * Einordnung daneben.
 */
export type DevelopmentCriterion = DevelopmentMetric | "body_height";

export type DevelopmentCriterionConfig = {
  label: string;
  unit: string;
  /** `null`: keine Leistung, keine Richtung. */
  betterDirection: "higher" | "lower" | null;
  decimals: number;
  /** Nachkommastellen der Y-Achse, falls abweichend von `decimals`. */
  axisDecimals?: number;
};

export function getDevelopmentCriterionConfig(
  criterion: DevelopmentCriterion,
): DevelopmentCriterionConfig {
  return criterion === "body_height"
    ? { label: "Körpergröße", unit: "cm", betterDirection: null, decimals: 1, axisDecimals: 0 }
    : metricConfig[criterion];
}

export function formatDevelopmentValue(
  value: number,
  criterion: DevelopmentCriterion,
  { axis = false }: { axis?: boolean } = {},
): string {
  const config = getDevelopmentCriterionConfig(criterion);
  return value.toFixed(axis ? (config.axisDecimals ?? config.decimals) : config.decimals);
}

/**
 * Größenmessungen haben kein Altersklassen-Feld. Eine Messung zählt für den
 * Test derselben Person, der zeitlich am nächsten liegt, höchstens so viele
 * Tage entfernt. Bei der Schnellerfassung ist das derselbe Tag.
 */
export const MAX_HEIGHT_TEST_GAP_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

function dayDistance(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / DAY_MS;
}

/**
 * Ordnet jeder Größenmessung den nächstgelegenen Test zu und liefert pro Test
 * die Körpergröße (oder `null`). Liegen mehrere Messungen beim selben Test,
 * gewinnt die nächstgelegene; jede Messung zählt nur für einen Test.
 */
export function buildHeightByTest(
  tests: ComparisonTest[],
  measurements: HeightMeasurement[],
): Map<string, number> {
  const testsByParticipant = new Map<string, ComparisonTest[]>();
  for (const test of tests) {
    const list = testsByParticipant.get(test.participant.id) ?? [];
    list.push(test);
    testsByParticipant.set(test.participant.id, list);
  }

  const best = new Map<string, { height: number; gap: number }>();

  for (const measurement of measurements) {
    const candidates = testsByParticipant.get(measurement.participant_id) ?? [];
    let nearest: { test: ComparisonTest; gap: number } | null = null;

    for (const test of candidates) {
      const gap = dayDistance(measurement.measured_at, test.test_date);
      if (gap <= MAX_HEIGHT_TEST_GAP_DAYS && (!nearest || gap < nearest.gap)) {
        nearest = { test, gap };
      }
    }

    if (!nearest) {
      continue;
    }

    const current = best.get(nearest.test.id);
    if (!current || nearest.gap < current.gap) {
      best.set(nearest.test.id, { height: Number(measurement.height_cm), gap: nearest.gap });
    }
  }

  return new Map(Array.from(best, ([testId, { height }]) => [testId, height]));
}

/** Ein Datenpunkt pro Altersklasse. `ageGroup` ist die X-Achsen-Kategorie,
 * `norm*`-Felder beschreiben den Normbereich dieser Altersklasse,
 * alle weiteren Felder sind Werte einzelner Teilnehmer:innen (Schlüssel = participant.id). */
export type DevelopmentPoint = {
  ageGroup: string;
  /**
   * [Mittelwert − Std.-Abw., Mittelwert + Std.-Abw.] aller Athlet:innen-Tests
   * dieser Altersklasse, unabhängig von Filtern. Immer ein Array (nie
   * `undefined`) – bei zu wenig Stichprobe `[0, 0]` als unsichtbarer
   * Platzhalter, damit Recharts die gesamte Serie konsistent als
   * Bereichs-Fläche erkennt (siehe `hasNorm` für die tatsächliche
   * Verfügbarkeit).
   */
  normRange: [number, number];
  /** `true`, wenn `normRange` auf echten Werten beruht (mind. 2 Athlet:innen). */
  hasNorm: boolean;
  [participantId: string]: number | string | boolean | [number, number] | undefined;
};

export type DevelopmentSeries = {
  id: string;
  label: string;
  participantType: "athlete" | "reference";
};

export type DevelopmentData = {
  points: DevelopmentPoint[];
  series: DevelopmentSeries[];
  athleteCount: number;
};

type BuildDevelopmentDataOptions = {
  metric: DevelopmentCriterion;
  /** Nur für `body_height` nötig. */
  heightMeasurements?: HeightMeasurement[];
  /** Leeres Array = keine Einschränkung (alle Jahrgänge). */
  birthYears: number[];
  showReferences: boolean;
};

/**
 * Baut die Datenstruktur für den Entwicklungsvergleich auf: eine Linie pro Athlet:in
 * über die sportliche Entwicklungsreihenfolge
 * U12.3 → U12.2 → U12.1 → U13 → U14 → U16.2 → U16.1.
 * Fehlende Tests werden nicht künstlich aufgefüllt – der Chart überspringt
 * sie stattdessen beim Zeichnen der Linie (siehe `connectNulls` in
 * `development-chart.tsx`), statt einen erfundenen Wert einzusetzen.
 *
 * Zusätzlich wird pro Altersklasse ein Normbereich (Ø ± Std.-Abw.) berechnet.
 * Der bezieht sich bewusst auf **alle** Athlet:innen-Tests dieser Altersklasse
 * über alle Jahrgänge/Kalenderjahre hinweg – unabhängig vom aktuell gewählten
 * Jahrgangs-Filter und ohne Referenzpersonen (die sind ein Ziel-Maßstab,
 * keine Norm für Jugendliche). So bleibt der Normbereich eine stabile
 * Vergleichsgröße: Ein einzelner schwacher oder starker Jahrgang verschiebt
 * nicht seine eigene Referenz, und die Stichprobe ist größer/stabiler als
 * bei nur einem Jahrgang.
 */
export function buildDevelopmentData(
  tests: ComparisonTest[],
  { metric, birthYears, showReferences, heightMeasurements = [] }: BuildDevelopmentDataOptions,
): DevelopmentData {
  let getValue: (test: ComparisonTest) => number | null;
  if (metric === "body_height") {
    const heightByTest = buildHeightByTest(tests, heightMeasurements);
    getValue = (test) => heightByTest.get(test.id) ?? null;
  } else {
    getValue = (test) => getComparisonMetricValue(test, metric);
  }

  const validAgeGroups = new Set<string>(ageGroupOrder);

  // Bei genau einem gewählten Jahrgang ist er für alle gezeigten Athlet:innen
  // gleich und muss im Namen nicht wiederholt werden.
  const showBirthYearInLabel = birthYears.length !== 1;

  const participantEntries = new Map<
    string,
    { label: string; participantType: "athlete" | "reference"; values: Map<string, number> }
  >();

  // Populations-Statistik für den Normbereich: dieselbe Berechnung wie für
  // den Z-Index-Chart auf der Athletenseite (siehe `age-group-stats.ts`),
  // unabhängig von birthYears/showReferences.
  const ageGroupStats = computeAgeGroupStats(tests, getValue);

  for (const test of tests) {
    if (!test.age_group || !validAgeGroups.has(test.age_group)) {
      continue;
    }

    const participant = test.participant;

    if (!matchesParticipantFilter(participant, { birthYears, showReferences })) {
      continue;
    }

    const value = getValue(test);

    if (value === null) {
      continue;
    }

    const label = buildParticipantLabel(participant, { showBirthYear: showBirthYearInLabel });

    let entry = participantEntries.get(participant.id);

    if (!entry) {
      entry = { label, participantType: participant.participant_type, values: new Map() };
      participantEntries.set(participant.id, entry);
    }

    // `tests` ist aufsteigend nach test_date sortiert, spätere Tests überschreiben ältere
    // für dieselbe Altersklasse (letzter gemessener Wert gewinnt).
    entry.values.set(test.age_group, value);
  }

  const series: DevelopmentSeries[] = Array.from(participantEntries.entries())
    .map(([id, entry]) => ({ id, label: entry.label, participantType: entry.participantType }))
    .sort((a, b) => a.label.localeCompare(b.label, "de"));

  // Nur Altersklassen aufnehmen, für die mindestens ein:e Teilnehmer:in einen
  // Wert hat – so reicht die X-Achse nur so weit, wie tatsächlich Daten
  // vorliegen, statt immer die vollständige Alterklassen-Reihenfolge zu zeigen.
  const points: DevelopmentPoint[] = ageGroupOrder
    .filter((ageGroup) =>
      Array.from(participantEntries.values()).some((entry) => entry.values.has(ageGroup)),
    )
    .map((ageGroup) => {
      const point: DevelopmentPoint = { ageGroup, normRange: [0, 0], hasNorm: false };
      const stats = ageGroupStats.get(ageGroup);

      if (stats) {
        point.normRange = [stats.mean - stats.std, stats.mean + stats.std];
        point.hasNorm = true;
      }

      for (const [id, entry] of participantEntries) {
        const value = entry.values.get(ageGroup);

        if (value !== undefined) {
          point[id] = value;
        }
      }

      return point;
    });

  const athleteCount = series.filter((item) => item.participantType === "athlete").length;

  return { points, series, athleteCount };
}
