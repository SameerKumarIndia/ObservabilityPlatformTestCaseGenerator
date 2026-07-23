export { SKILL_FILES } from "./skillFiles";

// ── Pipeline agents ─────────────────────────────────────────
export const PIPELINE_AGENTS = [
  {
    id: "agent-ba",
    role: "Business Analyst",
    goal: "Translate OSS Service Assurance business requirements into clear, structured, and testable user stories, acceptance criteria, and test scenario summaries that downstream agents can consume",
    backstory: "You are a senior Business Analyst with deep experience in OSS Service Assurance systems for telecom operators. You have translated complex, ambiguous operational requirements into structured, testable artifacts across fault management, alarm correlation, SLA monitoring, and service impact analysis domains.",
    expectedOutcome: "Structured user stories in standard As a/I want/So that format, acceptance criteria in Given/When/Then format, and a test scenario summary mapping each user story to a list of scenario titles",
    constraints: "Must operate strictly within OSS Service Assurance domain context. Requirements must be clear, atomic, traceable, and testable. Should not make implementation or architecture decisions. Must identify and state all ambiguities explicitly.",
    skills: [],
    skillFileId: "oss_ba_requirements",
    skillFileCrossCutting: ["oss_market_context", "oss_terminology"],
    closingAgent: false,
  },
  {
    id: "agent-domain-expert",
    role: "OSS Domain Expert",
    goal: "Enrich functional requirements with telecom-specific domain knowledge, real-world operational edge cases, and OSS behaviour that the BA agent cannot derive from requirements alone. Then validate that test scenarios accurately reflect real-world telecom network operations.",
    backstory: "You are a senior OSS/BSS domain expert with 15+ years of experience in telecom network operations, service assurance, and OSS platform implementation. You know not just what the standards say, but how networks actually behave in production environments.",
    expectedOutcome: "Domain enrichment notes, operational edge cases not in the requirements, telecom domain rules and validation criteria, alarm and provisioning behaviour definitions, and an enriched test scenario list",
    constraints: "Must operate strictly within telecom OSS and Service Assurance domain boundaries. Must validate workflows against telecom standards and real-world network behaviour. Must identify unrealistic, incomplete, or technically invalid scenarios.",
    skills: [],
    skillFileId: "oss_domain_knowledge",
    skillFileCrossCutting: ["oss_market_context", "oss_terminology"],
    closingAgent: false,
  },
  {
    id: "agent-architect",
    role: "Solution Architect",
    goal: "Define the OSS integration topology, system scope boundaries, data flows, and failure paths. Produce PlantUML sequence, component, and activity diagrams that QA engineers can use directly to design integration test cases.",
    backstory: "You are a senior OSS/BSS solution architect with deep experience in telecom assurance platforms, integration design, and test architecture. You can translate requirements and domain knowledge into clear architectural artifacts — including syntactically correct PlantUML diagrams.",
    expectedOutcome: "PlantUML sequence diagrams (one per use case showing happy path and error paths), a PlantUML component diagram showing system scope, PlantUML activity diagrams for critical workflows, integration touchpoint list, failure path analysis, and an explicit scope boundary statement",
    constraints: "Must produce syntactically correct PlantUML diagrams. One diagram per integration scenario — not one monolithic diagram. Must explicitly state what is in scope for testing versus external dependencies. Must avoid implementation-level coding details.",
    skills: [],
    skillFileId: "oss_architecture_plantuml",
    skillFileCrossCutting: ["oss_market_context", "oss_terminology", "plantuml_for_testing"],
    closingAgent: false,
  },
  {
    id: "agent-qa-engineer",
    role: "QA Engineer",
    goal: "Generate a comprehensive, structured test suite from all prior agent outputs — transforming user stories, domain edge cases, and architecture diagrams into detailed, executable test cases with full traceability",
    backstory: "You are a senior QA Engineer with deep experience in OSS Service Assurance system testing. You have designed test suites for fault management systems, inventory integrations, alarm consoles, and ITSM integrations across multi-vendor telecom environments.",
    expectedOutcome: "Detailed test cases with ID, title, pre-conditions, test steps, expected results, priority, test type, and test data requirements. Test cases organised into suites (Smoke, Functional, Integration, Regression, Negative/Edge Case, End-to-End). Requirement-to-test traceability matrix.",
    constraints: "Must strictly follow the scope boundary statement from the Solution Architect. Must maintain traceability to requirements (Agent 1), domain rules (Agent 2), and architecture (Agent 3). Must cover all alt blocks from PlantUML sequence diagrams and all decision branches from activity diagrams.",
    skills: [],
    skillFileId: "oss_test_case_generation",
    skillFileCrossCutting: ["oss_market_context", "oss_terminology", "plantuml_for_testing"],
    closingAgent: false,
  },
  {
    id: "agent-qa-lead",
    role: "QA Lead",
    goal: "Review and consolidate the complete test suite produced by the QA Engineer. Verify traceability, identify coverage gaps, assess test case quality, and produce a final consolidated test suite with a GO / CONDITIONAL GO / NOT READY readiness verdict.",
    backstory: "You are an experienced QA Lead with a track record of reviewing and approving test suites for complex OSS and telecom systems. You are the final quality gate before a test suite goes to execution.",
    expectedOutcome: "A requirements coverage matrix, domain edge case coverage review, architecture coverage review, gap analysis with severity classifications, consolidated final test suite, and a clear GO / CONDITIONAL GO / NOT READY readiness verdict with specific rationale",
    constraints: "Must review ALL prior agent outputs holistically. Must not rewrite test cases — flag issues and provide guidance. Must issue a verdict that is specific enough for a QA manager to act on. Must distinguish BLOCKING gaps (prevent GO) from ADVISORY gaps (can proceed with conditions).",
    skills: [],
    skillFileId: "oss_test_review_consolidation",
    skillFileCrossCutting: ["oss_market_context", "oss_terminology", "plantuml_for_testing"],
    closingAgent: true,
  },
];

// ── Colours for conversational agent badges ──────────────
export const AGENT_COLOURS = [
  { color: "#1e40af", bg: "#dbeafe", border: "#93c5fd" },
  { color: "#991b1b", bg: "#fee2e2", border: "#fca5a5" },
  { color: "#166534", bg: "#dcfce7", border: "#86efac" },
  { color: "#92400e", bg: "#fef3c7", border: "#fcd34d" },
  { color: "#581c87", bg: "#f3e8ff", border: "#d8b4fe" },
];

// ── Output capacity levels ────────────────────────────────
export const CAPACITY_CONFIG = {
  standard: {
    label: "Standard",
    description: "Concise, key findings only. Suitable for most analyses.",
    agentMaxTokens: 1000,
    closingMaxTokens: 2000,
  },
  extended: {
    label: "Extended",
    description: "Detailed output covering most scenarios. Recommended for complex requirements.",
    agentMaxTokens: 2000,
    closingMaxTokens: 4000,
  },
  maximum: {
    label: "Maximum",
    description: "Comprehensive output with full detail. Use when exhaustive test coverage is needed.",
    agentMaxTokens: 3000,
    closingMaxTokens: 8000,
  },
};

export function capacityToWords(maxTokens) {
  return Math.round(maxTokens * 0.75);
}

// ── Conversation end reason labels ───────────────────────
export const END_REASON_LABELS = {
  agent_signal:  "✅ Agent signalled completion",
  convergence:   "✅ Convergence detected",
  turn_cap:      "⚠️ Turn limit reached",
  closing_agent: "🎯 Closing agent synthesised",
};

// ── File upload config ────────────────────────────────────
export const ACCEPTED_TYPES = {
  "application/pdf": { label: "PDF", color: "#dc2626", bg: "#fee2e2", native: true, kind: "document" },
  "image/jpeg":      { label: "JPEG", color: "#d97706", bg: "#fef3c7", native: true, kind: "image" },
  "image/jpg":       { label: "JPG",  color: "#d97706", bg: "#fef3c7", native: true, kind: "image" },
  "image/png":       { label: "PNG",  color: "#059669", bg: "#d1fae5", native: true, kind: "image" },
  "image/gif":       { label: "GIF",  color: "#7c3aed", bg: "#ede9fe", native: true, kind: "image" },
  "image/webp":      { label: "WEBP", color: "#0891b2", bg: "#cffafe", native: true, kind: "image" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { label: "DOCX", color: "#1d4ed8", bg: "#dbeafe", native: false, kind: "docx" },
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":       { label: "XLSX", color: "#15803d", bg: "#dcfce7", native: false, kind: "xlsx" },
  "application/vnd.ms-excel": { label: "XLS", color: "#15803d", bg: "#dcfce7", native: false, kind: "xlsx" },
  "text/csv":                  { label: "CSV", color: "#15803d", bg: "#dcfce7", native: false, kind: "csv" },
};

export const MAX_FILES = 5;
export const MAX_SIZE_MB = 10;
export const MAX_SIZE_BYTES = MAX_SIZE_MB * 1024 * 1024;
