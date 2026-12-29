import type { MirwaldCurve } from "@/lib/growth/trajectory";
import { PHV_TIMING_THRESHOLDS } from "@/lib/growth/timing";
import type { GrowthMaturity, GrowthSex } from "@/lib/types";

/**
 * Bayes-SITAR: Ein gemeinsamer Wachstumsverlauf wird je Kind in drei Größen
 * angepasst (Cole et al. 2010, hier mit logarithmiertem Alter und Körpergröße):
 *
 *   ln Größe(t) = α + ln h(t0 · exp((ln(t / t0) − β) · e^γ))
 *
 * α: insgesamt größer/kleiner, β: Schub früher/später, γ: Tempo der Pubertät.
 *
 * Die Rechnung nutzt alle Messungen und die Elterngröße. β und γ laufen über ein
 * Gitter, α ist bei festem β und γ normalverteilt und wird exakt berechnet. Das
 * Ergebnis ist daher ohne Zufallszahlen immer gleich.
 *
 * h ist eine Preece-Baines-Kurve. Ihre Parameter und die Streuungen von α und β
 * sind so gewählt, dass die Bevölkerung im Modell ab 7 Jahren die KiGGS-Werte P3,
 * P50 und P97 ergibt (`scripts/fit-bayes-sitar.py`). KiGGS ist eine Quer-
 * schnittserhebung, die Kurve ist also abgeleitet und kein gemessener Längsschnitt.
 */
type Population = {
  /** Preece-Baines 1: Endgröße, Größe bei θ, zwei Raten, θ. */
  curve: { h1: number; hTheta: number; s0: number; s1: number; theta: number };
  /** Alter, um das β und γ zentriert sind. */
  t0: number;
  sdAlpha: number;
  sdBeta: number;
  /** Korrelation von α und β. */
  rho: number;
};

export const BAYES_SITAR_POPULATION: Record<GrowthSex, Population> = {
  male: {
    curve: { h1: 178.98, hTheta: 166.883, s0: 0.11466, s1: 1.28362, theta: 14.01 },
    t0: 13.8,
    sdAlpha: 0.03777,
    sdBeta: 0.06637,
    rho: 0.0895,
  },
  female: {
    curve: { h1: 165.593, hTheta: 155.474, s0: 0.1426, s1: 1.26208, theta: 12.171 },
    t0: 11.8,
    sdAlpha: 0.03978,
    sdBeta: 0.08205,
    rho: 0.3214,
  },
};

/** Streuung des Tempos γ. Aus KiGGS nicht bestimmbar, daher fest angenommen. */
const SD_GAMMA = 0.13;

/** Je später der Schub, desto flacher fällt er im Mittel aus. Ebenfalls fest angenommen. */
const RHO_BETA_GAMMA = -0.4;

/** Streuung der Endgröße um die Elterngröße (Tanner) in cm. */
const PARENT_SD_CM = 5;

/** Messfehler, relativ zur Größe (ca. 0,5 cm). */
const NOISE = 0.003;

/**
 * Abweichung echter Verläufe von der Modellkurve (ca. 1,5 cm), die über Jahre
 * anhält. Ohne sie wären die Bereiche bei vielen Messungen viel zu schmal.
 */
const MISFIT = 0.009;
const MISFIT_YEARS = 3;

/** Messungen davor sagen wenig über die Pubertät, die Kurve gilt erst ab 7 Jahren. */
export const BAYES_SITAR_MIN_AGE = 7;
export const BAYES_SITAR_MIN_MEASUREMENTS = 3;
export const BAYES_SITAR_MIN_SPAN_YEARS = 1;

/** In diesem Alter gilt das Wachstum als abgeschlossen. */
const ADULT_AGE = 21;

const BETA_LIMIT = 0.34;
const BETA_STEPS = 91;
const GAMMA_LIMIT = 0.45;
const GAMMA_STEPS = 24;

/** Knoten mit weniger als diesem Anteil am besten Knoten ändern das Ergebnis nicht. */
const NEGLIGIBLE_WEIGHT = 1e-4;

/** Fenster um das geschätzte Schubalter (± ein halbes Jahr), auf das sich `phvCertainty` bezieht. */
export const PHV_WINDOW_YEARS = 0.5;

export type Interval = { median: number; low: number; high: number };

export type BayesSitarResult = {
  /** Endgröße in cm mit 90-%-Bereich. */
  adultHeight: Interval;
  /** Alter beim Wachstumsschub mit 90-%-Bereich. */
  phvAge: Interval;
  /** Wahrscheinlichkeit, dass der Schub höchstens `PHV_WINDOW_YEARS` vom Median entfernt liegt. */
  phvCertainty: number;
  /** Wahrscheinlichkeit je Entwicklungstyp, Summe 1. */
  timing: Record<GrowthMaturity, number>;
  /** Verlauf ab der letzten Messung mit 90-%-Band. */
  curve: Pick<MirwaldCurve, "ages" | "heights"> & { band: { lo: number[]; hi: number[] } };
  measurementCount: number;
  usesParents: boolean;
};

function logCurve({ curve }: Population, age: number): number {
  const { h1, hTheta, s0, s1, theta } = curve;
  const x = age - theta;

  return Math.log(h1 - (2 * (h1 - hTheta)) / (Math.exp(s0 * x) + Math.exp(s1 * x)));
}

/** Alter auf der gemeinsamen Kurve, das einem Kind mit β und γ im Alter `age` entspricht. */
const curveAge = (t0: number, age: number, beta: number, gamma: number) =>
  t0 * Math.exp((Math.log(age / t0) - beta) * Math.exp(gamma));

const grid = (limit: number, steps: number) =>
  Array.from({ length: steps }, (_, i) => -limit + (2 * limit * i) / (steps - 1));

const peakAgeCache = new Map<GrowthSex, number[]>();

/** Schubalter bei β = 0 je Gitterwert von γ; β verschiebt es um den Faktor e^β. */
function peakAges(sex: GrowthSex, gammas: number[]): number[] {
  const cached = peakAgeCache.get(sex);
  if (cached) return cached;

  const population = BAYES_SITAR_POPULATION[sex];
  const { t0 } = population;
  const step = 0.02;
  const ages = gammas.map((gamma) => {
    const heightAt = (age: number) => Math.exp(logCurve(population, curveAge(t0, age, 0, gamma)));
    let best = { age: t0, gain: -Infinity };

    for (let age = t0 - 3; age <= t0 + 3; age += step) {
      const gain = heightAt(age + step / 2) - heightAt(age - step / 2);
      if (gain > best.gain) best = { age, gain };
    }

    return best.age;
  });
  peakAgeCache.set(sex, ages);

  return ages;
}

/** Inverse einer symmetrischen, positiv definiten Matrix (Gauß-Jordan). */
function invert(matrix: number[][]): number[][] {
  const n = matrix.length;
  const rows = matrix.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);

  for (let i = 0; i < n; i++) {
    const pivot = rows[i][i];
    for (let j = 0; j < 2 * n; j++) rows[i][j] /= pivot;

    for (let k = 0; k < n; k++) {
      const factor = rows[k][i];
      if (k === i || factor === 0) continue;
      for (let j = 0; j < 2 * n; j++) rows[k][j] -= factor * rows[i][j];
    }
  }

  return rows.map((row) => row.slice(n));
}

const dot = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + value * b[i], 0);

function weightedQuantile(sorted: { value: number; weight: number }[], q: number): number {
  let sum = 0;

  for (const { value, weight } of sorted) {
    sum += weight;
    if (sum >= q) return value;
  }

  return sorted[sorted.length - 1].value;
}

/** Verteilungsfunktion der Normalverteilung (logistische Näherung nach Bowling, Fehler < 0,0002). */
const normalCdf = (z: number) => 1 / (1 + Math.exp(-(0.07056 * z ** 3 + 1.5976 * z)));

/** Quantil einer gewichteten Mischung aus Normalverteilungen mit gleicher Streuung. */
function mixtureQuantile(means: number[], weights: number[], sd: number, q: number): number {
  let low = Math.min(...means) - 5 * sd;
  let high = Math.max(...means) + 5 * sd;

  for (let i = 0; i < 16; i++) {
    const middle = (low + high) / 2;
    let probability = 0;
    for (let j = 0; j < means.length; j++) {
      probability += weights[j] * normalCdf((middle - means[j]) / sd);
    }
    if (probability < q) low = middle;
    else high = middle;
  }

  return (low + high) / 2;
}

/** Was für die Rechnung fehlt; leer, wenn sie möglich ist. */
export function bayesSitarMissing(samples: { age: number }[]): string[] {
  const ages = samples.map((sample) => sample.age).filter((age) => age >= BAYES_SITAR_MIN_AGE);

  if (ages.length < BAYES_SITAR_MIN_MEASUREMENTS) {
    return [`mind. ${BAYES_SITAR_MIN_MEASUREMENTS} Messungen ab ${BAYES_SITAR_MIN_AGE} Jahren`];
  }

  return Math.max(...ages) - Math.min(...ages) < BAYES_SITAR_MIN_SPAN_YEARS
    ? ["Messungen über mind. 1 Jahr"]
    : [];
}

export function predictBayesSitar(input: {
  sex: GrowthSex;
  samples: { age: number; height_cm: number }[];
  /** Zielgröße aus den Eltern (Tanner), null ohne Elterndaten. */
  midParentCm: number | null;
}): BayesSitarResult | null {
  const { sex, midParentCm } = input;

  if (bayesSitarMissing(input.samples).length > 0) return null;

  const population = BAYES_SITAR_POPULATION[sex];
  const { t0, sdBeta, rho } = population;
  const samples = input.samples
    .filter((sample) => sample.age >= BAYES_SITAR_MIN_AGE)
    .sort((a, b) => a.age - b.age);
  const ages = samples.map((sample) => sample.age);
  const logHeights = samples.map((sample) => Math.log(sample.height_cm));

  const misfit = (a: number, b: number) => MISFIT ** 2 * Math.exp(-Math.abs(a - b) / MISFIT_YEARS);
  const inverse = invert(
    ages.map((a, i) => ages.map((b, j) => misfit(a, b) + (i === j ? NOISE ** 2 : 0))),
  );
  const inverseSums = inverse.map((row) => row.reduce((sum, value) => sum + value, 0));
  const precision = inverseSums.reduce((sum, value) => sum + value, 0);

  // Elterngröße ersetzt den Bevölkerungsmittelwert der Endgröße.
  const alphaMean = midParentCm === null ? 0 : Math.log(midParentCm / population.curve.h1);
  const sdAlpha = midParentCm === null ? population.sdAlpha : PARENT_SD_CM / midParentCm;
  const priorPrecision = 1 / (sdAlpha ** 2 * (1 - rho ** 2));
  const alphaPrecision = priorPrecision + precision;

  const sdGammaGivenBeta = SD_GAMMA * Math.sqrt(1 - RHO_BETA_GAMMA ** 2);
  const gammas = grid(GAMMA_LIMIT, GAMMA_STEPS);
  const basePeakAges = peakAges(sex, gammas);
  type Node = {
    beta: number;
    gamma: number;
    /** Mittelwert von α bei diesem β und γ. */
    alpha: number;
    /** (Messwerte − Kurve) mal inverse Kovarianz, ohne α. */
    solved: number[];
    phvAge: number;
    logWeight: number;
    weight: number;
  };
  const nodes: Node[] = [];

  for (const beta of grid(BETA_LIMIT, BETA_STEPS)) {
    const priorAlpha = alphaMean + (rho * sdAlpha * beta) / sdBeta;
    const gammaMean = (RHO_BETA_GAMMA * SD_GAMMA * beta) / sdBeta;

    gammas.forEach((gamma, gammaIndex) => {
      const residuals = ages.map(
        (age, i) => logHeights[i] - logCurve(population, curveAge(t0, age, beta, gamma)),
      );
      const solved = inverse.map((row) => dot(row, residuals));
      const alpha = (priorPrecision * priorAlpha + dot(inverseSums, residuals)) / alphaPrecision;

      nodes.push({
        beta,
        gamma,
        alpha,
        solved,
        phvAge: basePeakAges[gammaIndex] * Math.exp(beta),
        logWeight:
          -0.5 *
          ((beta / sdBeta) ** 2 +
            ((gamma - gammaMean) / sdGammaGivenBeta) ** 2 +
            dot(residuals, solved) +
            priorPrecision * priorAlpha ** 2 -
            alphaPrecision * alpha ** 2),
        weight: 0,
      });
    });
  }

  const best = nodes.reduce((max, node) => Math.max(max, node.logWeight), -Infinity);
  const posterior = nodes
    .map((node) => ({ ...node, weight: Math.exp(node.logWeight - best) }))
    .filter((node) => node.weight > NEGLIGIBLE_WEIGHT);
  const total = posterior.reduce((sum, node) => sum + node.weight, 0);
  posterior.forEach((node) => (node.weight /= total));
  const weights = posterior.map((node) => node.weight);

  /** Größe in einem Alter: Modellkurve plus der Teil der Abweichung, der noch anhält. */
  const heightAt = (age: number): Interval => {
    const covariance = ages.map((other) => misfit(age, other));
    const alphaShare = 1 - dot(covariance, inverseSums);
    const variance =
      alphaShare ** 2 / alphaPrecision +
      MISFIT ** 2 -
      dot(
        covariance,
        inverse.map((row) => dot(row, covariance)),
      );
    const sd = Math.sqrt(Math.max(variance, 1e-10));
    const means = posterior.map(
      (node) =>
        logCurve(population, curveAge(t0, age, node.beta, node.gamma)) +
        alphaShare * node.alpha +
        dot(covariance, node.solved),
    );
    const quantile = (q: number) => Math.exp(mixtureQuantile(means, weights, sd, q));

    return { median: quantile(0.5), low: quantile(0.05), high: quantile(0.95) };
  };

  const phv = posterior
    .map((node) => ({ value: node.phvAge, weight: node.weight }))
    .sort((a, b) => a.value - b.value);
  const share = (matches: (age: number) => boolean) =>
    phv.reduce((sum, { value, weight }) => sum + (matches(value) ? weight : 0), 0);
  const phvMedian = weightedQuantile(phv, 0.5);
  const { early, late } = PHV_TIMING_THRESHOLDS[sex];
  const timing = {
    early: share((age) => age < early),
    average: share((age) => age >= early && age <= late),
    late: share((age) => age > late),
  };

  const latestAge = ages[ages.length - 1];
  const endAge = Math.max(ADULT_AGE, latestAge + 1);
  const steps = Math.ceil((endAge - latestAge) / 0.5);
  const curveAges = Array.from(
    { length: steps + 1 },
    (_, i) => latestAge + ((endAge - latestAge) * i) / steps,
  );
  const heights = curveAges.map(heightAt);

  return {
    adultHeight: heights[heights.length - 1],
    phvAge: {
      median: phvMedian,
      low: weightedQuantile(phv, 0.05),
      high: weightedQuantile(phv, 0.95),
    },
    phvCertainty: share((age) => Math.abs(age - phvMedian) <= PHV_WINDOW_YEARS),
    timing,
    curve: {
      ages: curveAges,
      heights: heights.map((height) => height.median),
      band: {
        lo: heights.map((height) => height.low),
        hi: heights.map((height) => height.high),
      },
    },
    measurementCount: samples.length,
    usesParents: midParentCm !== null,
  };
}
