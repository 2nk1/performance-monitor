import { describe, expect, it } from "vitest";
import { layoutLegend, resolveCssVariables } from "@/lib/chart-export";

describe("resolveCssVariables", () => {
  const lookup = (name: string) => (name === "--color-foreground" ? " #f2ede0" : "");

  it("setzt den Farbwert ein", () => {
    expect(resolveCssVariables('<path fill="var(--color-foreground)"/>', lookup)).toBe(
      '<path fill="#f2ede0"/>',
    );
  });

  it("lässt unbekannte Variablen stehen", () => {
    expect(resolveCssVariables("var(--fehlt)", lookup)).toBe("var(--fehlt)");
  });
});

describe("layoutLegend", () => {
  it("bricht um, wenn der nächste Eintrag nicht mehr passt", () => {
    expect(layoutLegend([100, 100, 100], 230)).toEqual({
      positions: [
        { x: 0, row: 0 },
        { x: 120, row: 0 },
        { x: 0, row: 1 },
      ],
      rows: 2,
    });
  });

  it("lässt vor einem zu breiten ersten Eintrag keine Leerzeile", () => {
    expect(layoutLegend([500], 200)).toEqual({ positions: [{ x: 0, row: 0 }], rows: 1 });
  });

  it("braucht ohne Einträge keine Zeile", () => {
    expect(layoutLegend([], 200).rows).toBe(0);
  });
});
