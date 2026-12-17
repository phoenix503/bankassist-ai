using System.ClientModel;
using System.Diagnostics;
using System.Text.Json;
using Microsoft.Agents.AI;
using Microsoft.Agents.AI.Workflows;
using Microsoft.Extensions.AI;
using OpenAI;
using OpenAI.Chat;

var apiKey = Environment.GetEnvironmentVariable("GOOGLE_API_KEY")
    ?? throw new InvalidOperationException("GOOGLE_API_KEY is required.");
var model = Environment.GetEnvironmentVariable("GEMINI_MODEL") ?? "gemini-2.5-flash";
var endpoint = Environment.GetEnvironmentVariable("MAF_OPENAI_COMPAT_BASE_URL")
    ?? "https://generativelanguage.googleapis.com/v1beta/openai/";

var inputText = args.Length > 0
    ? File.Exists(args[0])
        ? await File.ReadAllTextAsync(args[0])
        : string.Join(' ', args)
    : await Console.In.ReadToEndAsync();
var input = string.IsNullOrWhiteSpace(inputText)
    ? new InvestigationInput(
        "Synthetic case: a customer says an electronic transfer was debited but the beneficiary has not received it.",
        "Synthetic ledger evidence: TXN-POC-1001, INR 1,200, status PENDING. No settlement confirmation is available.",
        "Synthetic policy excerpt BANK-FT-001: check final settlement status and applicable reversal timelines; do not promise a refund without confirmation.")
    : JsonSerializer.Deserialize<InvestigationInput>(
        inputText,
        new JsonSerializerOptions(JsonSerializerDefaults.Web))
        ?? throw new InvalidOperationException("Input must be a JSON investigation object.");

var chatClient = new ChatClient(
    model: model,
    credential: new ApiKeyCredential(apiKey),
    options: new OpenAIClientOptions { Endpoint = new Uri(endpoint) });

AIAgent CreateAgent(string name, string instructions) => chatClient.AsAIAgent(
    new ChatClientAgentOptions
    {
        Name = name,
        UseProvidedChatClientAsIs = true,
        ChatOptions = new ChatOptions
        {
            Instructions = instructions,
            Temperature = 0,
        },
    });

var transactionAgent = CreateAgent(
    "TransactionEvidenceSpecialist",
    "Assess only the supplied synthetic ledger evidence. Do not infer settlement, beneficiary credit, or fraud. State missing evidence explicitly.");
var policyAgent = CreateAgent(
    "PolicyResearchSpecialist",
    "Apply only the supplied policy excerpt. Quote its policy ID and do not add outside banking rules.");
var supervisorAgent = CreateAgent(
    "InvestigationSupervisor",
    "Combine the specialist findings into a concise support-agent report. Preserve uncertainty, cite the supplied policy ID, and never change transaction facts or promise a refund.");

var parallelSpecialists = AgentWorkflowBuilder
    .BuildConcurrent("BankAssistSpecialistReview", [transactionAgent, policyAgent])
    .AsAIAgent(name: "BankAssistSpecialistReview");
var workflow = AgentWorkflowBuilder.BuildSequential(
    "BankAssistMafInvestigation",
    [parallelSpecialists, supervisorAgent]);
var workflowAgent = workflow.AsAIAgent(name: "BankAssistMafInvestigation");

var task = JsonSerializer.Serialize(new
{
    input.Message,
    input.TransactionEvidence,
    input.PolicyContext,
});
var runId = Guid.NewGuid().ToString("N");
var timer = Stopwatch.StartNew();
var response = await workflowAgent.RunAsync(task);
timer.Stop();

Console.WriteLine(JsonSerializer.Serialize(new
{
    runId,
    framework = "Microsoft Agent Framework",
    workflow = "parallel specialists -> supervisor synthesis",
    model,
    durationMs = timer.ElapsedMilliseconds,
    response = response.Text,
}));

internal sealed record InvestigationInput(
    string Message,
    string TransactionEvidence,
    string PolicyContext);
