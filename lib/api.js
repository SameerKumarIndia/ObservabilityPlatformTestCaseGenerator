import { SKILL_FILES } from "./skillFiles";
import { loadLessons, loadExamples } from "./storage";
import { capacityToWords } from "./constants";

// ── Example scoring ──────────────────────────────────────
const STOP_WORDS = new Set(["the","a","an","is","are","to","of","for","in","on","with"]);
function scoreExample(exInput, curInput) {
  const words = curInput.toLowerCase().split(/\W+/).filter(w => w.length > 0 && !STOP_WORDS.has(w));
  const exWords = new Set(exInput.toLowerCase().split(/\W+/).filter(w => w.length > 0));
  return words.filter(w => exWords.has(w)).length;
}

// ── System prompt builder ────────────────────────────────
export async function buildSystemPrompt(agent, currentInput = "", targetWords = 0) {
  const base = `You are a ${agent.role}. Your goal: ${agent.goal}.\nBackstory: ${agent.backstory}. Constraints: ${agent.constraints}.`;
  const lessons = await loadLessons(agent.id);
  const lessonsSection = lessons.length > 0
    ? `\n\nLESSONS FROM PAST FEEDBACK (apply these to your output):\n${lessons.map((l, i) => `${i + 1}. ${l}`).join("\n")}`
    : "";
  const allExamples = await loadExamples();
  const scored = allExamples
    .filter(e => e.agentId === agent.id)
    .map(ex => ({ ex, score: scoreExample(ex.inputText, currentInput) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map(({ ex }) => ex);
  const examplesSection = scored.length > 0
    ? `\n\nREFERENCE EXAMPLES:\n\n${scored.map((ex, i) => `Example ${i + 1}:\nInput: ${ex.inputText}\nExpected Output:\n${ex.outputText}`).join("\n\n")}`
    : "";

  let skillFileSection = "";
  if (agent.skillFileId && SKILL_FILES[agent.skillFileId]) {
    skillFileSection += `\n\n---\nDOMAIN SKILL FILE: ${agent.skillFileId}\n---\n${SKILL_FILES[agent.skillFileId]}`;
  }
  if (agent.skillFileCrossCutting?.length) {
    for (const fileId of agent.skillFileCrossCutting) {
      if (SKILL_FILES[fileId]) skillFileSection += `\n\n---\nCROSS-CUTTING SKILL FILE: ${fileId}\n---\n${SKILL_FILES[fileId]}`;
    }
  }

  const lengthInstruction = targetWords > 0
    ? `\n\nOUTPUT LENGTH: Write your complete response within approximately ${targetWords} words. Structure your output to cover all required sections within this limit. End with a complete sentence.`
    : "";

  return `${base}${skillFileSection}${lessonsSection}${examplesSection}\nProduce: ${agent.expectedOutcome}.${lengthInstruction}`;
}

export async function buildConversationalSystemPrompt(agent, currentInput = "", options = {}) {
  const { minTurnsReached = false, isClosingAgent = false, targetWords = 0 } = options;
  const basePrompt = await buildSystemPrompt(agent, currentInput, targetWords);

  if (isClosingAgent) {
    return basePrompt + `\n\nYou are the CLOSING AGENT. Read the full conversation and produce the final consolidated output. Synthesise all contributions into a complete, well-structured response. Do NOT signal completion — just deliver the final output.`;
  }

  const terminationRule = minTurnsReached
    ? `IMPORTANT TERMINATION RULE:\nIf the conversation has reached a sufficient conclusion, end your response with:\n[CONVERSATION COMPLETE]\n\nOtherwise, state what remains to be done.`
    : `IMPORTANT TERMINATION RULE:\nAll agents must contribute at least once before the conversation can end. Do NOT use [CONVERSATION COMPLETE] yet.`;

  return basePrompt + `\n\nYou are participating in a structured multi-agent conversation. Read the conversation carefully before responding.\n\n${terminationRule}`;
}

// ── User message builder ─────────────────────────────────
export function buildUserMessage(textContent, fileList) {
  if (!fileList || fileList.length === 0) return textContent;
  const blocks = [];
  if (textContent?.trim()) blocks.push({ type: "text", text: textContent });
  for (const file of fileList) {
    if (file.status !== "ready") continue;
    if (file.base64 && file.mediaType) {
      blocks.push(file.typeInfo?.kind === "document"
        ? { type: "document", source: { type: "base64", media_type: file.mediaType, data: file.base64 }, title: file.name }
        : { type: "image", source: { type: "base64", media_type: file.mediaType, data: file.base64 } });
    } else if (file.extractedText) {
      blocks.push({ type: "text", text: `--- File: ${file.name} ---\n${file.extractedText}\n--- End of ${file.name} ---` });
    }
  }
  return blocks.length > 0 ? blocks : textContent;
}

// ── API fetchers (call Next.js route handlers) ───────────
export async function callChat({ model, max_tokens, system, messages }) {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, max_tokens, system, messages }),
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(e?.error?.message || `API error: ${res.status}`);
  }
  return res.json();
}

export async function callConvergence(last3) {
  const res = await fetch("/api/convergence", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ last3 }),
  });
  if (!res.ok) throw new Error("Convergence check failed");
  return res.json();
}
