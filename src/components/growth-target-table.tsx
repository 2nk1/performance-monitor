import type { ChartTable } from "@/lib/chart-export";

/** Zielgrößen unter dem Vergleichsdiagramm, zugleich dessen Legende. */
export function GrowthTargetTable({ table }: { table: ChartTable }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full text-[13px] sm:text-sm">
        <thead>
          <tr className="text-[11px] text-foreground/60 sm:text-xs">
            {table.columns.map((column, index) => (
              <th
                key={column}
                scope="col"
                className={`py-2 font-normal ${index === 0 ? "text-left" : "pl-2 text-right sm:pl-3"}`}
              >
                {/* Umbruch nach dem Schrägstrich, sonst wird die Spalte am Handy zu breit. */}
                {column.replace("/", "/\u200b")}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.id} className="border-t border-card-border">
              <th scope="row" className="py-2.5 text-left font-normal">
                <span className="flex items-center gap-1.5 sm:gap-2">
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
                      <span className="block text-xs text-foreground/60 sm:ml-2 sm:inline">
                        {row.tag}
                      </span>
                    ) : null}
                  </span>
                </span>
              </th>
              {row.values.map((value, index) => (
                <td
                  key={table.columns[index + 1]}
                  className={`py-2.5 pl-2 text-right sm:pl-3 whitespace-nowrap tabular-nums ${
                    index === row.strongValue ? "font-semibold" : ""
                  }`}
                >
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
