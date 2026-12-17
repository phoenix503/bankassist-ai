import { config } from "dotenv";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

type EvalCase = {
  id: string;
  message: string;
  expectedCategory: string;
  expectedPolicyDocumentId?: string;
};

type EvalDataset = {
  version: string;
  cases: EvalCase[];
};

const datasetPath = join(process.cwd(), "evals", "banking-scenarios.v1.json");

async function run() {
  config({ path: [".env.local", ".env"] });
  const minClassificationAccuracy = Number(
    process.env.EVAL_MIN_CLASSIFICATION_ACCURACY ?? 0.9
  );
  const minRetrievalRecall = Number(
    process.env.EVAL_MIN_RETRIEVAL_RECALL ?? 0.8
  );
  const [{ classifyBankingQuery }, { prisma }, { searchPolicies }] =
    await Promise.all([
      import("@/lib/ai/classifier"),
      import("@/lib/db/prisma"),
      import("@/lib/rag/search-policy"),
    ]);
  const dataset = JSON.parse(
    await readFile(datasetPath, "utf8")
  ) as EvalDataset;
  if (!dataset.cases.length) {
    throw new Error("Evaluation dataset must contain at least one case");
  }
  const results: Array<Record<string, unknown>> = [];

  for (const testCase of dataset.cases) {
    try {
      const classification = await classifyBankingQuery(testCase.message);
      let retrievedDocumentIds: string[] = [];

      if (testCase.expectedPolicyDocumentId) {
        const policies = await searchPolicies(testCase.message, 3);
        retrievedDocumentIds = policies.map((policy) => policy.documentId);
      }

      results.push({
        id: testCase.id,
        expectedCategory: testCase.expectedCategory,
        actualCategory: classification.category,
        classificationPassed:
          classification.category === testCase.expectedCategory,
        expectedPolicyDocumentId: testCase.expectedPolicyDocumentId ?? null,
        retrievedDocumentIds,
        retrievalPassed: testCase.expectedPolicyDocumentId
          ? retrievedDocumentIds.includes(testCase.expectedPolicyDocumentId)
          : null,
      });
    } catch (error) {
      results.push({
        id: testCase.id,
        expectedCategory: testCase.expectedCategory,
        errorType: error instanceof Error ? error.name : "UnknownError",
        classificationPassed: false,
        retrievalPassed: testCase.expectedPolicyDocumentId ? false : null,
      });
    }
  }

  const classificationPassed = results.filter(
    (result) => result.classificationPassed === true
  ).length;
  const retrievalCases = results.filter(
    (result) => result.retrievalPassed !== null
  );
  const retrievalPassed = retrievalCases.filter(
    (result) => result.retrievalPassed === true
  ).length;
  const classificationAccuracy = classificationPassed / dataset.cases.length;
  const retrievalRecall = retrievalCases.length
    ? retrievalPassed / retrievalCases.length
    : 1;
  const passed =
    classificationAccuracy >= minClassificationAccuracy &&
    retrievalRecall >= minRetrievalRecall;

  console.log(
    JSON.stringify(
      {
        event: "bankassist.eval.completed",
        datasetVersion: dataset.version,
        caseCount: dataset.cases.length,
        classificationAccuracy,
        classificationThreshold: minClassificationAccuracy,
        retrievalRecallAt3: retrievalRecall,
        retrievalThreshold: minRetrievalRecall,
        passed,
        results,
      },
      null,
      2
    )
  );

  if (!passed) process.exitCode = 1;
}

run()
  .catch((error) => {
    console.error("Evaluation run failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    const { prisma } = await import("@/lib/db/prisma");
    await prisma.$disconnect();
  });
