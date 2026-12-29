/** Legendeneintrag, den HTML-Legende und SVG-Export gemeinsam nutzen. */
export type LegendEntry = { id: string; label: string; color: string } & (
  | {
      kind: "line";
      width: number;
      /** Strichmuster wie `strokeDasharray` der Linie im Diagramm. */
      dash?: string;
      /** Punkte auf der Linie, wie bei Werten je Messung. */
      dot?: boolean;
    }
  | { kind: "band"; opacity: number }
);

/** Hervorgehobener Text oben links im Diagramm; dort ist bei Wachstumskurven Platz. */
export type ChartHeadline = { title: string; detail: string; color: string };

/** Tabelle unter dem Diagramm, die App und SVG-Export gemeinsam nutzen. */
export type ChartTable = {
  /** Überschriften, zuerst die Namensspalte. */
  columns: string[];
  rows: {
    id: string;
    name: string;
    /** Kurzer Zusatz hinter dem Namen. */
    tag?: string;
    color: string;
    dash?: string;
    values: string[];
    /** Erklärung zum hervorgehobenen Wert, nur als Tooltip in der App. */
    hint?: string;
  }[];
  /** Index des hervorgehobenen Werts in `values`. */
  strongValue: number;
};

type ChartSvgParts = {
  legend: LegendEntry[];
  headline?: ChartHeadline | null;
  table?: ChartTable;
};

const SVG_NS = "http://www.w3.org/2000/svg";
const PADDING = 20;
const FONT_SIZE = 14;
const ROW_HEIGHT = 24;
const ITEM_GAP = 20;
const TABLE_ROW_HEIGHT = 32;
/** Breite von Symbol und Abstand vor dem Text. */
const SYMBOL_SPACE = 30;

/**
 * Helle Farben für die Datei: Das dunkle App-Theme wirkt außerhalb der App,
 * etwa in Dokumenten oder gedruckt, fehl am Platz.
 */
const EXPORT_COLORS: Record<string, string> = {
  "--color-card": "#ffffff",
  "--color-foreground": "#1f1b14",
  "--color-card-border": "#d8d3c7",
};

/** Farbe einer CSS-Variable in der Datei; ohne helle Entsprechung gilt der Wert der App. */
export function exportColor(name: string, appColor: (name: string) => string): string {
  return EXPORT_COLORS[name] ?? appColor(name);
}

/** Ersetzt `var(--name)` durch den Wert. Unbekannte Variablen bleiben stehen. */
export function resolveCssVariables(markup: string, lookup: (name: string) => string): string {
  return markup.replace(
    /var\(\s*(--[\w-]+)\s*\)/g,
    (match, name: string) => lookup(name).trim() || match,
  );
}

/** Verteilt Einträge auf Zeilen; ein zu breiter Eintrag bekommt eine eigene Zeile. */
export function layoutLegend(
  itemWidths: number[],
  maxWidth: number,
): { positions: { x: number; row: number }[]; rows: number } {
  let x = 0;
  let row = 0;

  const positions = itemWidths.map((width) => {
    if (x > 0 && x + width > maxWidth) {
      x = 0;
      row += 1;
    }

    const position = { x, row };
    x += width + ITEM_GAP;
    return position;
  });

  return { positions, rows: itemWidths.length > 0 ? row + 1 : 0 };
}

function svgElement(name: string, attributes: Record<string, string | number>) {
  const element = document.createElementNS(SVG_NS, name);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
  return element;
}

function legendSymbol(entry: LegendEntry): SVGElement[] {
  if (entry.kind === "band") {
    return [
      svgElement("rect", {
        y: -6,
        width: 20,
        height: 12,
        rx: 2,
        fill: entry.color,
        "fill-opacity": entry.opacity,
      }),
    ];
  }

  return [
    svgElement("line", {
      x2: 22,
      stroke: entry.color,
      "stroke-width": entry.width,
      ...(entry.dash ? { "stroke-dasharray": entry.dash } : {}),
    }),
    ...(entry.dot
      ? [3, 19].map((cx) => svgElement("circle", { cx, r: 2.5, fill: entry.color }))
      : []),
  ];
}

function headlineText(chart: SVGSVGElement, headline: ChartHeadline): SVGElement[] {
  const plot = chart.querySelector<SVGGElement>(".recharts-cartesian-grid")?.getBBox();
  const x = (plot?.x ?? 0) + 10;
  const y = plot?.y ?? 0;

  return [
    { content: headline.title, offset: 22, size: 17, weight: 600, fill: headline.color },
    {
      content: headline.detail,
      offset: 39,
      size: 12,
      weight: 400,
      fill: "var(--color-foreground)",
    },
  ].map(({ content, offset, size, weight, fill }) => {
    const text = svgElement("text", {
      x,
      y: y + offset,
      "font-size": size,
      "font-weight": weight,
      fill,
      // Heller Rand, damit Gitter und Kurven den Text nicht durchschneiden.
      stroke: "var(--color-card)",
      "stroke-width": 4,
      "stroke-linejoin": "round",
      "paint-order": "stroke",
    });
    text.textContent = content;
    return text;
  });
}

/** Spaltenbreiten: Zahlen so schmal wie möglich, der Rest gehört den Namen. */
function tableWidths(table: ChartTable, measure: (text: string) => number): number[] {
  return table.columns.map((column, index) => {
    const cells = table.rows.map((row) =>
      index === 0
        ? SYMBOL_SPACE + measure(row.name) + (row.tag ? ITEM_GAP / 2 + measure(row.tag) : 0)
        : ITEM_GAP + measure(row.values[index - 1]) * 1.1,
    );
    return Math.max(measure(column) + (index === 0 ? 0 : ITEM_GAP), ...cells);
  });
}

function tableElement(
  table: ChartTable,
  widths: number[],
  totalWidth: number,
  measure: (text: string) => number,
): SVGElement {
  const group = svgElement("g", { "font-size": FONT_SIZE, fill: "var(--color-foreground)" });
  const text = (content: string, attributes: Record<string, string | number>) => {
    const element = svgElement("text", attributes);
    element.textContent = content;
    group.append(element);
  };
  // Zahlenspalten stehen rechtsbündig am rechten Rand.
  const rightEdge = (index: number) =>
    totalWidth - widths.slice(index + 1).reduce((sum, width) => sum + width, 0);
  const baseline = (row: number) => (row + 0.5) * TABLE_ROW_HEIGHT + FONT_SIZE * 0.35;

  table.columns.forEach((column, index) =>
    text(column, {
      x: index === 0 ? 0 : rightEdge(index),
      y: baseline(0),
      "fill-opacity": 0.6,
      "text-anchor": index === 0 ? "start" : "end",
    }),
  );

  table.rows.forEach((row, rowIndex) => {
    const top = (rowIndex + 1) * TABLE_ROW_HEIGHT;
    const y = baseline(rowIndex + 1);

    group.append(
      svgElement("line", {
        x2: totalWidth,
        y1: top,
        y2: top,
        stroke: "var(--color-card-border)",
      }),
      svgElement("line", {
        x2: 22,
        y1: top + TABLE_ROW_HEIGHT / 2,
        y2: top + TABLE_ROW_HEIGHT / 2,
        stroke: row.color,
        "stroke-width": 2.5,
        ...(row.dash ? { "stroke-dasharray": row.dash } : {}),
      }),
    );
    text(row.name, { x: SYMBOL_SPACE, y });

    if (row.tag) {
      text(row.tag, {
        x: SYMBOL_SPACE + measure(row.name) + ITEM_GAP / 2,
        y,
        "font-size": FONT_SIZE - 2,
        "fill-opacity": 0.6,
      });
    }

    row.values.forEach((value, index) =>
      text(value, {
        x: rightEdge(index + 1),
        y,
        "text-anchor": "end",
        "font-weight": index === table.strongValue ? 600 : 400,
      }),
    );
  });

  return group;
}

/**
 * Baut aus dem angezeigten Diagramm eine eigenständige SVG-Datei: mit Legende,
 * Tabelle und weißem Hintergrund, und mit festen Farben statt der CSS-Variablen der App.
 */
export function buildChartSvg(
  chart: SVGSVGElement,
  { legend, headline, table }: ChartSvgParts,
): string {
  const style = getComputedStyle(chart);
  const { width: chartWidth, height: chartHeight } = chart.getBoundingClientRect();
  const context = document.createElement("canvas").getContext("2d");

  if (context) {
    context.font = `${FONT_SIZE}px ${style.fontFamily}`;
  }

  const measure = (text: string) => context?.measureText(text).width ?? text.length * 8;
  const legendWidths = legend.map(({ label }) => SYMBOL_SPACE + measure(label));
  const columnWidths = table ? tableWidths(table, measure) : [];
  // Am Handy können Legende oder Tabelle breiter sein als das Diagramm.
  const contentWidth = Math.max(
    chartWidth,
    ...legendWidths,
    columnWidths.reduce((sum, width) => sum + width, 0),
  );
  const layout = layoutLegend(legendWidths, contentWidth);
  const legendHeight = layout.rows * ROW_HEIGHT;
  const width = Math.ceil(contentWidth + 2 * PADDING);
  const tableHeight = table ? (table.rows.length + 1) * TABLE_ROW_HEIGHT : 0;
  const height = Math.ceil(chartHeight + legendHeight + tableHeight + 2 * PADDING);

  const root = svgElement("svg", {
    width,
    height,
    viewBox: `0 0 ${width} ${height}`,
    color: "var(--color-foreground)",
    "font-family": style.fontFamily,
    "font-size": style.fontSize,
  });
  root.append(svgElement("rect", { width, height, fill: "var(--color-card)" }));

  legend.forEach((entry, index) => {
    const { x, row } = layout.positions[index];
    const group = svgElement("g", {
      transform: `translate(${PADDING + x} ${PADDING + row * ROW_HEIGHT + ROW_HEIGHT / 2})`,
    });
    const text = svgElement("text", {
      x: SYMBOL_SPACE,
      y: FONT_SIZE * 0.35,
      "font-size": FONT_SIZE,
      fill: "var(--color-foreground)",
      "fill-opacity": 0.7,
    });
    text.textContent = entry.label;
    group.append(...legendSymbol(entry), text);
    root.append(group);
  });

  const copy = chart.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute("style");
  copy.removeAttribute("class");
  copy.setAttribute("x", String(PADDING));
  copy.setAttribute("y", String(PADDING + legendHeight));
  copy.setAttribute("width", String(chartWidth));
  copy.setAttribute("height", String(chartHeight));
  // Reste eines offenen Tooltips gehören nicht in die Datei.
  copy
    .querySelectorAll(".recharts-active-dot, .recharts-tooltip-cursor")
    .forEach((element) => element.remove());
  if (headline) {
    copy.append(...headlineText(chart, headline));
  }
  root.append(copy);

  if (table) {
    const element = tableElement(table, columnWidths, contentWidth, measure);
    element.setAttribute(
      "transform",
      `translate(${PADDING} ${PADDING + legendHeight + chartHeight})`,
    );
    root.append(element);
  }

  return resolveCssVariables(new XMLSerializer().serializeToString(root), (name) =>
    exportColor(name, (variable) => style.getPropertyValue(variable)),
  );
}

export function downloadSvg(markup: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Safari liest die URL erst nach dem Klick, deshalb nicht sofort freigeben.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
