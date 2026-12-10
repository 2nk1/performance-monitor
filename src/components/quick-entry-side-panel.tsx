import type { LiveValue, QuickEntryLive, SaveStatusRow } from "@/lib/quick-entry";

const number = (value: number, digits: number) =>
  value.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits });

function signed(value: number, digits: number) {
  return `${value < 0 ? "−" : "+"}${number(Math.abs(value), digits)}`;
}

export function SaveStatusCard({ rows }: { rows: SaveStatusRow[] }) {
  return (
    <section className="rounded-xl border border-card-border bg-card p-5">
      <h2 className="mb-2 text-base font-semibold">Wird angelegt</h2>
      <dl>
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex justify-between gap-3 border-b border-card-border py-2 text-sm last:border-b-0"
          >
            <dt className="text-foreground/60">{row.label}</dt>
            <dd className={row.saved ? "text-green-400" : "text-foreground/50"}>{row.status}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

type LiveRow = { label: string; value: string | null; warn?: boolean };

function fromLive(live: LiveValue, format: (value: number) => string) {
  return live ? { value: format(live.value), warn: live.warn } : { value: null };
}

export function LiveValuesCard({ live }: { live: QuickEntryLive }) {
  const rows: LiveRow[] = [
    { label: "Sprunghöhe", ...fromLive(live.jumpHeight, (v) => `${number(v, 1)} cm`) },
    {
      label: "Beinlänge",
      value: live.legLength === null ? null : `${number(live.legLength, 1)} cm`,
    },
    { label: "Sitzhöhe / Größe", ...fromLive(live.sittingRatio, (v) => `${number(v * 100, 1)} %`) },
    { label: "Reichhöhe / Größe", ...fromLive(live.reachRatio, (v) => number(v, 2)) },
    {
      label: "Maturity Offset (Mirwald)",
      value: live.maturityOffset === null ? null : `${signed(live.maturityOffset, 1)} J`,
    },
    { label: "APHV", value: live.ageAtPhv === null ? null : `${number(live.ageAtPhv, 1)} J` },
    {
      label: "Khamis-Roche Endgröße",
      value:
        live.khamisRoche === null || live.khamisRochePercent === null
          ? null
          : `${number(live.khamisRoche, 0)} cm · ${number(live.khamisRochePercent, 0)} %`,
    },
  ];

  return (
    <section className="rounded-xl border border-card-border bg-card p-5">
      <h2 className="mb-2 text-base font-semibold">Live</h2>
      <dl>
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex justify-between gap-3 border-b border-card-border py-2 text-sm last:border-b-0"
          >
            <dt className="text-foreground/60">{row.label}</dt>
            <dd
              className={
                row.value === null
                  ? "text-foreground/40"
                  : row.warn
                    ? "text-amber-400"
                    : "text-foreground"
              }
            >
              {row.value ?? "–"}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
