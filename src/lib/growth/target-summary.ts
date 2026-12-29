import { buildGrowthAnalysis, type PredictionModelId } from "@/lib/growth/analysis";
import type { GrowthComparisonAthlete } from "@/lib/types";

type Range = [low: number, high: number];

export type TargetModel = "khamis-roche" | "mid-parent" | "mirwald-sherar";

export type TargetSummary = {
  /** Eingestuft als Spätentwickler oder mit eingetragener Verzögerung. */
  isLate: boolean;
  currentCm: number | null;
  /** Zielgröße je Modell; Khamis-Roche mit Verzögerung von Kalender- bis Entwicklungsalter. */
  targets: Record<TargetModel, Range | null>;
  /** Verlässlichstes Modell mit Wert; darauf bezieht sich der erreichte Anteil. */
  primary: TargetModel | null;
  /** Erreichter Anteil der Zielgröße in %, höchstens 100. */
  reachedPercent: Range | null;
};

/**
 * Zielgrößen einer Person für den Vergleich, aus derselben Auswertung wie auf
 * ihrer Wachstumsseite. Khamis-Roche rechnet mit dem Kalenderalter und schätzt
 * Spätentwickler eher zu klein, das Entwicklungsalter ist dagegen nur eine
 * Näherung. Mit eingetragener Verzögerung zeigen deshalb beide Werte die Spanne.
 */
export function summarizeTarget(athlete: GrowthComparisonAthlete): TargetSummary {
  const analysis = buildGrowthAnalysis(athlete, athlete.measurements, athlete.reachTests);
  const rangeOf = (...ids: PredictionModelId[]): Range | null => {
    const values = analysis.predictions.flatMap(({ id, value }) =>
      ids.includes(id) && value !== null ? [value] : [],
    );
    return values.length > 0 ? [Math.min(...values), Math.max(...values)] : null;
  };

  const targets: TargetSummary["targets"] = {
    "khamis-roche": rangeOf("khamis-roche", "khamis-roche-adjusted"),
    "mid-parent": rangeOf("mid-parent"),
    "mirwald-sherar": rangeOf("mirwald-sherar"),
  };
  // Das Entwicklungsalter ist nie das Hauptmodell, es gehört zur Khamis-Roche-Spanne.
  const primary =
    analysis.primaryPredictionId === "khamis-roche-adjusted"
      ? "khamis-roche"
      : analysis.primaryPredictionId;
  const target = primary ? targets[primary] : null;
  const currentCm = analysis.latest?.height_cm ?? null;
  const percentOf = (height: number, current: number) => Math.min((current / height) * 100, 100);

  return {
    isLate: analysis.timing?.timing === "late" || (athlete.maturity_delay_years ?? 0) > 0,
    currentCm,
    targets,
    primary,
    reachedPercent:
      target && currentCm !== null
        ? [percentOf(target[1], currentCm), percentOf(target[0], currentCm)]
        : null,
  };
}

/**
 * Modelle, die der Vergleich als Spalten zeigt. Die Elterngröße kommt nur dazu,
 * wenn sie bei jemandem einspringt, weil Khamis-Roche nicht berechenbar ist.
 */
export function comparisonModels(summaries: TargetSummary[]): TargetModel[] {
  return summaries.some((summary) => summary.primary === "mid-parent")
    ? ["khamis-roche", "mirwald-sherar", "mid-parent"]
    : ["khamis-roche", "mirwald-sherar"];
}

/** Ganze Zahlen; eine Spanne nur, wenn sich die Grenzen gerundet unterscheiden. */
export function formatRange(range: Range | null, unit = ""): string {
  if (!range) {
    return "–";
  }

  const [low, high] = range.map(Math.round);
  return `${low === high ? low : `${low}–${high}`}${unit}`;
}
