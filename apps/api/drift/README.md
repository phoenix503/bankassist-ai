# Investigation drift checks

The investigation graph stores a privacy-limited record for each run in `investigation_runs`: run ID, outcome, complaint category, final status, policy count, grounded flag, duration, and error type. It does not store customer messages, customer IDs, transaction references, or model prompts.

Apply the database migration before enabling run metrics with `npm run db:migrate`, then regenerate Prisma with `npm run db:generate`.

Run `npm run drift:check` from `api` to compare the latest 7 days with the preceding 30-day baseline. At least 30 runs are required in each window by default. The check reports category-mix PSI, failure-rate increase, grounded-rate drop, and p95 latency ratio. It exits with status 1 when a threshold is exceeded; insufficient data is reported without an alert.

Thresholds can be set with `DRIFT_MIN_SAMPLES`, `DRIFT_MAX_CATEGORY_PSI` (0.2), `DRIFT_MAX_FAILURE_RATE_INCREASE` (0.05), `DRIFT_MAX_GROUNDED_RATE_DROP` (0.10), and `DRIFT_MAX_LATENCY_P95_RATIO` (1.5). Schedule this command in the deployment environment to receive recurring checks through its normal job logs and exit-status alerting.
