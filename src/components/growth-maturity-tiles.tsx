import type { ReactNode } from "react";
import type { GrowthAnalysis } from "@/lib/growth/analysis";
import type { BayesSitarResult } from "@/lib/growth/bayes-sitar";
import type { MaturitySummary } from "@/lib/growth/maturity-summary";
import { PHV_TIMING_THRESHOLDS } from "@/lib/growth/timing";
import type { GrowthMaturity, GrowthSex } from "@/lib/types";

const formatNumber = (value: number) => value.toFixed(1).replace(".", ",").replace("-", "−");
const formatShare = (share: number) => `${Math.round(share * 100)} %`;

/** Kurzform, die Kachel heißt schon "Entwicklungstyp". */
const typeLabels: Record<GrowthMaturity, string> = {
  early: "Früh",
  average: "Normal",
  late: "Spät",
};

type GrowthMaturityTilesProps = {
  summary: MaturitySummary;
  analysis: GrowthAnalysis;
  bayes: BayesSitarResult | null;
  sex: GrowthSex;
};

/** Zeile "Entwicklung": Wachstumsschub, Entwicklungstyp und Wachstumsrate. */
export function GrowthMaturityTiles({ summary, analysis, bayes, sex }: GrowthMaturityTilesProps) {
  const { spurt, type } = summary;

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Tile
        label="Wachstumsschub"
        value={spurt ? `${formatNumber(spurt.age)} J.` : "Noch offen"}
        detail={spurtDetail(spurt)}
        tooltip={spurtTooltip(spurt, bayes)}
      />
      <Tile
        label="Entwicklungstyp"
        value={type.timing ? typeLabels[type.timing] : "Noch offen"}
        detail={typeDetail(type)}
        tooltip={typeTooltip(type, bayes, sex)}
      />
      <Tile
        label="Wachstumsrate"
        value={
          analysis.growthVelocity === null
            ? "Noch offen"
            : `${formatNumber(analysis.growthVelocity)} cm/Jahr`
        }
        detail={
          analysis.growthVelocity === null
            ? "zweite Messung nach 6 Monaten"
            : analysis.velocitySource.kind === "reach"
              ? "aus Reichhöhe"
              : null
        }
        tooltip="Zwischen den letzten beiden Messungen mit etwa einem halben Jahr Abstand, aufs Jahr hochgerechnet."
      />
    </div>
  );
}

function Tile({
  label,
  value,
  detail,
  tooltip,
}: {
  label: string;
  value: string;
  detail: ReactNode;
  tooltip: string;
}) {
  return (
    <div className="rounded-xl border border-card-border bg-card p-5" title={tooltip}>
      <p className="text-sm text-foreground/60">{label}</p>
      <p className="mt-2 text-xl font-semibold break-words">{value}</p>
      {detail ? <p className="mt-1 text-sm text-foreground/60">{detail}</p> : null}
    </div>
  );
}

function spurtDetail(spurt: MaturitySummary["spurt"]): string | null {
  switch (spurt?.source) {
    case "observed":
      return "beobachtet";
    case "bayes-sitar":
      return `${formatShare(spurt.certainty ?? 0)} sicher`;
    case "moore":
      return "grob geschätzt (Moore)";
    default:
      return null;
  }
}

function spurtTooltip(spurt: MaturitySummary["spurt"], bayes: BayesSitarResult | null): string {
  if (spurt?.source === "observed") {
    return "Gipfel der gemessenen Wachstumsrate.";
  }

  if (spurt?.source === "bayes-sitar" && bayes) {
    const { phvAge, measurementCount, usesParents } = bayes;
    return `Bayes-SITAR aus ${measurementCount} Messungen ab 7 Jahren, ${usesParents ? "mit" : "ohne"} Elterngröße. Zu ${formatShare(bayes.phvCertainty)} liegt der Schub höchstens ein halbes Jahr vor oder nach ${formatNumber(phvAge.median)} J., zu 90 % zwischen ${formatNumber(phvAge.low)} und ${formatNumber(phvAge.high)} J. Vor dem Schub unsicher und bei Spätentwicklern oft zu früh.`;
  }

  return spurt
    ? "Für Bayes-SITAR fehlen Messungen. Moore ist vor der Pubertät unsicher und bei Spätentwicklern zu früh."
    : "Für eine Schätzung fehlen Messungen.";
}

function typeDetail(type: MaturitySummary["type"]): string | null {
  switch (type.source) {
    case "manual":
      return "festgelegt";
    case "observed":
      return "beobachtet";
    case "presumed":
      return "angenommen";
    case "bayes-sitar":
      return type.timing ? `${formatShare(type.certainty ?? 0)} sicher` : "kein Typ über 60 %";
    default:
      return null;
  }
}

function typeTooltip(
  type: MaturitySummary["type"],
  bayes: BayesSitarResult | null,
  sex: GrowthSex,
): string {
  const { early, late } = PHV_TIMING_THRESHOLDS[sex];

  switch (type.source) {
    case "manual":
      return "Im Profil festgelegt, überschreibt die Automatik.";
    case "observed":
      return "Aus dem beobachteten Gipfel der Wachstumsrate.";
    case "presumed":
      return `Älter als die Spät-Grenze (${formatNumber(late)} J.) und noch kein Schub sichtbar. Ein sehr flacher Schub könnte im Messrauschen untergehen.`;
    case "bayes-sitar":
      return bayes
        ? `Bayes-SITAR: früh ${formatShare(bayes.timing.early)}, normal ${formatShare(bayes.timing.average)}, spät ${formatShare(bayes.timing.late)}. Früh heißt Schub vor ${formatNumber(early)} J., spät nach ${formatNumber(late)} J. Vor dem Schub werden Spätentwickler oft noch als normal eingestuft.`
        : "";
    default:
      return "Für eine Einstufung fehlen Messungen.";
  }
}
