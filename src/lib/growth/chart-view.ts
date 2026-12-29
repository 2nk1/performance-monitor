/** Ausschnitt der Wachstumskurve: alles inklusive Prognose oder nur der gemessene Bereich. */
export type ChartView = "all" | "measurements";

/** Query-Parameter, in dem der Ausschnitt in der URL steht. */
export const VIEW_PARAM = "ansicht";

const MEASUREMENTS_VALUE = "messzeitraum";

export function parseChartView(param: string | null): ChartView {
  return param === MEASUREMENTS_VALUE ? "measurements" : "all";
}

/** Parameterwert; null für den Standard, damit die URL kurz bleibt. */
export function serializeChartView(view: ChartView): string | null {
  return view === "measurements" ? MEASUREMENTS_VALUE : null;
}

/**
 * Beschriftung einer Zielgröße im Export. Der Wert steht dabei, weil in der Datei
 * die Kacheln der App fehlen und die Linie außerhalb des Ausschnitts liegen kann.
 */
export function targetHeightLabel(label: string, height: number): string {
  const value = height.toFixed(1).replace(".", ",");
  return `Zielgröße ${label}: ${value} cm`;
}

export type AxisRange = { domain: [number, number]; ticks: number[] };

/** Achse, die alle Werte mit Rand enthält und auf vollen Schritten beginnt und endet. */
function paddedAxis(values: number[], padding: number, steps: number[], maxSteps: number) {
  const low = Math.min(...values) - padding;
  const high = Math.max(...values) + padding;
  const step = steps.find((size) => (high - low) / size <= maxSteps) ?? steps[steps.length - 1];
  const first = Math.floor(low / step);
  const last = Math.ceil(high / step);
  const ticks = Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step);

  return { domain: [first * step, last * step], ticks } satisfies {
    domain: [number, number];
    ticks: number[];
  };
}

/**
 * Achsen für den Messzeitraum. Die Höhe richtet sich nur nach den Messwerten:
 * Mit Referenzband oder Zielgröße bliebe die Kurve fast so flach wie im Ganzen.
 */
export function measurementAxes(points: { age: number; height_cm: number }[]): {
  x: AxisRange;
  y: AxisRange;
} {
  return {
    x: paddedAxis(
      points.map((point) => point.age),
      0.15,
      [0.5, 1, 2],
      9,
    ),
    y: paddedAxis(
      points.map((point) => point.height_cm),
      2,
      [1, 2, 5, 10, 20],
      8,
    ),
  };
}
