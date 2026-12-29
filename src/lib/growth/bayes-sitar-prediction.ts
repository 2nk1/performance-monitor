import { midParentTargetHeight, type GrowthPoint, type Prediction } from "@/lib/growth/analysis";
import {
  bayesSitarMissing,
  predictBayesSitar,
  type BayesSitarResult,
} from "@/lib/growth/bayes-sitar";
import type { GrowthProfile } from "@/lib/types";

/**
 * Bayes-SITAR für die Wachstumsseite: Kachel und Verlauf. Bewusst nicht Teil von
 * `buildGrowthAnalysis`, weil die Rechnung aufwendiger ist und der Vergleich
 * mehrerer Personen sie nicht braucht. Nutzt nur Messungen und Elterngröße, ein im
 * Profil festgelegter Entwicklungstyp fließt nicht ein.
 */
export function buildBayesSitarPrediction(
  profile: GrowthProfile,
  points: GrowthPoint[],
): { prediction: Prediction; result: BayesSitarResult | null } {
  const { sex, mother_height_cm, father_height_cm } = profile;
  const result = predictBayesSitar({
    sex,
    samples: points,
    midParentCm:
      mother_height_cm !== null && father_height_cm !== null
        ? midParentTargetHeight(sex, mother_height_cm, father_height_cm)
        : null,
  });

  return {
    result,
    prediction: {
      id: "bayes-sitar",
      label: "Bayes-SITAR",
      description: null,
      value: result?.adultHeight.median ?? null,
      range: result ? (result.adultHeight.high - result.adultHeight.low) / 2 : null,
      basisDate: null,
      basisLabel: null,
      missing: result ? [] : bayesSitarMissing(points),
    },
  };
}
