import { useQuery } from "@tanstack/react-query";
import { useDeferredValue, useEffect, useMemo, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BirthYearMultiSelect } from "@/components/birth-year-multi-select";
import {
  applyAthleteListFilter,
  collectBirthYears,
  countByType,
  defaultAthleteListFilter,
  filterAndSortParticipants,
  isFilterActive,
  parseAthleteListFilter,
  type AthleteListFilter,
  type AthleteListSort,
  type ParticipantTypeFilter,
} from "@/lib/athlete-list";
import { fetchDashboardStats, fetchParticipants, queryKeys } from "@/lib/data";

const typeOptions: { value: ParticipantTypeFilter; label: string }[] = [
  { value: "all", label: "Alle" },
  { value: "athlete", label: "Athlet:innen" },
  { value: "reference", label: "Referenzen" },
];

const sortOptions: { value: AthleteListSort; label: string }[] = [
  { value: "name", label: "Name (A–Z)" },
  { value: "birth_year_desc", label: "Jahrgang (jüngste zuerst)" },
  { value: "birth_year_asc", label: "Jahrgang (älteste zuerst)" },
];

export function AthletesPage() {
  const {
    data: participants,
    isPending,
    isError,
    error,
  } = useQuery({
    queryKey: queryKeys.participants,
    queryFn: fetchParticipants,
  });

  const { data: stats, isPending: statsPending } = useQuery({
    queryKey: queryKeys.dashboard,
    queryFn: fetchDashboardStats,
  });

  const [searchParams, setSearchParams] = useSearchParams();
  const filter = useMemo(() => parseAthleteListFilter(searchParams), [searchParams]);
  const deferredFilter = useDeferredValue(filter);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const all = useMemo(() => participants ?? [], [participants]);
  const availableBirthYears = useMemo(() => collectBirthYears(all), [all]);
  const typeCounts = useMemo(() => countByType(all), [all]);
  const visible = useMemo(
    () => filterAndSortParticipants(all, deferredFilter),
    [all, deferredFilter],
  );
  const filterActive = isFilterActive(filter);

  function updateFilter(patch: Partial<AthleteListFilter>) {
    setSearchParams((params) => applyAthleteListFilter(params, { ...filter, ...patch }), {
      replace: true,
    });
  }

  function resetFilter() {
    updateFilter({ ...defaultAthleteListFilter, sort: filter.sort });
    searchInputRef.current?.focus();
  }

  function toggleBirthYearSort() {
    updateFilter({
      sort: filter.sort === "birth_year_desc" ? "birth_year_asc" : "birth_year_desc",
    });
  }

  // „/“ fokussiert die Suche, sofern nicht gerade in ein Feld getippt wird.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if (event.key === "/" && !isTyping) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <header className="mb-8">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-3xl font-semibold tracking-tight">Athlet:innen</h1>
          <Link
            to="/athletes/new"
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover"
          >
            Athlet:in hinzufügen
          </Link>
        </div>
      </header>

      <section className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Athlet:innen"
          value={statsPending ? "..." : String(stats?.participants ?? "-")}
        />
        <StatCard
          title="Leistungstests"
          value={statsPending ? "..." : String(stats?.tests ?? "-")}
        />
        <StatCard
          title="Jahrgänge"
          value={statsPending ? "..." : String(stats?.yearCount ?? "-")}
        />
        <StatCard
          title="Referenzen"
          value={statsPending ? "..." : String(stats?.references ?? "-")}
        />
      </section>

      {isError ? <p className="mb-4 text-sm text-red-400">{error.message}</p> : null}

      <section className="mb-4 space-y-4 rounded-xl border border-card-border bg-card p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="flex-1">
            <label htmlFor="athlete-search" className="mb-1 block text-sm font-medium">
              Suche
            </label>
            <div className="relative">
              <input
                ref={searchInputRef}
                id="athlete-search"
                type="search"
                value={filter.query}
                onChange={(event) => updateFilter({ query: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && filter.query) {
                    event.preventDefault();
                    updateFilter({ query: "" });
                  }
                }}
                placeholder="Name oder Jahrgang, z. B. „Müller 2011“"
                autoComplete="off"
                className="w-full rounded-lg border border-card-border bg-transparent px-3 py-2 pr-10"
              />
              <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border border-card-border px-1.5 text-xs text-foreground/50 sm:block">
                /
              </kbd>
            </div>
          </div>

          <div>
            <span className="mb-1 block text-sm font-medium">Typ</span>
            <div
              role="radiogroup"
              aria-label="Typ"
              className="inline-flex rounded-lg border border-card-border p-0.5"
            >
              {typeOptions.map((option) => {
                const isSelected = filter.type === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => updateFilter({ type: option.value })}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap ${
                      isSelected
                        ? "bg-primary text-white"
                        : "text-foreground/70 hover:text-foreground"
                    }`}
                  >
                    {option.label}
                    <span
                      className={`ml-1.5 text-xs ${isSelected ? "text-white/80" : "text-foreground/40"}`}
                    >
                      {isPending ? "" : typeCounts[option.value]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="athlete-sort" className="mb-1 block text-sm font-medium">
              Sortierung
            </label>
            <select
              id="athlete-sort"
              value={filter.sort}
              onChange={(event) => updateFilter({ sort: event.target.value as AthleteListSort })}
              className="w-full rounded-lg border border-card-border bg-card px-3 py-2 lg:w-auto"
            >
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filter.type !== "reference" ? (
          <BirthYearMultiSelect
            availableYears={availableBirthYears}
            selectedYears={filter.birthYears}
            onChange={(birthYears) => updateFilter({ birthYears })}
          />
        ) : null}
      </section>

      <div className="mb-2 flex items-center justify-between px-1 text-sm text-foreground/60">
        <span aria-live="polite">
          {isPending
            ? ""
            : filterActive
              ? `${visible.length} von ${all.length} angezeigt`
              : `${all.length} Einträge`}
        </span>
        {filterActive ? (
          <button
            type="button"
            onClick={resetFilter}
            className="font-medium text-foreground/60 hover:text-foreground"
          >
            Filter zurücksetzen
          </button>
        ) : null}
      </div>

      <div className="overflow-hidden rounded-xl border border-card-border bg-card">
        <div className="grid grid-cols-[1fr_100px] border-b border-card-border px-5 py-3 text-sm font-medium text-foreground/60 sm:grid-cols-[1fr_140px_140px]">
          <SortHeader
            label="Name"
            active={filter.sort === "name"}
            direction="asc"
            onClick={() => updateFilter({ sort: "name" })}
          />
          <SortHeader
            label="Jahrgang"
            active={filter.sort !== "name"}
            direction={filter.sort === "birth_year_asc" ? "asc" : "desc"}
            onClick={toggleBirthYearSort}
          />
          <span className="hidden sm:block">Typ</span>
        </div>

        {isPending ? (
          <div className="px-5 py-10 text-center text-sm text-foreground/60">
            Lade Athlet:innen...
          </div>
        ) : all.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-foreground/60">
            Noch keine Athlet:innen vorhanden.
          </div>
        ) : visible.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-foreground/60">
            <p>Keine Treffer für diese Filter.</p>
            <button
              type="button"
              onClick={resetFilter}
              className="mt-3 font-medium text-primary hover:underline"
            >
              Filter zurücksetzen
            </button>
          </div>
        ) : (
          <ul>
            {visible.map((participant) => (
              <li key={participant.id} className="border-b border-card-border/50 last:border-b-0">
                <Link
                  to={`/athletes/${participant.id}`}
                  className="grid grid-cols-[1fr_100px] px-5 py-3 text-sm hover:bg-card-border/30 focus-visible:bg-card-border/30 focus-visible:outline-none sm:grid-cols-[1fr_140px_140px]"
                >
                  <span className="truncate font-medium">{participant.name}</span>
                  <span className="text-foreground/70">{participant.birth_year ?? "-"}</span>
                  <span className="hidden text-foreground/70 sm:block">
                    {participant.participant_type === "reference" ? "Referenz" : "Athlet:in"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

type SortHeaderProps = {
  label: string;
  active: boolean;
  direction: "asc" | "desc";
  onClick: () => void;
};

function SortHeader({ label, active, direction, onClick }: SortHeaderProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex items-center gap-1 text-left hover:text-foreground ${active ? "text-foreground" : ""}`}
    >
      {label}
      <span aria-hidden className={active ? "" : "invisible"}>
        {direction === "asc" ? "▲" : "▼"}
      </span>
    </button>
  );
}

type StatCardProps = {
  title: string;
  value: string;
};

function StatCard({ title, value }: StatCardProps) {
  return (
    <div className="rounded-xl border border-card-border bg-card p-5">
      <p className="text-sm text-foreground/60">{title}</p>
      <p className="mt-2 text-3xl font-semibold">{value}</p>
    </div>
  );
}
