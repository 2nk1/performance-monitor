import { supabase } from "@/lib/supabase/client";
import type {
  GrowthMeasurementFormValues,
  GrowthProfileFormValues,
  PerformanceTestFormValues,
} from "@/lib/forms";
import type { QuickEntryPlan } from "@/lib/quick-entry";

/**
 * Mit Geburtsdatum leitet die Datenbank den Jahrgang daraus ab, ohne Datum zählt
 * der übergebene Jahrgang.
 */
export async function createParticipant(input: {
  name: string;
  birthYear: number | null;
  birthDate: string | null;
  participantType: "athlete" | "reference";
}): Promise<string> {
  const { data, error } = await supabase
    .from("participants")
    .insert({
      name: input.name,
      ...(input.birthDate ? { birth_date: input.birthDate } : { birth_year: input.birthYear }),
      participant_type: input.participantType,
    })
    .select("id")
    .single();

  if (error) {
    throw new Error(`Athlet:in konnte nicht gespeichert werden: ${error.message}`);
  }

  return data.id;
}

export async function updateParticipant(
  participantId: string,
  input: {
    name: string;
    birthYear: number | null;
    birthDate: string | null;
    participantType: "athlete" | "reference";
    active: boolean;
  },
) {
  const { error } = await supabase
    .from("participants")
    .update({
      name: input.name,
      ...(input.birthDate ? { birth_date: input.birthDate } : { birth_year: input.birthYear }),
      participant_type: input.participantType,
      active: input.active,
    })
    .eq("id", participantId);

  if (error) {
    throw new Error(`Athlet:in konnte nicht geändert werden: ${error.message}`);
  }
}

export async function saveParticipantBirthDate(participantId: string, birthDate: string) {
  const { error } = await supabase
    .from("participants")
    .update({ birth_date: birthDate })
    .eq("id", participantId);

  if (error) {
    throw new Error(`Geburtsdatum konnte nicht gespeichert werden: ${error.message}`);
  }
}

export async function createPerformanceTest(
  participantId: string,
  input: {
    testDate: string;
    ageGroup: string | null;
    reachHeight: number | null;
    jumpReach: number | null;
    sprint: number | null;
    ballControl: number | null;
    notes?: string | null;
  },
) {
  const { error } = await supabase.from("performance_tests").insert({
    participant_id: participantId,
    test_date: input.testDate,
    age_group: input.ageGroup,
    reach_height_cm: input.reachHeight,
    jump_reach_cm: input.jumpReach,
    sprint_93639_seconds: input.sprint,
    ball_control_count: input.ballControl,
    notes: input.notes ?? null,
  });

  if (error) {
    throw new Error(`Leistungstest konnte nicht gespeichert werden: ${error.message}`);
  }
}

export async function updatePerformanceTest(
  participantId: string,
  testId: string,
  input: PerformanceTestFormValues,
) {
  const { error } = await supabase
    .from("performance_tests")
    .update({
      test_date: input.testDate,
      age_group: input.ageGroup,
      reach_height_cm: input.reachHeight,
      jump_reach_cm: input.jumpReach,
      sprint_93639_seconds: input.sprint,
      ball_control_count: input.ballControl,
    })
    .eq("id", testId)
    .eq("participant_id", participantId);

  if (error) {
    throw new Error(`Leistungstest konnte nicht geändert werden: ${error.message}`);
  }
}

export async function deletePerformanceTest(participantId: string, testId: string) {
  const { error } = await supabase
    .from("performance_tests")
    .delete()
    .eq("id", testId)
    .eq("participant_id", participantId);

  if (error) {
    throw new Error(`Leistungstest konnte nicht gelöscht werden: ${error.message}`);
  }
}

export async function saveGrowthProfile(participantId: string, input: GrowthProfileFormValues) {
  const { error } = await supabase.from("growth_profiles").upsert({
    participant_id: participantId,
    sex: input.sex,
    mother_height_cm: input.motherHeight,
    father_height_cm: input.fatherHeight,
    maturity_override: input.maturityOverride,
    maturity_delay_years: input.maturityDelay,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    throw new Error(`Wachstumsprofil konnte nicht gespeichert werden: ${error.message}`);
  }
}

export async function createGrowthMeasurement(
  participantId: string,
  input: GrowthMeasurementFormValues,
) {
  const { error } = await supabase.from("growth_measurements").insert({
    participant_id: participantId,
    measured_at: input.measuredAt,
    height_cm: input.height,
    weight_kg: input.weight,
    sitting_height_cm: input.sittingHeight,
    arm_span_cm: input.armSpan,
    notes: input.notes,
  });

  if (error) {
    throw new Error(`Wachstumsmessung konnte nicht gespeichert werden: ${error.message}`);
  }
}

export async function updateGrowthMeasurement(
  participantId: string,
  measurementId: string,
  input: GrowthMeasurementFormValues,
) {
  const { error } = await supabase
    .from("growth_measurements")
    .update({
      measured_at: input.measuredAt,
      height_cm: input.height,
      weight_kg: input.weight,
      sitting_height_cm: input.sittingHeight,
      arm_span_cm: input.armSpan,
      notes: input.notes,
    })
    .eq("id", measurementId)
    .eq("participant_id", participantId);

  if (error) {
    throw new Error(`Wachstumsmessung konnte nicht geändert werden: ${error.message}`);
  }
}

export async function deleteGrowthMeasurement(participantId: string, measurementId: string) {
  const { error } = await supabase
    .from("growth_measurements")
    .delete()
    .eq("id", measurementId)
    .eq("participant_id", participantId);

  if (error) {
    throw new Error(`Wachstumsmessung konnte nicht gelöscht werden: ${error.message}`);
  }
}

/**
 * Legt aus der Schnellerfassung Person, Wachstumsprofil, Messung und
 * Leistungstest an. Die Person zuerst; schlägt danach ein Teil fehl, bleibt
 * sie bestehen und die Fehler werden gesammelt zurückgegeben, damit beim
 * erneuten Speichern kein Duplikat entsteht.
 */
export async function createQuickEntry(
  plan: QuickEntryPlan,
): Promise<{ id: string; failures: string[] }> {
  const id = await createParticipant(plan.participant);
  const steps: (() => Promise<void>)[] = [];

  if (plan.profile) {
    const profile = plan.profile;
    steps.push(() => saveGrowthProfile(id, profile));
  }
  if (plan.measurement) {
    const measurement = plan.measurement;
    steps.push(() => createGrowthMeasurement(id, measurement));
  }
  if (plan.test) {
    const test = plan.test;
    steps.push(() => createPerformanceTest(id, test));
  }

  const results = await Promise.allSettled(steps.map((step) => step()));
  const failures = results.flatMap((result) =>
    result.status === "rejected"
      ? [result.reason instanceof Error ? result.reason.message : "Unbekannter Fehler."]
      : [],
  );

  return { id, failures };
}
