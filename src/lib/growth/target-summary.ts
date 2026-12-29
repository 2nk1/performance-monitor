import { buildGrowthAnalysis } from "@/lib/growth/analysis";
import type { GrowthComparisonAthlete } from "@/lib/types";

type Range = [low: number, high: number];

export type TargetSummary = {
  /** Eingestuft als Spätentwickler oder mit eingetragener Verzögerung. */
  isLate: boolean;
  currentCm: number | null;
  /** Zielgröße; mit Entwicklungsverzögerung von Kalender- bis Entwicklungsalter. */
  targetCm: Range | null;
  /** Erreichter Anteil der Zielgröße in %, höchstens 100. */
  reachedPercent: Range | null;
  /** Modell hinter der Zielgröße. */
  source: string | null;
};

/**
 * Zielgröße einer Person für den Vergleich, aus derselben Auswertung wie auf
 * ihrer Wachstumsseite. Khamis-Roche rechnet mit dem Kalenderalter und schätzt
 * Spätentwickler eher zu klein, das Entwicklungsalter ist dagegen nur eine
 * Näherung. Mit eingetragener Verzögerung zeigen deshalb beide Werte die Spanne.
 */
export function summarizeTarget(athlete: GrowthComparisonAthlete): TargetSummary {
  const analysis = buildGrowthAnalysis(athlete, athlete.measurements, athlete.reachTests);
  const valueOf = (id: string | null) =>
    analysis.predictions.find((prediction) => prediction.id === id)?.value ?? null;

  const primary = valueOf(analysis.primaryPredictionId);
  const adjusted = valueOf("khamis-roche-adjusted");
  const currentCm = analysis.latest?.height_cm ?? null;
  const targetCm: Range | null =
    primary === null
      ? null
      : [Math.min(primary, adjusted ?? primary), Math.max(primary, adjusted ?? primary)];
  const percentOf = (target: number, current: number) => Math.min((current / target) * 100, 100);

  return {
    isLate: analysis.timing?.timing === "late" || (athlete.maturity_delay_years ?? 0) > 0,
    currentCm,
    targetCm,
    reachedPercent:
      targetCm && currentCm !== null
        ? [percentOf(targetCm[1], currentCm), percentOf(targetCm[0], currentCm)]
        : null,
    source:
      analysis.predictions.find((prediction) => prediction.id === analysis.primaryPredictionId)
        ?.label ?? null,
  };
}

/** Ganze Zahlen; eine Spanne nur, wenn sich die Grenzen gerundet unterscheiden. */
export function formatRange(range: Range | null, unit = ""): string {
  if (!range) {
    return "–";
  }

  const [low, high] = range.map(Math.round);
  return `${low === high ? low : `${low}–${high}`}${unit}`;
}
