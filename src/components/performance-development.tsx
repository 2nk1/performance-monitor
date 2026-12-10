import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { BirthYearMultiSelect } from "@/components/birth-year-multi-select";
import { DevelopmentChart } from "@/components/development-chart";
import { fetchHeightMeasurements, queryKeys } from "@/lib/data";
import { buildDevelopmentData, type DevelopmentCriterion } from "@/lib/development";
import { getAvailableBirthYears } from "@/lib/ranking";
import type { ComparisonTest, DevelopmentMetric } from "@/lib/types";

type PerformanceDevelopmentProps = {
  tests: ComparisonTest[];
};

const developmentMetricOptions: { value: DevelopmentMetric; label: string }[] = [
  { value: "reach_height", label: "Reichhöhe im Stand" },
  { value: "jump_reach", label: "Reichhöhe im Sprung" },
  { value: "jump_height", label: "Sprung absolut" },
  { value: "sprint_93639", label: "9-3-6-3-9" },
  { value: "ball_control", label: "Ballkontrolle" },
];

export function PerformanceDevelopment({ tests }: PerformanceDevelopmentProps) {
  const [birthYears, setBirthYears] = useState<number[]>([]);
  const [metric, setMetric] = useState<DevelopmentCriterion>("jump_height");
  const [showReferences, setShowReferences] = useState(true);

  const availableBirthYears = useMemo(() => getAvailableBirthYears(tests), [tests]);

  // Größenmessungen erst laden, wenn die Körpergröße gewählt ist.
  const heights = useQuery({
    queryKey: queryKeys.heightMeasurements,
    queryFn: fetchHeightMeasurements,
    enabled: metric === "body_height",
  });

  const { points, series, athleteCount } = useMemo(
    () =>
      buildDevelopmentData(tests, {
        metric,
        birthYears,
        showReferences,
        heightMeasurements: heights.data,
      }),
    [tests, metric, birthYears, showReferences, heights.data],
  );

  const heightsLoading = metric === "body_height" && heights.isPending;

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-card-border bg-card p-5">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <BirthYearMultiSelect
            availableYears={availableBirthYears}
            selectedYears={birthYears}
            onChange={setBirthYears}
          />

          <div>
            <label className="mb-1 block text-sm font-medium">Messgröße</label>
            <select
              value={metric}
              onChange={(event) => setMetric(event.target.value as DevelopmentCriterion)}
              className="h-10 w-full rounded-lg border border-card-border px-3"
            >
              <optgroup label="Leistung">
                {developmentMetricOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Wachstum">
                <option value="body_height">Körpergröße</option>
              </optgroup>
            </select>
          </div>

          <div>
            <span aria-hidden="true" className="mb-1 hidden text-sm font-medium xl:block">
              &nbsp;
            </span>
            <label className="flex h-10 items-center gap-2">
              <input
                type="checkbox"
                checked={showReferences}
                onChange={(event) => setShowReferences(event.target.checked)}
              />
              <span className="text-sm font-medium">Referenzen anzeigen</span>
            </label>
          </div>
        </div>
      </section>

      {heights.isError && metric === "body_height" ? (
        <p className="text-sm text-red-400">{heights.error.message}</p>
      ) : heightsLoading ? (
        <p className="text-sm text-foreground/60">Lade Größenmessungen...</p>
      ) : (
        <DevelopmentChart
          metric={metric}
          points={points}
          series={series}
          athleteCount={athleteCount}
        />
      )}
    </div>
  );
}
