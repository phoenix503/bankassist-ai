# Banking regression evaluations

Run from the `api` directory with `npm run eval:regression`. The runner uses the configured Gemini API key and the local PostgreSQL policy index. Provide the same environment variables used by the API; `.env.local` and `.env` are loaded when present.

The versioned synthetic dataset currently gates two measures:

- **Classification accuracy:** exact match against the expected complaint category.
- **Policy retrieval recall@3:** whether the expected policy document appears in the first three retrieved documents.

Default minimums are 0.90 for classification accuracy and 0.80 for retrieval recall. Override them with `EVAL_MIN_CLASSIFICATION_ACCURACY` and `EVAL_MIN_RETRIEVAL_RECALL`. A failed threshold exits with status 1 and prints per-case results as JSON.

These are initial smoke/regression gates, not a complete quality evaluation. They do not yet score transaction evidence, answer correctness, groundedness, trajectory quality, tool selection, safety, latency, or cost. Those checks should be added as trace coverage expands and the golden set is reviewed against approved expected outcomes.
