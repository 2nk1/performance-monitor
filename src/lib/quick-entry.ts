import type {
  GrowthMeasurementFormValues,
  GrowthProfileFormValues,
  PerformanceTestFormValues,
} from "@/lib/forms";
import { ageInYears } from "@/lib/growth/age";
import { predictKhamisRoche } from "@/lib/growth/khamis-roche";
import { mirwaldMaturityOffset } from "@/lib/growth/mirwald-sherar";

/**
 * Schnellerfassung beim Anlegen: Person, Wachstumsprofil, Messung und
 * Leistungstest in einem Formular. Die Felder bleiben Rohtexte, damit sie
 * während des Tippens live ausgewertet werden können; erst beim Speichern
 * wird daraus ein Plan, welche Datensätze angelegt werden.
 */
export const quickEntryFields = [
  "name",
  "birth",
  "sex",
  "measuredAt",
  "ageGroup",
  "height",
  "weight",
  "sittingHeight",
  "armSpan",
  "reachHeight",
  "jumpReach",
  "sprint",
  "ballControl",
  "motherHeight",
  "fatherHeight",
  "notes",
] as const;

export type QuickEntryField = (typeof quickEntryFields)[number];
export type QuickEntryValues = Record<QuickEntryField, string>;
export type QuickEntryKind = "athlete" | "reference";
export type QuickEntryErrors = Partial<Record<QuickEntryField, string>>;

/** Felder, die nach „Speichern & nächste:r“ stehen bleiben. */
const keptFields: QuickEntryField[] = ["measuredAt", "ageGroup"];

/** Nur für Athlet:innen; bei Referenzen werden diese Felder ignoriert. */
const athleteOnlyFields: QuickEntryField[] = [
  "birth",
  "sex",
  "height",
  "weight",
  "sittingHeight",
  "armSpan",
  "motherHeight",
  "fatherHeight",
];

export function emptyQuickEntry(measuredAt: string, ageGroup: string): QuickEntryValues {
  const values = Object.fromEntries(
    quickEntryFields.map((field) => [field, ""]),
  ) as QuickEntryValues;
  return { ...values, measuredAt, ageGroup };
}

export function nextQuickEntry(previous: QuickEntryValues): QuickEntryValues {
  const next = emptyQuickEntry("", "");
  for (const field of keptFields) {
    next[field] = previous[field];
  }
  return next;
}

/** Zahl mit Komma oder Punkt. Leer ergibt null, Unlesbares NaN. */
export function parseDecimal(raw: string): number | null {
  const value = raw.trim().replace(",", ".");
  if (value === "") {
    return null;
  }
  return /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : Number.NaN;
}

function isValidIsoDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

export type BirthInput =
  { ok: true; birthDate: string | null; birthYear: number | null } | { ok: false; error: string };

/**
 * Ein Feld für Geburtsdatum oder Jahrgang: „12.03.2011“ (auch „2011-03-12“)
 * ergibt Datum und Jahrgang, „2011“ nur den Jahrgang.
 */
export function parseBirthInput(raw: string): BirthInput {
  const value = raw.trim();
  if (value === "") {
    return { ok: true, birthDate: null, birthYear: null };
  }

  let year: number;
  let month: number | null = null;
  let day: number | null = null;

  const german = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);

  if (/^\d{4}$/.test(value)) {
    year = Number(value);
  } else if (german) {
    [day, month, year] = [Number(german[1]), Number(german[2]), Number(german[3])];
  } else if (iso) {
    [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  } else {
    return { ok: false, error: "TT.MM.JJJJ oder JJJJ" };
  }

  if (year < 1900 || year > 2100) {
    return { ok: false, error: "Jahr muss zwischen 1900 und 2100 liegen." };
  }

  if (month === null || day === null) {
    return { ok: true, birthDate: null, birthYear: year };
  }

  if (!isValidIsoDate(year, month, day)) {
    return { ok: false, error: "Kein gültiges Datum." };
  }

  const birthDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { ok: true, birthDate, birthYear: year };
}

export type QuickEntryPlan = {
  participant: {
    name: string;
    participantType: QuickEntryKind;
    birthDate: string | null;
    birthYear: number | null;
  };
  profile: GrowthProfileFormValues | null;
  measurement: GrowthMeasurementFormValues | null;
  test: (PerformanceTestFormValues & { notes: string | null }) | null;
};

export type QuickEntryResult =
  { ok: true; plan: QuickEntryPlan } | { ok: false; errors: QuickEntryErrors };

type NumberRule = { min?: number; max?: number; integer?: boolean };

/**
 * Prüft alle Felder und baut daraus, was gespeichert wird. Leere Blöcke werden
 * übersprungen; Fehler hängen am jeweiligen Feld, damit nichts halb angelegt wird.
 */
export function buildQuickEntryPlan(
  values: QuickEntryValues,
  kind: QuickEntryKind,
): QuickEntryResult {
  const errors: QuickEntryErrors = {};
  const isAthlete = kind === "athlete";

  const number = (field: QuickEntryField, rule: NumberRule = {}): number | null => {
    if (!isAthlete && athleteOnlyFields.includes(field)) {
      return null;
    }
    const value = parseDecimal(values[field]);
    if (value === null) {
      return null;
    }
    if (Number.isNaN(value)) {
      errors[field] = "Keine gültige Zahl.";
    } else if (rule.integer && !Number.isInteger(value)) {
      errors[field] = "Nur ganze Zahlen.";
    } else if (rule.min !== undefined && value < rule.min) {
      errors[field] = `Mindestens ${rule.min}.`;
    } else if (rule.max !== undefined && value > rule.max) {
      errors[field] = `Höchstens ${rule.max}.`;
    }
    return value;
  };

  const name = values.name.trim();
  if (name === "") {
    errors.name = "Name fehlt.";
  }

  const birth = isAthlete
    ? parseBirthInput(values.birth)
    : ({ ok: true, birthDate: null, birthYear: null } as const);
  if (!birth.ok) {
    errors.birth = birth.error;
  }

  const height = number("height", { min: 30, max: 250 });
  const weight = number("weight", { min: 0.5, max: 250 });
  const sittingHeight = number("sittingHeight", { min: 1 });
  const armSpan = number("armSpan", { min: 30 });
  const reachHeight = number("reachHeight", { min: 1 });
  const jumpReach = number("jumpReach", { min: 1 });
  const sprint = number("sprint", { min: 0.1 });
  const ballControl = number("ballControl", { min: 0, integer: true });
  const motherHeight = number("motherHeight", { min: 100, max: 230 });
  const fatherHeight = number("fatherHeight", { min: 100, max: 230 });

  const hasMeasurementValues = [weight, sittingHeight, armSpan].some((value) => value !== null);
  if (height === null && hasMeasurementValues) {
    errors.height = "Fehlt für die Messung.";
  }
  if (
    height !== null &&
    sittingHeight !== null &&
    !errors.sittingHeight &&
    sittingHeight >= height
  ) {
    errors.sittingHeight = "Muss kleiner als die Körpergröße sein.";
  }
  if (reachHeight !== null && jumpReach !== null && !errors.jumpReach && jumpReach < reachHeight) {
    errors.jumpReach = "Kleiner als Reichhöhe.";
  }

  const sex = isAthlete && (values.sex === "male" || values.sex === "female") ? values.sex : null;
  if (isAthlete && sex === null && (motherHeight !== null || fatherHeight !== null)) {
    errors.sex = "Für Elterngrößen nötig.";
  }

  const hasTest = [reachHeight, jumpReach, sprint, ballControl].some((value) => value !== null);
  const measuredAt = values.measuredAt.trim();
  if ((height !== null || hasTest) && !/^\d{4}-\d{2}-\d{2}$/.test(measuredAt)) {
    errors.measuredAt = "Datum fehlt.";
  }

  if (Object.keys(errors).length > 0 || !birth.ok) {
    return { ok: false, errors };
  }

  const notes = values.notes.trim() === "" ? null : values.notes.trim();
  const ageGroup = values.ageGroup.trim() === "" ? null : values.ageGroup.trim();

  return {
    ok: true,
    plan: {
      participant: {
        name,
        participantType: kind,
        birthDate: birth.birthDate,
        birthYear: birth.birthYear,
      },
      profile: sex
        ? { sex, motherHeight, fatherHeight, maturityOverride: null, maturityDelay: null }
        : null,
      measurement:
        height !== null ? { measuredAt, height, weight, sittingHeight, armSpan, notes } : null,
      test: hasTest
        ? { testDate: measuredAt, ageGroup, reachHeight, jumpReach, sprint, ballControl, notes }
        : null,
    },
  };
}

export type SaveStatusRow = { label: string; status: string; saved: boolean };

/** Kurzstatus je Datensatz für die Seitenleiste („✓“, „✓ 3/4“, „–“). Ignoriert Fehler. */
export function summarizeQuickEntry(
  values: QuickEntryValues,
  kind: QuickEntryKind,
): SaveStatusRow[] {
  const filled = (field: QuickEntryField) => values[field].trim() !== "";
  const testCount = (["reachHeight", "jumpReach", "sprint", "ballControl"] as const).filter(
    filled,
  ).length;
  const row = (label: string, saved: boolean, status = "✓") => ({
    label,
    saved,
    status: saved ? status : "–",
  });

  if (kind === "reference") {
    return [
      row("Referenz", filled("name")),
      row("Leistungstest", testCount > 0, `✓ ${testCount}/4`),
    ];
  }

  return [
    row("Athlet:in", filled("name")),
    row("Messung", filled("height")),
    row("Leistungstest", testCount > 0, `✓ ${testCount}/4`),
    row("Wachstumsprofil", values.sex === "male" || values.sex === "female"),
  ];
}

/** Erwartete Spannen; außerhalb wird der Wert als Warnung markiert, aber gespeichert. */
export const PLAUSIBLE_RANGES = {
  reachRatio: [1.25, 1.4],
  sittingRatio: [0.47, 0.57],
  jumpHeight: [10, 90],
} as const;

export type LiveValue = { value: number; warn: boolean } | null;

export type QuickEntryLive = {
  age: number | null;
  jumpHeight: LiveValue;
  legLength: number | null;
  sittingRatio: LiveValue;
  reachRatio: LiveValue;
  maturityOffset: number | null;
  ageAtPhv: number | null;
  khamisRoche: number | null;
  khamisRochePercent: number | null;
};

function valid(raw: string): number | null {
  const value = parseDecimal(raw);
  return value === null || Number.isNaN(value) || value <= 0 ? null : value;
}

function ranged(value: number | null, [min, max]: readonly [number, number]): LiveValue {
  return value === null ? null : { value, warn: value < min || value > max };
}

/** Live-Werte während der Eingabe; was nicht berechenbar ist, bleibt null. */
export function computeQuickEntryLive(
  values: QuickEntryValues,
  kind: QuickEntryKind,
): QuickEntryLive {
  const reach = valid(values.reachHeight);
  const jumpReach = valid(values.jumpReach);
  const jumpHeight = reach !== null && jumpReach !== null ? jumpReach - reach : null;

  const empty: QuickEntryLive = {
    age: null,
    jumpHeight: ranged(jumpHeight, PLAUSIBLE_RANGES.jumpHeight),
    legLength: null,
    sittingRatio: null,
    reachRatio: null,
    maturityOffset: null,
    ageAtPhv: null,
    khamisRoche: null,
    khamisRochePercent: null,
  };

  if (kind === "reference") {
    return empty;
  }

  const birth = parseBirthInput(values.birth);
  const measuredAt = values.measuredAt.trim();
  const age =
    birth.ok && birth.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(measuredAt)
      ? ageInYears(birth.birthDate, measuredAt)
      : null;

  const height = valid(values.height);
  const weight = valid(values.weight);
  const sitting = valid(values.sittingHeight);
  const mother = valid(values.motherHeight);
  const father = valid(values.fatherHeight);
  const sex = values.sex === "male" || values.sex === "female" ? values.sex : null;

  const legLength =
    height !== null && sitting !== null && sitting < height ? height - sitting : null;

  const maturityOffset =
    sex && age !== null && height !== null && sitting !== null && weight !== null && legLength
      ? mirwaldMaturityOffset({
          sex,
          age,
          heightCm: height,
          sittingHeightCm: sitting,
          weightKg: weight,
        })
      : null;

  const khamisRoche =
    sex && age !== null && height !== null && weight !== null && mother !== null && father !== null
      ? predictKhamisRoche({
          sex,
          age,
          heightCm: height,
          weightKg: weight,
          motherHeightCm: mother,
          fatherHeightCm: father,
        })
      : null;

  return {
    ...empty,
    age: age !== null && age > 0 ? age : null,
    legLength,
    sittingRatio: ranged(
      legLength !== null && height !== null && sitting !== null ? sitting / height : null,
      PLAUSIBLE_RANGES.sittingRatio,
    ),
    reachRatio: ranged(
      reach !== null && height !== null ? reach / height : null,
      PLAUSIBLE_RANGES.reachRatio,
    ),
    maturityOffset,
    ageAtPhv: maturityOffset !== null && age !== null ? age - maturityOffset : null,
    khamisRoche,
    khamisRochePercent:
      khamisRoche !== null && height !== null ? (height / khamisRoche) * 100 : null,
  };
}
