import { useRef } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  GrowthAnalysis,
  GrowthPoint,
  Prediction,
  PredictionModelId,
  TrajectoryModel,
} from "@/lib/growth/analysis";
import { SvgExportButton } from "@/components/svg-export-button";
import { buildChartSvg, downloadSvg, type LegendEntry } from "@/lib/chart-export";
import {
  measurementAxes,
  serializeChartView,
  targetHeightLabel,
  type ChartView,
} from "@/lib/growth/chart-view";
import type { BayesSitarResult } from "@/lib/growth/bayes-sitar";
import type { CurveKey } from "@/lib/growth/curve-visibility";
import { referenceCurve } from "@/lib/growth/percentiles";
import { KIGGS_MAX_AGE } from "@/lib/growth/reference/kiggs-height";
import { timingLabels } from "@/lib/growth/timing";
import type { MirwaldCurve } from "@/lib/growth/trajectory";
import type { GrowthSex } from "@/lib/types";
import { predictionColors } from "@/lib/growth/colors";
import { getSeriesColor } from "@/lib/series-colors";

const HEIGHT_COLOR = getSeriesColor(0);

type GrowthChartProps = {
  points: GrowthPoint[];
  predictions: Prediction[];
  modelTrajectories: GrowthAnalysis["modelTrajectories"];
  /** Verlauf zur Mirwald/Sherar-Zielgröße mit Band. */
  mirwaldCurve: MirwaldCurve | null;
  /** Bayes-SITAR-Verlauf mit 90-%-Band. */
  bayesCurve: BayesSitarResult["curve"] | null;
  sex: GrowthSex;
  visible: Set<CurveKey>;
  view: ChartView;
  onViewChange: (view: ChartView) => void;
};

const formatCm = (value: number) => `${value.toFixed(1).replace(".", ",")} cm`;

/** Ein Verlauf zu einer Zielgröße: dünne Linien und ein Band, alles in der Farbe der Kachel. */
type CurveSet = {
  id: PredictionModelId;
  label: string;
  color: string;
  ages: number[];
  lines: { name: string; heights: number[]; dotted: boolean }[];
  band: { kind: "error" | "types"; lo: number[]; hi: number[] } | null;
};

export function GrowthChart({
  points,
  predictions,
  modelTrajectories,
  mirwaldCurve,
  bayesCurve,
  sex,
  visible,
  view,
  onViewChange,
}: GrowthChartProps) {
  const chartRef = useRef<HTMLDivElement>(null);

  if (points.length === 0) {
    return (
      <div className="flex h-72 items-center justify-center rounded-xl border border-card-border bg-card text-sm text-foreground/60">
        Noch keine Messungen vorhanden.
      </div>
    );
  }

  const latest = points[points.length - 1];
  // Die Variante mit Entwicklungsalter folgt der Khamis-Roche-Kachel.
  const available = predictions.filter(
    (prediction): prediction is Prediction & { value: number } =>
      prediction.value !== null &&
      visible.has(prediction.id === "khamis-roche-adjusted" ? "khamis-roche" : prediction.id),
  );
  const labelOf = (id: PredictionModelId) =>
    predictions.find((prediction) => prediction.id === id)?.label ?? id;

  // Zu jeder aktiven Kachel gehört ihr Verlauf.
  const curveSets: CurveSet[] = [];

  for (const model of ["khamis-roche", "mid-parent"] as TrajectoryModel[]) {
    const trajectories = modelTrajectories[model];

    if (!visible.has(model) || !trajectories) continue;

    const known = trajectories.curves.find((curve) => curve.group === trajectories.activeGroup);
    const shown = known ? [known] : trajectories.curves;
    const spread = trajectories.curves.length > 1;

    curveSets.push({
      id: model,
      label: labelOf(model),
      color: predictionColors[model],
      ages: trajectories.ages,
      lines: shown.map((curve) => ({
        name: `Verlauf ${labelOf(model)}${known ? "" : ` (${timingLabels[curve.group]})`}`,
        heights: curve.heights,
        dotted: !known && curve.group !== "average",
      })),
      band: spread
        ? {
            kind: "types",
            lo: trajectories.ages.map((_, index) =>
              Math.min(...trajectories.curves.map((curve) => curve.heights[index])),
            ),
            hi: trajectories.ages.map((_, index) =>
              Math.max(...trajectories.curves.map((curve) => curve.heights[index])),
            ),
          }
        : null,
    });
  }

  if (visible.has("mirwald-sherar") && mirwaldCurve) {
    curveSets.push({
      id: "mirwald-sherar",
      label: labelOf("mirwald-sherar"),
      color: predictionColors["mirwald-sherar"],
      ages: mirwaldCurve.ages,
      lines: [{ name: "Verlauf Mirwald/Sherar", heights: mirwaldCurve.heights, dotted: false }],
      band: mirwaldCurve.band,
    });
  }

  if (visible.has("bayes-sitar") && bayesCurve) {
    curveSets.push({
      id: "bayes-sitar",
      label: labelOf("bayes-sitar"),
      color: predictionColors["bayes-sitar"],
      ages: bayesCurve.ages,
      lines: [{ name: "Verlauf Bayes-SITAR", heights: bayesCurve.heights, dotted: false }],
      band: { kind: "error", ...bayesCurve.band },
    });
  }

  const errorBandEnd = (id: PredictionModelId) =>
    curveSets.find((set) => set.id === id && set.band?.kind === "error")?.ages.at(-1) ?? null;

  const xMin = Math.floor(points[0].age) - 0.5;
  const xMax = Math.max(
    18.5,
    Math.ceil(latest.age) + 1,
    ...curveSets.map((set) => Math.ceil(set.ages.at(-1) ?? 0) + 0.5),
  );

  const reference = referenceCurve(sex, xMin, xMax);

  const yValues = [
    ...reference.flatMap((point) => [point.p3, point.p97]),
    ...points.map((point) => point.height_cm),
    ...points.flatMap((point) => (point.khamisRoche !== null ? [point.khamisRoche] : [])),
    ...curveSets.flatMap((set) => [
      ...set.lines.flatMap((line) => line.heights),
      ...(set.band?.lo ?? []),
      ...(set.band?.hi ?? []),
    ]),
    ...available.flatMap((prediction) => [
      prediction.value - (prediction.range ?? 0),
      prediction.value + (prediction.range ?? 0),
    ]),
  ];
  const yMin = Math.floor((Math.min(...yValues) - 5) / 10) * 10;
  const yMax = Math.ceil((Math.max(...yValues) + 3) / 10) * 10;
  const yTicks = Array.from({ length: (yMax - yMin) / 10 + 1 }, (_, i) => yMin + i * 10);

  type Row = {
    age: number;
    height?: number;
    khamisRoche?: number | null;
    /** KiGGS-Referenz: Bereich P3 bis P97 und Median. */
    band?: [number, number];
    median?: number;
    /** Fortgeschriebene Referenz nach 18 Jahren (keine KiGGS-Messdaten). */
    bandExt?: [number, number];
    medianExt?: number;
    /** Verläufe und ihre Bänder je Kachel, Schlüssel `c<Nr>l<Nr>` bzw. `c<Nr>b`. */
    [curveKey: string]: number | [number, number] | null | undefined;
  };

  const data: Row[] = points.map((point) => ({
    age: point.age,
    height: point.height_cm,
    khamisRoche: point.khamisRoche,
  }));

  curveSets.forEach((set, setIndex) => {
    set.ages.forEach((age, index) => {
      const row: Row = { age };

      set.lines.forEach((line, lineIndex) => {
        row[`c${setIndex}l${lineIndex}`] = line.heights[index];
      });

      if (set.band) {
        row[`c${setIndex}b`] = [set.band.lo[index], set.band.hi[index]];
      }

      data.push(row);
    });
  });

  // Bis 18 gemessene KiGGS-Werte, danach fortgeschrieben. Der Punkt bei 18
  // gehört zu beiden Abschnitten, damit das Band ohne Lücke weiterläuft.
  reference.forEach((point) => {
    const row: Row = { age: point.age };
    const band: [number, number] = [point.p3, point.p97];

    if (point.age <= KIGGS_MAX_AGE) {
      row.band = band;
      row.median = point.p50;
    }

    if (point.age >= KIGGS_MAX_AGE) {
      row.bandExt = band;
      row.medianExt = point.p50;
    }

    data.push(row);
  });
  data.sort((a, b) => a.age - b.age);
  // Der jüngste Wert ist der Startpunkt der Zielgröße-Linie. Erst ab zwei
  // Werten zeigt die Linie je Messung etwas Eigenes (wie sich die Prognose verändert).
  const hasKrHistory = points.filter((point) => point.khamisRoche !== null).length >= 2;

  const zoom = view === "measurements" ? measurementAxes(points) : null;
  const [viewXMin, viewXMax] = zoom?.x.domain ?? [xMin, xMax];
  const [viewYMin, viewYMax] = zoom?.y.domain ?? [yMin, yMax];
  const heightInView = (height: number) => height >= viewYMin && height <= viewYMax;
  const inView = (age: number, height: number) =>
    age >= viewXMin && age <= viewXMax && heightInView(height);

  // Die Legende nennt nur, was im gewählten Ausschnitt zu sehen ist.
  const curvesInView = curveSets.filter((set) =>
    set.lines.some((line) => line.heights.some((height, index) => inView(set.ages[index], height))),
  );
  const bandInView = (kind: "types" | "error") =>
    curveSets.some(
      ({ band, ages }) =>
        band?.kind === kind &&
        ages.some(
          (age, index) =>
            age >= viewXMin &&
            age <= viewXMax &&
            band.lo[index] <= viewYMax &&
            band.hi[index] >= viewYMin,
        ),
    );
  const legend: LegendEntry[] = [
    {
      id: "height",
      kind: "line",
      color: HEIGHT_COLOR,
      label: "Gemessene Größe",
      width: 2.5,
      dot: true,
    },
    {
      id: "kiggs",
      kind: "band",
      color: "var(--color-foreground)",
      label: "KiGGS P3 bis P97",
      opacity: 0.12,
    },
  ];

  if (
    hasKrHistory &&
    points.some((point) => point.khamisRoche !== null && inView(point.age, point.khamisRoche))
  ) {
    legend.push({
      id: "khamis-roche-history",
      kind: "line",
      color: predictionColors["khamis-roche"],
      label: "Khamis-Roche-Prognose je Messung",
      dash: "4 3",
      width: 1.5,
      dot: true,
    });
  }

  const targetEntry = (prediction: (typeof available)[number], label: string): LegendEntry => ({
    id: prediction.id,
    kind: "line",
    color: predictionColors[prediction.id],
    label,
    dash: "6 4",
    width: 2,
  });

  available
    .filter((prediction) => heightInView(prediction.value))
    .forEach((prediction) => legend.push(targetEntry(prediction, `Zielgröße ${prediction.label}`)));

  if (curvesInView.length > 0) {
    legend.push({
      id: "curve",
      kind: "line",
      color: "var(--color-foreground)",
      label: "Möglicher Verlauf",
      width: 1,
    });
  }

  if (bandInView("types")) {
    legend.push({
      id: "type-band",
      kind: "band",
      color: "var(--color-foreground)",
      label: "Band: je nach Entwicklungstyp",
      opacity: 0.25,
    });
  }

  if (bandInView("error")) {
    legend.push({
      id: "error-band",
      kind: "band",
      color: "var(--color-foreground)",
      label: "Band: Fehlerbereich",
      opacity: 0.25,
    });
  }

  const exportSvg = () => {
    const chart = chartRef.current?.querySelector("svg");
    // In der Datei fehlen die Kacheln: Die wichtigste Zielgröße steht groß im
    // Diagramm, weitere mit Wert in der Legende.
    // Mit gesetzter Entwicklungsverzögerung zählt wie in der Analyse die Zielgröße
    // mit Entwicklungsalter.
    const mainTarget =
      available.find((prediction) => prediction.id === "khamis-roche-adjusted") ?? available[0];
    const otherTargets = available.filter((prediction) => prediction !== mainTarget);
    const targets = otherTargets.map((prediction) =>
      targetEntry(prediction, targetHeightLabel(prediction.label, prediction.value)),
    );
    const targetIds = new Set(targets.map((entry) => entry.id));
    const exportLegend = [...legend.filter((entry) => !targetIds.has(entry.id)), ...targets];

    if (chart) {
      // Ohne Namen der Person: Die Datei wird leicht weitergegeben.
      downloadSvg(
        buildChartSvg(chart, {
          legend: exportLegend,
          headline: mainTarget
            ? {
                title: `Zielgröße ${formatCm(mainTarget.value)}`,
                detail: `${mainTarget.label}${mainTarget.range ? ` ± ${formatCm(mainTarget.range)}` : ""}`,
                color: predictionColors[mainTarget.id],
              }
            : null,
        }),
        `wachstumskurve-${serializeChartView(view) ?? "gesamt"}.svg`,
      );
    }
  };

  return (
    <div className="rounded-xl border border-card-border bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        <div
          role="group"
          aria-label="Ausschnitt der Wachstumskurve"
          className="flex rounded-lg border border-card-border p-0.5"
        >
          <ViewButton active={view === "all"} onClick={() => onViewChange("all")}>
            Gesamt
          </ViewButton>
          <ViewButton active={view === "measurements"} onClick={() => onViewChange("measurements")}>
            Messzeitraum
          </ViewButton>
        </div>
        <SvgExportButton onClick={exportSvg} description="Wachstumskurve als SVG herunterladen" />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-foreground/70">
        {legend.map((entry) => (
          <LegendItem key={entry.id} entry={entry} />
        ))}
      </div>

      <div ref={chartRef}>
        <ComposedChart
          responsive
          width="100%"
          height={380}
          data={data}
          margin={{ top: 10, right: 20, bottom: 10, left: 10 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-card-border)" />

          <XAxis
            type="number"
            dataKey="age"
            domain={[viewXMin, viewXMax]}
            ticks={zoom?.x.ticks}
            allowDataOverflow={zoom !== null}
            niceTicks={zoom ? "none" : "auto"}
            allowDecimals={false}
            tickCount={Math.min(15, Math.round(xMax - xMin) + 1)}
            tickFormatter={(value) => `${value}`.replace(".", ",")}
            tickLine={false}
            label={{ value: "Alter (Jahre)", position: "insideBottom", offset: -5 }}
          />
          <YAxis
            domain={[viewYMin, viewYMax]}
            ticks={zoom?.y.ticks ?? yTicks}
            allowDataOverflow={zoom !== null}
            niceTicks={zoom ? "none" : "auto"}
            tickLine={false}
            axisLine={false}
            width={60}
            unit=" cm"
          />

          <Area
            type="monotone"
            dataKey="band"
            stroke="none"
            fill="var(--color-foreground)"
            fillOpacity={0.07}
            connectNulls
            tooltipType="none"
            activeDot={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="median"
            stroke="var(--color-foreground)"
            strokeOpacity={0.3}
            strokeWidth={1}
            strokeDasharray="2 3"
            dot={false}
            activeDot={false}
            connectNulls
            tooltipType="none"
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="bandExt"
            stroke="none"
            fill="var(--color-foreground)"
            fillOpacity={0.035}
            connectNulls
            tooltipType="none"
            activeDot={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="medianExt"
            stroke="var(--color-foreground)"
            strokeOpacity={0.18}
            strokeWidth={1}
            strokeDasharray="2 3"
            dot={false}
            activeDot={false}
            connectNulls
            tooltipType="none"
            isAnimationActive={false}
          />

          {curveSets.map((set, setIndex) =>
            set.band ? (
              <Area
                key={`${set.id}-band`}
                type="monotone"
                dataKey={`c${setIndex}b`}
                stroke="none"
                fill={set.color}
                fillOpacity={0.14}
                connectNulls
                tooltipType="none"
                activeDot={false}
                isAnimationActive={false}
              />
            ) : null,
          )}

          {available.map((prediction) =>
            prediction.range ? (
              <ReferenceArea
                key={`${prediction.id}-area`}
                // Mit Verlaufsband öffnet sich der Fehlerbereich erst bis zum Ende der Kurve.
                x1={errorBandEnd(prediction.id) ?? latest.age}
                x2={xMax}
                y1={prediction.value - prediction.range}
                y2={prediction.value + prediction.range}
                fill={predictionColors[prediction.id]}
                fillOpacity={0.08}
                stroke="none"
                ifOverflow="hidden"
              />
            ) : null,
          )}

          {available.map((prediction) => (
            <ReferenceLine
              key={prediction.id}
              segment={[
                { x: latest.age, y: prediction.value },
                { x: xMax, y: prediction.value },
              ]}
              stroke={predictionColors[prediction.id]}
              strokeDasharray="6 4"
              strokeWidth={2}
              ifOverflow="hidden"
            />
          ))}

          <Tooltip
            labelFormatter={(value) => `Alter ${Number(value).toFixed(1).replace(".", ",")} J.`}
            formatter={(value, name) => [
              formatCm(Number(value)),
              name === "height"
                ? "Größe"
                : name === "khamisRoche"
                  ? "Khamis-Roche-Prognose"
                  : String(name),
            ]}
            contentStyle={{
              backgroundColor: "var(--color-header)",
              border: "none",
              borderRadius: 8,
              color: "#fff",
            }}
            labelStyle={{ color: "var(--color-sage)" }}
            itemStyle={{ color: "#fff" }}
          />

          {hasKrHistory ? (
            <Line
              type="linear"
              dataKey="khamisRoche"
              stroke={predictionColors["khamis-roche"]}
              strokeDasharray="4 3"
              strokeWidth={1.5}
              dot={{ r: 3, fill: predictionColors["khamis-roche"] }}
              connectNulls
              isAnimationActive={false}
            />
          ) : null}

          {curveSets.flatMap((set, setIndex) =>
            set.lines.map((line, lineIndex) => (
              <Line
                key={`${set.id}-${lineIndex}`}
                type="monotone"
                dataKey={`c${setIndex}l${lineIndex}`}
                name={line.name}
                stroke={set.color}
                strokeWidth={1}
                strokeDasharray={line.dotted ? "2 3" : undefined}
                dot={false}
                activeDot={false}
                connectNulls
                isAnimationActive={false}
              />
            )),
          )}

          <Line
            type="monotone"
            dataKey="height"
            connectNulls
            stroke={HEIGHT_COLOR}
            strokeWidth={2.5}
            dot={{ r: 4, fill: HEIGHT_COLOR }}
            activeDot={{ r: 6, fill: "var(--color-header)" }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </div>
    </div>
  );
}

function ViewButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-9 rounded-md px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
        active ? "bg-primary text-background" : "text-foreground/70 hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

/** Legendeneintrag, der Strich und Punkte genauso zeigt wie im Diagramm. */
function LegendItem({ entry }: { entry: LegendEntry }) {
  return (
    <span className="flex items-center gap-2">
      {entry.kind === "band" ? (
        <span
          className="inline-block h-3 w-5 rounded-sm"
          style={{ background: entry.color, opacity: entry.opacity }}
        />
      ) : (
        <svg width="22" height="8" aria-hidden>
          <line
            x1="0"
            y1="4"
            x2="22"
            y2="4"
            stroke={entry.color}
            strokeWidth={entry.width}
            strokeDasharray={entry.dash}
          />
          {entry.dot ? (
            <>
              <circle cx="3" cy="4" r="2.5" fill={entry.color} />
              <circle cx="19" cy="4" r="2.5" fill={entry.color} />
            </>
          ) : null}
        </svg>
      )}
      {entry.label}
    </span>
  );
}
