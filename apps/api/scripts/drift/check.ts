import { config } from "dotenv";

type RunMetric = {
  outcome: string;
  category: string | null;
  grounded: boolean | null;
  durationMs: number;
};

const currentWindowDays = 7;
const baselineWindowDays = 30;
const categories = [
  "FAILED_TRANSACTION",
  "DUPLICATE_TRANSACTION",
  "UNRECOGNIZED_TRANSACTION",
  "GENERAL_BANKING",
];

function rate(rows: RunMetric[], predicate: (row: RunMetric) => boolean) {
  return rows.length ? rows.filter(predicate).length / rows.length : null;
}

function categoryDistribution(rows: RunMetric[]) {
  const denominator = rows.filter((row) => row.category !== null).length;
  return Object.fromEntries(categories.map((category) => [
    category,
    denominator
      ? rows.filter((row) => row.category === category).length / denominator
      : 0,
  ]));
}

function populationStabilityIndex(
  baseline: Record<string, number>,
  current: Record<string, number>
) {
  const epsilon = 0.0001;
  return categories.reduce((sum, category) => {
    const expected = Math.max(baseline[category] ?? 0, epsilon);
    const actual = Math.max(current[category] ?? 0, epsilon);
    return sum + (actual - expected) * Math.log(actual / expected);
  }, 0);
}

function percentile95(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1];
}

async function run() {
  config({ path: [".env.local", ".env"] });
  const minSamples = Number(process.env.DRIFT_MIN_SAMPLES ?? 30);
  const maxCategoryPsi = Number(process.env.DRIFT_MAX_CATEGORY_PSI ?? 0.2);
  const maxFailureRateIncrease = Number(
    process.env.DRIFT_MAX_FAILURE_RATE_INCREASE ?? 0.05
  );
  const maxGroundedRateDrop = Number(
    process.env.DRIFT_MAX_GROUNDED_RATE_DROP ?? 0.1
  );
  const maxLatencyP95Ratio = Number(
    process.env.DRIFT_MAX_LATENCY_P95_RATIO ?? 1.5
  );

  const { prisma } = await import("@/lib/db/prisma");
  const now = new Date();
  const currentStart = new Date(
    now.getTime() - currentWindowDays * 24 * 60 * 60 * 1000
  );
  const baselineStart = new Date(
    currentStart.getTime() - baselineWindowDays * 24 * 60 * 60 * 1000
  );

  try {
    const [baseline, current] = await Promise.all([
      prisma.investigationRun.findMany({
        where: { createdAt: { gte: baselineStart, lt: currentStart } },
        select: {
          outcome: true,
          category: true,
          grounded: true,
          durationMs: true,
        },
      }),
      prisma.investigationRun.findMany({
        where: { createdAt: { gte: currentStart, lte: now } },
        select: {
          outcome: true,
          category: true,
          grounded: true,
          durationMs: true,
        },
      }),
    ]) as [RunMetric[], RunMetric[]];

    if (baseline.length < minSamples || current.length < minSamples) {
      console.log(JSON.stringify({
        event: "investigation.drift.insufficient_data",
        baselineCount: baseline.length,
        currentCount: current.length,
        minimumPerWindow: minSamples,
        baselineWindowDays,
        currentWindowDays,
      }));
      return;
    }

    const baselineCategoryDistribution = categoryDistribution(baseline);
    const currentCategoryDistribution = categoryDistribution(current);
    const categoryPsi = populationStabilityIndex(
      baselineCategoryDistribution,
      currentCategoryDistribution
    );
    const baselineFailureRate = rate(baseline, (row) => row.outcome === "FAILED") ?? 0;
    const currentFailureRate = rate(current, (row) => row.outcome === "FAILED") ?? 0;
    const baselineGroundedRows = baseline.filter((row) => row.grounded !== null);
    const currentGroundedRows = current.filter((row) => row.grounded !== null);
    const baselineGroundedRate = rate(baselineGroundedRows, (row) => row.grounded === true);
    const currentGroundedRate = rate(currentGroundedRows, (row) => row.grounded === true);
    const baselineLatencyP95 = percentile95(baseline.map((row) => row.durationMs));
    const currentLatencyP95 = percentile95(current.map((row) => row.durationMs));

    const alerts: Array<{ metric: string; value: number; threshold: number }> = [];
    if (categoryPsi > maxCategoryPsi) {
      alerts.push({ metric: "category_distribution_psi", value: categoryPsi, threshold: maxCategoryPsi });
    }
    if (currentFailureRate - baselineFailureRate > maxFailureRateIncrease) {
      alerts.push({
        metric: "failure_rate_increase",
        value: currentFailureRate - baselineFailureRate,
        threshold: maxFailureRateIncrease,
      });
    }
    if (
      baselineGroundedRate !== null &&
      currentGroundedRate !== null &&
      baselineGroundedRate - currentGroundedRate > maxGroundedRateDrop
    ) {
      alerts.push({
        metric: "grounded_rate_drop",
        value: baselineGroundedRate - currentGroundedRate,
        threshold: maxGroundedRateDrop,
      });
    }
    if (
      baselineLatencyP95 !== null &&
      currentLatencyP95 !== null &&
      baselineLatencyP95 > 0 &&
      currentLatencyP95 / baselineLatencyP95 > maxLatencyP95Ratio
    ) {
      alerts.push({
        metric: "latency_p95_ratio",
        value: currentLatencyP95 / baselineLatencyP95,
        threshold: maxLatencyP95Ratio,
      });
    }

    console.log(JSON.stringify({
      event: alerts.length
        ? "investigation.drift.alert"
        : "investigation.drift.within_thresholds",
      baselineWindow: { from: baselineStart, to: currentStart, count: baseline.length },
      currentWindow: { from: currentStart, to: now, count: current.length },
      categoryDistribution: {
        baseline: baselineCategoryDistribution,
        current: currentCategoryDistribution,
        psi: categoryPsi,
      },
      failureRate: { baseline: baselineFailureRate, current: currentFailureRate },
      groundedRate: { baseline: baselineGroundedRate, current: currentGroundedRate },
      latencyP95Ms: { baseline: baselineLatencyP95, current: currentLatencyP95 },
      alerts,
    }));

    if (alerts.length) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

run().catch((error) => {
  console.error("Drift check failed:", error);
  process.exitCode = 1;
});
