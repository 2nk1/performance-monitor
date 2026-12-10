import { useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { LiveValuesCard, SaveStatusCard } from "@/components/quick-entry-side-panel";
import { ageGroupOrder, defaultAgeGroup } from "@/lib/constants";
import { queryKeys } from "@/lib/data";
import { createQuickEntry } from "@/lib/mutations";
import {
  buildQuickEntryPlan,
  computeQuickEntryLive,
  emptyQuickEntry,
  nextQuickEntry,
  summarizeQuickEntry,
  type QuickEntryErrors,
  type QuickEntryField,
  type QuickEntryKind,
  type QuickEntryValues,
} from "@/lib/quick-entry";
import { useMutationWithError } from "@/lib/use-mutation-with-error";

type SaveMode = "next" | "open";
type CreatedEntry = { id: string; name: string };

const inputClass = "w-full min-w-0 bg-transparent px-3 py-2 outline-none";
const boxClass = "flex items-center rounded-lg border focus-within:border-primary";

function today(): string {
  return new Date().toLocaleDateString("sv-SE");
}

export function NewAthletePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const nameRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const [kind, setKind] = useState<QuickEntryKind>("athlete");
  const [values, setValues] = useState<QuickEntryValues>(() =>
    emptyQuickEntry(today(), defaultAgeGroup),
  );
  const [errors, setErrors] = useState<QuickEntryErrors>({});
  const [created, setCreated] = useState<CreatedEntry[]>([]);
  const [partialFailure, setPartialFailure] = useState<{
    entry: CreatedEntry;
    failures: string[];
  } | null>(null);

  const isAthlete = kind === "athlete";
  const live = useMemo(() => computeQuickEntryLive(values, kind), [values, kind]);
  const statusRows = useMemo(() => summarizeQuickEntry(values, kind), [values, kind]);

  const { mutation, errorMessage } = useMutationWithError({
    mutationFn: async ({ mode }: { mode: SaveMode }) => {
      const result = buildQuickEntryPlan(values, kind);
      if (!result.ok) {
        setErrors(result.errors);
        throw new Error("Bitte die markierten Felder prüfen.");
      }
      const saved = await createQuickEntry(result.plan);
      return { ...saved, name: result.plan.participant.name, mode };
    },
    onSuccess: async ({ id, name, failures, mode }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.participants }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard }),
        queryClient.invalidateQueries({ queryKey: queryKeys.comparison }),
        queryClient.invalidateQueries({ queryKey: queryKeys.growthComparison }),
      ]);

      const entry = { id, name };
      setCreated((previous) => [...previous, entry]);

      if (mode === "open" && failures.length === 0) {
        navigate(`/athletes/${id}`);
        return;
      }

      // Die Person existiert bereits: Formular trotzdem leeren, sonst legt ein
      // zweiter Klick sie doppelt an. Fehlende Teile werden im Profil nachgetragen.
      setPartialFailure(failures.length > 0 ? { entry, failures } : null);
      setValues((previous) => nextQuickEntry(previous));
      setErrors({});
      nameRef.current?.focus();
    },
    errorFallback: "Speichern fehlgeschlagen.",
  });

  function update(field: QuickEntryField, value: string) {
    setValues((previous) => ({ ...previous, [field]: value }));
    if (errors[field]) {
      setErrors((previous) => ({ ...previous, [field]: undefined }));
    }
  }

  function save(mode: SaveMode) {
    setPartialFailure(null);
    mutation.mutate({ mode });
  }

  const field = (id: QuickEntryField) => ({
    id,
    value: values[id],
    error: errors[id],
    onChange: (value: string) => update(id, value),
  });

  // Referenzen haben keine Anthropometrie, daher verschiebt sich die Nummer des Tests.
  const testBlock = isAthlete ? 4 : 3;

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link to="/athletes" className="text-sm text-foreground/60 hover:text-foreground">
            ← Athlet:innen
          </Link>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Athlet:in anlegen</h1>
        </div>

        <div className="flex flex-col items-end gap-2">
          <div
            role="radiogroup"
            aria-label="Typ"
            className="inline-flex rounded-lg border border-card-border bg-card p-0.5"
          >
            {(
              [
                ["athlete", "Athlet:in"],
                ["reference", "Referenz"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={kind === value}
                onClick={() => setKind(value)}
                className={`rounded-md px-4 py-1.5 text-sm font-medium ${
                  kind === value
                    ? "bg-primary text-white"
                    : "text-foreground/70 hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {created.length > 0 ? (
            <p className="text-xs text-foreground/60">
              In dieser Sitzung angelegt: {created.length} ·{" "}
              {created.map((entry, index) => (
                <span key={entry.id}>
                  {index > 0 ? ", " : null}
                  <Link
                    to={`/athletes/${entry.id}`}
                    className="hover:text-foreground hover:underline"
                  >
                    {entry.name}
                  </Link>
                </span>
              ))}
            </p>
          ) : null}
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <form
          ref={formRef}
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            save("next");
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              formRef.current?.requestSubmit();
            }
          }}
        >
          <Block title={"1 · Person"}>
            <TextField
              {...field("name")}
              label="Name"
              inputRef={nameRef}
              autoFocus
              className="sm:col-span-2"
            />
            {isAthlete ? (
              <>
                <TextField
                  {...field("birth")}
                  label="Geburtsdatum / Jahr"
                  optional
                  placeholder="TT.MM.JJJJ"
                />
                <SelectField {...field("sex")} label="Geschlecht" optional>
                  <option value="">–</option>
                  <option value="male">männlich</option>
                  <option value="female">weiblich</option>
                </SelectField>
                <TextField
                  {...field("motherHeight")}
                  label="Größe Mutter"
                  optional
                  unit="cm"
                  decimal
                />
                <TextField
                  {...field("fatherHeight")}
                  label="Größe Vater"
                  optional
                  unit="cm"
                  decimal
                />
              </>
            ) : null}
          </Block>

          <Block title={"2 · Messtag"}>
            <TextField {...field("measuredAt")} label="Datum" type="date" />
            <SelectField {...field("ageGroup")} label="Altersklasse" optional>
              <option value="">Keine Angabe</option>
              {ageGroupOrder.map((group) => (
                <option key={group} value={group}>
                  {group}
                </option>
              ))}
            </SelectField>
            {isAthlete ? (
              <div className="flex flex-col justify-end">
                <span className="mb-1 block text-sm font-medium">Alter</span>
                <div className="rounded-lg border border-dashed border-card-border px-3 py-2 text-foreground/70">
                  {live.age === null
                    ? "–"
                    : `${live.age.toLocaleString("de-DE", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })} J`}
                </div>
              </div>
            ) : null}
          </Block>

          {isAthlete ? (
            <Block title={"3 · Anthropometrie"}>
              <TextField {...field("height")} label="Körpergröße" optional unit="cm" decimal />
              <TextField {...field("weight")} label="Gewicht" optional unit="kg" decimal />
              <TextField {...field("sittingHeight")} label="Sitzhöhe" optional unit="cm" decimal />
              <TextField {...field("armSpan")} label="Armspannweite" optional unit="cm" decimal />
            </Block>
          ) : null}

          <Block title={`${testBlock} · Leistungstest`}>
            <TextField {...field("reachHeight")} label="Reichhöhe" optional unit="cm" decimal />
            <TextField {...field("jumpReach")} label="Sprungreichhöhe" optional unit="cm" decimal />
            <TextField {...field("sprint")} label="9-3-6-3-9" optional unit="s" decimal />
            <TextField
              {...field("ballControl")}
              label="Ballkontrolle"
              optional
              unit="Anz."
              numeric
            />
          </Block>

          <section className="rounded-xl border border-card-border bg-card p-5">
            <label htmlFor="notes" className="mb-1 block text-sm font-medium">
              Notizen <span className="font-normal text-foreground/60">(optional)</span>
            </label>
            <textarea
              id="notes"
              rows={2}
              value={values.notes}
              onChange={(event) => update("notes", event.target.value)}
              className="w-full rounded-lg border border-card-border bg-transparent px-3 py-2"
            />
          </section>
        </form>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-6">
          <SaveStatusCard rows={statusRows} />
          {isAthlete ? <LiveValuesCard live={live} /> : null}

          {errorMessage ? <p className="text-sm text-red-400">{errorMessage}</p> : null}
          {partialFailure ? (
            <div className="rounded-lg border border-red-800/50 p-3 text-sm text-red-400">
              <Link to={`/athletes/${partialFailure.entry.id}`} className="font-medium underline">
                {partialFailure.entry.name}
              </Link>{" "}
              wurde angelegt, aber:
              <ul className="mt-1 list-disc pl-5">
                {partialFailure.failures.map((failure) => (
                  <li key={failure}>{failure}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={mutation.isPending}
              onClick={() => formRef.current?.requestSubmit()}
              className="rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-primary-hover disabled:opacity-60"
            >
              {mutation.isPending ? "Speichert..." : "Speichern & nächste:r"}
              <span className="ml-2 text-xs font-normal opacity-80">⌘↵</span>
            </button>
            <button
              type="button"
              disabled={mutation.isPending}
              onClick={() => save("open")}
              className="rounded-lg border border-card-border px-4 py-2.5 text-sm font-medium hover:bg-sage/20 disabled:opacity-60"
            >
              Speichern & Profil öffnen
            </button>
            <Link
              to="/athletes"
              className="rounded-lg border border-card-border px-4 py-2.5 text-center text-sm font-medium hover:bg-sage/20"
            >
              Abbrechen
            </Link>
          </div>
        </aside>
      </div>
    </>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-card-border bg-card p-5">
      <h2 className="mb-4 text-base font-semibold">{title}</h2>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-4">{children}</div>
    </section>
  );
}

type FieldProps = {
  id: QuickEntryField;
  label: string;
  value: string;
  error?: string;
  onChange: (value: string) => void;
  optional?: boolean;
  className?: string;
};

function FieldShell({
  id,
  label,
  error,
  optional,
  className,
  children,
}: Omit<FieldProps, "value" | "onChange"> & { children: ReactNode }) {
  return (
    <div className={`flex flex-col justify-end ${className ?? ""}`}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
        {error ? (
          <span id={`${id}-error`} className="font-normal text-red-400">
            {" "}
            · {error}
          </span>
        ) : optional ? (
          <span className="font-normal text-foreground/60"> (optional)</span>
        ) : null}
      </label>
      {children}
    </div>
  );
}

function TextField({
  unit,
  decimal,
  numeric,
  type = "text",
  placeholder,
  autoFocus,
  inputRef,
  ...props
}: FieldProps & {
  unit?: string;
  decimal?: boolean;
  numeric?: boolean;
  type?: "text" | "date";
  placeholder?: string;
  autoFocus?: boolean;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const { id, value, error, onChange } = props;

  return (
    <FieldShell {...props}>
      <div className={`${boxClass} ${error ? "border-red-400" : "border-card-border"}`}>
        <input
          ref={inputRef}
          id={id}
          name={id}
          type={type}
          value={value}
          autoFocus={autoFocus}
          autoComplete="off"
          placeholder={placeholder}
          inputMode={decimal ? "decimal" : numeric ? "numeric" : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.value)}
          className={inputClass}
        />
        {unit ? <span className="pr-3 text-sm text-foreground/60">{unit}</span> : null}
      </div>
    </FieldShell>
  );
}

function SelectField({ children, ...props }: FieldProps & { children: ReactNode }) {
  const { id, value, error, onChange } = props;

  return (
    <FieldShell {...props}>
      <select
        id={id}
        name={id}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
        className={`w-full rounded-lg border bg-card px-3 py-2 ${
          error ? "border-red-400" : "border-card-border"
        }`}
      >
        {children}
      </select>
    </FieldShell>
  );
}
