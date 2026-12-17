# Microsoft Agent Framework proof of concept

This isolated .NET console app models one BankAssist investigation: transaction-evidence and policy specialists run concurrently, then a supervisor produces a support summary. It consumes synthetic, already-retrieved evidence so the experiment tests MAF orchestration without giving it database access or changing the production LangGraph routes.

The project targets .NET 10 and Microsoft Agent Framework 1.13.0. Current official MAF SDKs target .NET and Python; this POC therefore runs as a separate service/process rather than being imported into the TypeScript API. It uses Microsoft's OpenAI-compatible provider integration with Google's Gemini compatibility endpoint, allowing the existing `GOOGLE_API_KEY` and `GEMINI_MODEL` configuration to be reused. Set `MAF_OPENAI_COMPAT_BASE_URL` to override the endpoint.

Set the environment variables in the shell, then from `api/maf-poc` run:

```powershell
$env:GOOGLE_API_KEY = "<your key>"
$env:GEMINI_MODEL = "gemini-2.5-flash"
dotnet run -- sample-input.json
```

The sample input is synthetic. Keep real customer and transaction data out of this POC until data handling and provider configuration are reviewed. The output includes a run ID and total duration. Compare it with the LangGraph implementation using the same synthetic cases for answer quality, total latency, failure behavior, and token/cost metadata. This POC does not yet connect to BankAssist tools, PostgreSQL, OpenTelemetry export, or the regression-eval runner.
