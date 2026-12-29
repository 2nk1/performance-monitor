import type { GrowthAnalysis } from "@/lib/growth/analysis";
import type { BayesSitarResult } from "@/lib/growth/bayes-sitar";
import type { GrowthMaturity } from "@/lib/types";

/** Darunter gilt der Typ aus Bayes-SITAR als offen. */
export const MIN_TYPE_CERTAINTY = 0.6;

export type SpurtSummary = {
  age: number;
  source: "observed" | "bayes-sitar" | "moore";
  /** Wahrscheinlichkeit, dass der Schub höchstens ein halbes Jahr entfernt liegt; nur Bayes-SITAR. */
  certainty: number | null;
};

export type MaturityTypeSummary = {
  /** null: noch offen. */
  timing: GrowthMaturity | null;
  source: "manual" | "observed" | "bayes-sitar" | "presumed" | null;
  /** Wahrscheinlichkeit des Typs, nur Bayes-SITAR. */
  certainty: number | null;
};

export type MaturitySummary = { spurt: SpurtSummary | null; type: MaturityTypeSummary };

function summarizeSpurt(
  analysis: GrowthAnalysis,
  bayes: BayesSitarResult | null,
): SpurtSummary | null {
  if (analysis.peak.status === "confirmed" && analysis.peak.age !== null) {
    return { age: analysis.peak.age, source: "observed", certainty: null };
  }

  if (bayes) {
    return { age: bayes.phvAge.median, source: "bayes-sitar", certainty: bayes.phvCertainty };
  }

  // Moore liegt bei Spätentwicklern systematisch zu früh, dann lieber keine Angabe.
  return analysis.phvEstimate && analysis.timing?.timing !== "late"
    ? { age: analysis.phvEstimate.age, source: "moore", certainty: null }
    : null;
}

function summarizeType(
  analysis: GrowthAnalysis,
  bayes: BayesSitarResult | null,
): MaturityTypeSummary {
  const { timing } = analysis;

  if (timing && (timing.source !== "presumed" || !bayes)) {
    return { timing: timing.timing, source: timing.source, certainty: null };
  }

  if (!bayes) {
    return { timing: null, source: null, certainty: null };
  }

  const groups: GrowthMaturity[] = ["early", "average", "late"];
  const likeliest = groups.reduce((best, next) =>
    bayes.timing[next] > bayes.timing[best] ? next : best,
  );
  const certainty = bayes.timing[likeliest];

  return {
    timing: certainty >= MIN_TYPE_CERTAINTY ? likeliest : null,
    source: "bayes-sitar",
    certainty,
  };
}

/**
 * Schubalter und Entwicklungstyp an einer Stelle, für die Wachstumsseite und den
 * Vergleich. Festgelegtes und Beobachtetes geht vor, dann gilt Bayes-SITAR. Moore und
 * der angenommene Spättyp springen nur ein, wenn Bayes-SITAR Messungen fehlen.
 */
export function summarizeMaturity(
  analysis: GrowthAnalysis,
  bayes: BayesSitarResult | null,
): MaturitySummary {
  return { spurt: summarizeSpurt(analysis, bayes), type: summarizeType(analysis, bayes) };
}
