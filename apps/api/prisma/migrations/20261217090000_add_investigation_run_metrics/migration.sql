CREATE TABLE "investigation_runs" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "category" TEXT,
    "investigationStatus" TEXT,
    "policyCount" INTEGER NOT NULL DEFAULT 0,
    "grounded" BOOLEAN,
    "durationMs" INTEGER NOT NULL,
    "errorType" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "investigation_runs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "investigation_runs_runId_key" ON "investigation_runs"("runId");
CREATE INDEX "investigation_runs_createdAt_idx" ON "investigation_runs"("createdAt");
CREATE INDEX "investigation_runs_category_createdAt_idx" ON "investigation_runs"("category", "createdAt");
