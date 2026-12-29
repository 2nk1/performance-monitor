import type { ChartTable } from "@/lib/chart-export";

/** Zielgrößen unter dem Vergleichsdiagramm, zugleich dessen Legende. */
export function GrowthTargetTable({ table }: { table: ChartTable }) {
  return (
    <table className="mt-4 w-full text-sm">
      <thead>
        <tr className="text-xs text-foreground/60">
          {table.columns.map((column, index) => (
            <th
              key={column}
              scope="col"
              className={`py-2 font-normal ${index === 0 ? "text-left" : "pl-3 text-right"}`}
            >
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row) => (
          <tr key={row.id} className="border-t border-card-border">
            <th scope="row" className="py-2.5 text-left font-normal">
              <span className="flex items-center gap-2">
                <svg width="18" height="10" aria-hidden className="shrink-0">
                  <line
                    x2="18"
                    y1="5"
                    y2="5"
                    stroke={row.color}
                    strokeWidth={2.5}
                    strokeDasharray={row.dash}
                  />
                </svg>
                <span className="min-w-0 break-words">
                  {row.name}
                  {row.tag ? (
                    <span className="ml-2 text-xs text-foreground/60">{row.tag}</span>
                  ) : null}
                </span>
              </span>
            </th>
            {row.values.map((value, index) => (
              <td
                key={table.columns[index + 1]}
                className={`py-2.5 pl-3 text-right whitespace-nowrap tabular-nums ${
                  index === table.strongValue ? "font-semibold" : ""
                }`}
                title={index === table.strongValue ? row.hint : undefined}
              >
                {value}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
