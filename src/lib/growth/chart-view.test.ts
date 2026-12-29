import { describe, expect, it } from "vitest";
import {
  measurementAxes,
  parseChartView,
  serializeChartView,
  targetHeightLabel,
} from "@/lib/growth/chart-view";

describe("Ausschnitt in der URL", () => {
  it("zeigt ohne oder mit unbekanntem Parameter alles", () => {
    expect(parseChartView(null)).toBe("all");
    expect(parseChartView("quatsch")).toBe("all");
    expect(serializeChartView("all")).toBeNull();
  });

  it("liest den Messzeitraum wieder ein", () => {
    expect(parseChartView(serializeChartView("measurements"))).toBe("measurements");
  });
});

describe("targetHeightLabel", () => {
  it("nennt den Wert der Zielgröße", () => {
    expect(targetHeightLabel("Khamis-Roche", 182.94)).toBe("Zielgröße Khamis-Roche: 182,9 cm");
  });
});

describe("measurementAxes", () => {
  it("rahmt die Messungen mit halben Jahren und runden Zentimetern", () => {
    const { x, y } = measurementAxes([
      { age: 11.2, height_cm: 143.2 },
      { age: 14.1, height_cm: 166.9 },
    ]);

    expect(x.domain).toEqual([11, 14.5]);
    expect(x.ticks).toEqual([11, 11.5, 12, 12.5, 13, 13.5, 14, 14.5]);
    expect(y.domain).toEqual([140, 170]);
    expect(y.ticks).toEqual([140, 145, 150, 155, 160, 165, 170]);
  });

  it("nimmt bei langen Messreihen ganze Jahre", () => {
    const { x } = measurementAxes([
      { age: 6.3, height_cm: 118 },
      { age: 15.2, height_cm: 175 },
    ]);

    expect(x.ticks.every(Number.isInteger)).toBe(true);
    expect(x.domain).toEqual([6, 16]);
  });

  it("hat auch bei einer einzelnen Messung eine Ausdehnung", () => {
    const { x, y } = measurementAxes([{ age: 12, height_cm: 150 }]);

    expect(x.domain).toEqual([11.5, 12.5]);
    expect(y.domain).toEqual([148, 152]);
  });
});
