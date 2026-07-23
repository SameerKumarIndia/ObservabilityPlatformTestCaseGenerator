"use client";

import { useState, useEffect, useRef } from "react";
import * as XLSX from "xlsx";
import {
  PIPELINE_AGENTS, AGENT_COLOURS, CAPACITY_CONFIG, capacityToWords,
  END_REASON_LABELS, ACCEPTED_TYPES, MAX_FILES, MAX_SIZE_MB, MAX_SIZE_BYTES,
} from "@/lib/constants";
import { escapeHtml, formatTextForPrint, formatTextForWord } from "@/lib/helpers";
import { loadLastInput, saveLastInput, loadWelcomeSeen, saveWelcomeSeen } from "@/lib/storage";
import {
  buildSystemPrompt, buildConversationalSystemPrompt,
  buildUserMessage, callChat, callConvergence,
} from "@/lib/api";

const agents = PIPELINE_AGENTS;

export default function OssShell() {
  // ── Run state ─────────────────────────────────────────────
  const [input, setInput] = useState("");
  const [runError, setRunError] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [outputs, setOutputs] = useState([]);
  const [agentStatuses, setAgentStatuses] = useState([]);
  const [wasCancelled, setWasCancelled] = useState(false);
  const [cancellationRequested, setCancellationRequested] = useState(false);
  const cancelledRef = useRef(false);
  const [runningAgentName, setRunningAgentName] = useState("");
  const [completedAgentCount, setCompletedAgentCount] = useState(0);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  // ── Output/panel state ────────────────────────────────────
  const [activePanel, setActivePanel] = useState("input");
  const [runMode, setRunMode] = useState("sequential");
  const [outputCapacity, setOutputCapacity] = useState("standard");
  const [maxTurnsPerAgent, setMaxTurnsPerAgent] = useState(3);
  const [convExplanationOpen, setConvExplanationOpen] = useState(false);
  const [convHistory, setConvHistory] = useState([]);
  const [convEndReason, setConvEndReason] = useState(null);
  const [convCurrentAgentName, setConvCurrentAgentName] = useState("");

  // ── File upload state ─────────────────────────────────────
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [fileError, setFileError] = useState("");

  // ── Export/edit state ─────────────────────────────────────
  const [wordExporting, setWordExporting] = useState(false);
  const [editingOutputIndex, setEditingOutputIndex] = useState(null);
  const [editDraft, setEditDraft] = useState("");
  const [rerunningFromIndex, setRerunningFromIndex] = useState(null);
  const [hasManualEdits, setHasManualEdits] = useState(false);
  const [confirmNewAnalysis, setConfirmNewAnalysis] = useState(false);

  // ── UI state ──────────────────────────────────────────────
  const [tooltipAgentId, setTooltipAgentId] = useState(null);
  const [showWelcome, setShowWelcome] = useState(false);
  const [storageAvailable, setStorageAvailable] = useState(true);

  // ── Effects ───────────────────────────────────────────────
  useEffect(() => {
    async function init() {
      try {
        const saved = await loadLastInput();
        if (saved) setInput(saved);
      } catch { setStorageAvailable(false); }
      try {
        const seen = await loadWelcomeSeen();
        if (!seen) setShowWelcome(true);
      } catch { setShowWelcome(true); }
    }
    init();
  }, []);

  useEffect(() => {
    if (!storageAvailable || !input) return;
    const t = setTimeout(() => { saveLastInput(input).catch(() => {}); }, 1000);
    return () => clearTimeout(t);
  }, [input, storageAvailable]);

  // ── Computed ──────────────────────────────────────────────
  const maxTotalTurns = agents.length * maxTurnsPerAgent;
  const hasReadyFiles = uploadedFiles.some(f => f.status === "ready");
  const hasProcessingFiles = uploadedFiles.some(f => f.status === "processing");
  const runDisabled = (!input.trim() && !hasReadyFiles) || isRunning || hasProcessingFiles;
  const hasOutput = runMode === "sequential" ? outputs.length > 0 : convHistory.length > 0;

  const inp = {
    width: "100%", border: "0.5px solid #cbd5e1", borderRadius: 8,
    padding: "8px 12px", fontSize: 13, background: "#fff",
    color: "#1e293b", boxSizing: "border-box", fontFamily: "inherit",
  };

  // ── File handling ─────────────────────────────────────────
  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function extractDocxText(arrayBuffer) {
    try {
      const bytes = new Uint8Array(arrayBuffer);
      function findSeq(arr, seq, from = 0) {
        outer: for (let i = from; i <= arr.length - seq.length; i++) {
          for (let j = 0; j < seq.length; j++) { if (arr[i+j] !== seq[j]) continue outer; }
          return i;
        }
        return -1;
      }
      function r16(arr, o) { return arr[o] | (arr[o+1] << 8); }
      function r32(arr, o) { return (arr[o] | (arr[o+1]<<8) | (arr[o+2]<<16) | (arr[o+3]<<24)) >>> 0; }
      const target = "word/document.xml";
      const sig = [0x50, 0x4B, 0x03, 0x04];
      let pos = 0; let xmlText = null;
      while (pos < bytes.length - 30) {
        const hp = findSeq(bytes, sig, pos); if (hp === -1) break;
        const compression = r16(bytes, hp+8), compSize = r32(bytes, hp+18);
        const fnLen = r16(bytes, hp+26), exLen = r16(bytes, hp+28);
        const dataStart = hp + 30 + fnLen + exLen;
        const filename = new TextDecoder().decode(bytes.slice(hp+30, hp+30+fnLen));
        if (filename === target) {
          const cd = bytes.slice(dataStart, dataStart + compSize);
          if (compression === 0) { xmlText = new TextDecoder("utf-8").decode(cd); }
          else if (compression === 8) {
            const ds = new DecompressionStream("deflate-raw");
            const w = ds.writable.getWriter(); const r = ds.readable.getReader();
            w.write(cd); w.close();
            const chunks = []; while (true) { const {done, value} = await r.read(); if (done) break; chunks.push(value); }
            const total = chunks.reduce((a,c) => a+c.length, 0);
            const result = new Uint8Array(total); let off = 0;
            for (const c of chunks) { result.set(c, off); off += c.length; }
            xmlText = new TextDecoder("utf-8").decode(result);
          }
          break;
        }
        pos = dataStart + compSize;
      }
      if (!xmlText) throw new Error("Could not locate word/document.xml");
      return xmlText.replace(/<w:p[ >]/g, "\n<w:p>").replace(/<w:br[^>]*>/g, "\n")
        .replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
        .replace(/&#x[0-9A-Fa-f]+;/g, " ").replace(/\n{3,}/g, "\n\n").trim()
        || "(Document appears to be empty or could not be parsed)";
    } catch (err) { throw new Error(`Could not extract text from DOCX: ${err.message}`); }
  }

  async function processFile(file) {
    const typeInfo = ACCEPTED_TYPES[file.type] || ACCEPTED_TYPES[file.type.toLowerCase()];
    if (!typeInfo) throw new Error(`Unsupported file type: ${file.type || "unknown"}`);
    if (file.size > MAX_SIZE_BYTES) throw new Error(`File exceeds ${MAX_SIZE_MB} MB limit`);
    if (typeInfo.native) { const base64 = await fileToBase64(file); return { base64, extractedText: null, mediaType: file.type, typeInfo }; }
    if (typeInfo.kind === "docx") { const text = await extractDocxText(await file.arrayBuffer()); return { base64: null, extractedText: text, mediaType: null, typeInfo }; }
    if (typeInfo.kind === "xlsx" || typeInfo.kind === "csv") {
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const sheets = wb.SheetNames.map(n => `Sheet: ${n}\n${XLSX.utils.sheet_to_csv(wb.Sheets[n])}`);
      return { base64: null, extractedText: sheets.join("\n\n"), mediaType: null, typeInfo };
    }
    if (typeInfo.kind === "csv") { return { base64: null, extractedText: await file.text(), mediaType: null, typeInfo }; }
    throw new Error("Unhandled file type");
  }

  async function handleFiles(fileList) {
    setFileError("");
    const files = Array.from(fileList);
    if (uploadedFiles.length + files.length > MAX_FILES) { setFileError(`Maximum ${MAX_FILES} files allowed.`); return; }
    for (const file of files) {
      const typeInfo = ACCEPTED_TYPES[file.type] || ACCEPTED_TYPES[file.type.toLowerCase()];
      if (!typeInfo) { setFileError(`"${file.name}": unsupported file type.`); return; }
      if (file.size > MAX_SIZE_BYTES) { setFileError(`"${file.name}" exceeds ${MAX_SIZE_MB} MB.`); return; }
    }
    const entries = files.map(file => ({ id: crypto.randomUUID(), name: file.name, type: file.type, size: file.size, typeInfo: ACCEPTED_TYPES[file.type] || ACCEPTED_TYPES[file.type.toLowerCase()], status: "processing", base64: null, extractedText: null, mediaType: null, error: null }));
    setUploadedFiles(prev => [...prev, ...entries]);
    for (let i = 0; i < files.length; i++) {
      try {
        const result = await processFile(files[i]);
        setUploadedFiles(prev => prev.map(f => f.id === entries[i].id ? { ...f, ...result, status: "ready" } : f));
      } catch (err) {
        setUploadedFiles(prev => prev.map(f => f.id === entries[i].id ? { ...f, status: "error", error: err.message } : f));
      }
    }
  }

  function removeFile(id) { setUploadedFiles(prev => prev.filter(f => f.id !== id)); setFileError(""); }

  // ── Export ────────────────────────────────────────────────
  function buildExportTitle() {
    const date = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" });
    const time = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    return { pipelineName: "Observability Platform Test Case Generator", dateTime: `${date} at ${time}` };
  }

  function collectExportOutputs() {
    if (runMode === "sequential") return outputs.filter(o => o.status === "done").map(o => ({ heading: o.agentRole, text: o.text }));
    return convHistory.map(t => ({ heading: `${t.role} — Turn ${t.turnNumber}`, text: t.content }));
  }

  function exportToPDF() {
    const { pipelineName, dateTime } = buildExportTitle();
    const items = collectExportOutputs();
    if (!items.length) return;
    const sectionsHtml = items.map(item => `<div class="agent-section"><h2 class="agent-heading">${escapeHtml(item.heading)}</h2><div class="agent-body">${formatTextForPrint(item.text)}</div></div>`).join("");
    const fullHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><title>Test Case Report</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#1e293b;max-width:820px;margin:0 auto;padding:32px 40px;line-height:1.65}.hint{background:#f0f9ff;border:1px solid #bae6fd;border-radius:6px;padding:10px 16px;margin-bottom:24px;font-size:10pt;color:#0369a1}.report-header{margin-bottom:24px;padding-bottom:14px;border-bottom:2px solid #1e293b}.report-title{font-size:18pt;font-weight:700;margin-bottom:6px}.report-meta{font-size:9.5pt;color:#64748b;margin-bottom:3px}.agent-section{margin-bottom:32px}.agent-heading{font-size:13pt;font-weight:700;color:#1e293b;border-bottom:1px solid #cbd5e1;padding-bottom:5px;margin-bottom:12px;margin-top:28px}.agent-body{font-size:10.5pt}.v14-h2{font-size:11.5pt;font-weight:700;margin:12px 0 5px}.v14-h3{font-size:10.5pt;font-weight:600;margin:10px 0 4px;color:#334155}.v14-p{margin:4px 0}.v14-ul{margin:4px 0 4px 20px}.v14-ul li{margin-bottom:3px}.v14-table{border-collapse:collapse;width:100%;margin:8px 0;font-size:9.5pt}.v14-td{border:0.5px solid #94a3b8;padding:3px 7px}.report-footer{margin-top:32px;padding-top:10px;border-top:1px solid #e2e8f0;font-size:8.5pt;color:#94a3b8;font-style:italic}@media print{.hint{display:none}body{padding:0;max-width:none}.agent-section{page-break-inside:avoid}@page{margin:18mm 16mm}}</style></head><body><div class="hint"><strong>To save as PDF:</strong> Press <strong>Ctrl+P</strong> then choose <strong>Save as PDF</strong>.</div><div class="report-header"><div class="report-title">Observability Platform — Test Case Report</div><div class="report-meta">${escapeHtml(pipelineName)}</div><div class="report-meta">Generated: ${escapeHtml(dateTime)}</div></div>${sectionsHtml}<div class="report-footer">AI-generated outputs — review by a qualified QA engineer or domain expert before use in any testing engagement.</div></body></html>`;
    const blob = new Blob([fullHtml], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `test-report-${new Date().toISOString().slice(0,10)}.html`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
  }

  async function exportToWord() {
    const { pipelineName, dateTime } = buildExportTitle();
    const items = collectExportOutputs();
    if (!items.length) return;
    setWordExporting(true);
    try {
      const sectionsHtml = items.map(item => `<div class="agent-section"><h1 class="agent-heading">${escapeHtml(item.heading)}</h1><div class="agent-body">${formatTextForWord(item.text)}</div></div>`).join("\n");
      const wordHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"/><style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#1e293b;margin:2.5cm 2.2cm;line-height:1.5}.report-header{border-bottom:2pt solid #1e293b;margin-bottom:16pt;padding-bottom:10pt}.report-title{font-size:18pt;font-weight:bold;margin:0 0 5pt}.report-meta{font-size:9.5pt;color:#64748b;margin:0 0 2pt}.agent-section{margin-bottom:0}.agent-heading{font-size:14pt;font-weight:bold;color:#1e293b;border-bottom:1pt solid #cbd5e1;padding-bottom:4pt;margin:20pt 0 10pt}.agent-body{font-size:10.5pt}h2{font-size:12pt;font-weight:bold;margin:10pt 0 4pt}h3{font-size:11pt;font-weight:bold;margin:8pt 0 3pt;color:#334155}p{margin:3pt 0}ul{margin:3pt 0 3pt 16pt;padding:0}li{margin-bottom:2pt}table{border-collapse:collapse;width:100%;margin:6pt 0;font-size:9.5pt}td{border:0.5pt solid #94a3b8;padding:3pt 6pt;vertical-align:top}.disclaimer{font-size:8.5pt;color:#94a3b8;font-style:italic;border-top:0.5pt solid #e2e8f0;margin-top:24pt;padding-top:8pt}</style></head><body><div class="report-header"><div class="report-title">Observability Platform — Test Case Report</div><div class="report-meta">${escapeHtml(pipelineName)}</div><div class="report-meta">Generated: ${escapeHtml(dateTime)}</div></div>${sectionsHtml}<div class="disclaimer">AI-generated outputs — review by a qualified QA engineer or domain expert before use in any testing engagement.</div></body></html>`;
      const blob = new Blob([wordHtml], { type: "application/msword;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = `test-report-${new Date().toISOString().slice(0,10)}.doc`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
    } catch (err) { alert(`Word export failed: ${err.message}`); }
    finally { setWordExporting(false); }
  }

  // ── Run pipeline (sequential) ─────────────────────────────
  async function runAllAgents() {
    if (isRunning) return;
    if (!input.trim() && !hasReadyFiles) { setRunError("Please provide input text or attach a file before running."); return; }
    setRunError(""); setOutputs([]); setWasCancelled(false);
    setAgentStatuses(agents.map(() => "waiting")); cancelledRef.current = false; setCancellationRequested(false);
    setFileError(""); setBannerDismissed(false); setCompletedAgentCount(0); setRunningAgentName("");
    setIsRunning(true); setActivePanel("output");
    let prev = "";
    for (let i = 0; i < agents.length; i++) {
      if (cancelledRef.current) break;
      const agent = agents[i]; setRunningAgentName(agent.role);
      setAgentStatuses(p => p.map((s, idx) => idx === i ? "running" : s));
      const cfg = CAPACITY_CONFIG[outputCapacity] || CAPACITY_CONFIG.standard;
      const words = capacityToWords(cfg.agentMaxTokens);
      const msg = i === 0 ? buildUserMessage(`Process this input:\n\n${input}`, uploadedFiles) : `Original input:\n\n${input}\n\nPrevious agent output:\n\n${prev}\n\nNow perform your task.`;
      try {
        const sp = await buildSystemPrompt(agent, input, words);
        const data = await callChat({ max_tokens: cfg.agentMaxTokens, system: sp, messages: [{ role: "user", content: msg }] });
        const text = data.content?.[0]?.text || "(No response text received)";
        prev = text;
        setAgentStatuses(p => p.map((s, idx) => idx === i ? "done" : s));
        setCompletedAgentCount(i + 1);
        setOutputs(p => [...p, { agentId: agent.id, agentRole: agent.role, text, status: "done" }]);
      } catch (err) {
        setAgentStatuses(p => p.map((s, idx) => idx === i ? "failed" : s));
        setOutputs(p => [...p, { agentId: agent.id, agentRole: agent.role, text: `Error: ${err.message}`, status: "failed" }]);
        break;
      }
    }
    if (cancelledRef.current) setWasCancelled(true);
    setRunningAgentName(""); setIsRunning(false);
  }

  function handleCancel() { cancelledRef.current = true; setCancellationRequested(true); }

  // ── Edit & re-run ────────────────────────────────────────
  function startEditingOutput(i) { setEditingOutputIndex(i); setEditDraft(outputs[i].text); }
  function cancelEditingOutput() { setEditingOutputIndex(null); setEditDraft(""); }

  async function saveAndRerunFrom(fromIndex) {
    const edited = editDraft;
    setOutputs(p => p.map((o, i) => i === fromIndex ? { ...o, text: edited } : o));
    setHasManualEdits(true); setEditingOutputIndex(null); setEditDraft("");
    if (fromIndex === agents.length - 1) return;
    setAgentStatuses(p => p.map((s, i) => i > fromIndex ? "waiting" : s));
    setRerunningFromIndex(fromIndex + 1); setIsRunning(true); setBannerDismissed(false); setRunningAgentName("");
    let prev = edited;
    for (let i = fromIndex + 1; i < agents.length; i++) {
      if (cancelledRef.current) break;
      const agent = agents[i]; setRunningAgentName(agent.role);
      setAgentStatuses(p => p.map((s, idx) => idx === i ? "running" : s));
      const cfg = CAPACITY_CONFIG[outputCapacity] || CAPACITY_CONFIG.standard;
      const words = capacityToWords(cfg.agentMaxTokens);
      const msg = `Original input:\n\n${input}\n\nPrevious agent output:\n\n${prev}\n\nNow perform your task.`;
      try {
        const sp = await buildSystemPrompt(agent, input, words);
        const data = await callChat({ max_tokens: cfg.agentMaxTokens, system: sp, messages: [{ role: "user", content: msg }] });
        const text = data.content?.[0]?.text || "(No response text received)";
        prev = text;
        setAgentStatuses(p => p.map((s, idx) => idx === i ? "done" : s));
        setCompletedAgentCount(i + 1);
        setOutputs(p => p.map((o, idx) => idx === i ? { ...o, text, status: "done" } : o));
      } catch (err) {
        setAgentStatuses(p => p.map((s, idx) => idx === i ? "failed" : s));
        setOutputs(p => p.map((o, idx) => idx === i ? { ...o, text: `Error: ${err.message}`, status: "failed" } : o));
        break;
      }
    }
    setRerunningFromIndex(null); setRunningAgentName(""); setIsRunning(false);
  }

  // ── Conversational run ────────────────────────────────────
  async function startConversation() {
    if (isRunning) return;
    if (!input.trim() && !hasReadyFiles) { setRunError("Please provide input text or attach a file before running."); return; }
    setRunError(""); setConvHistory([]); setConvEndReason(null); setConvCurrentAgentName("");
    cancelledRef.current = false; setCancellationRequested(false);
    setBannerDismissed(false); setRunningAgentName(""); setCompletedAgentCount(0);
    setIsRunning(true); setActivePanel("output");
    const closingAgent = agents.find(a => a.closingAgent === true) || null;
    let history = []; let turnNumber = 0; let ended = false; let endReason = null;

    while (!ended && turnNumber < maxTotalTurns) {
      if (cancelledRef.current) { endReason = "turn_cap"; break; }
      const agentIndex = turnNumber % agents.length;
      const agent = agents[agentIndex];
      setRunningAgentName(agent.role); setConvCurrentAgentName(agent.role);
      const minTurnsReached = turnNumber >= agents.length;
      const cfg = CAPACITY_CONFIG[outputCapacity] || CAPACITY_CONFIG.standard;
      const words = capacityToWords(cfg.agentMaxTokens);
      const systemPrompt = await buildConversationalSystemPrompt(agent, input, { minTurnsReached, isClosingAgent: false, targetWords: words });
      const userMessage = turnNumber === 0
        ? buildUserMessage(`Here is the input:\n\n${input}\n\nPlease begin.`, uploadedFiles)
        : `Here is the input:\n\n${input}\n\nConversation so far:\n\n${history.map(t => `${t.role} (Turn ${t.turnNumber}):\n${t.content}`).join("\n\n")}\n\nIt is now your turn.`;

      try {
        const data = await callChat({ max_tokens: 1500, system: systemPrompt, messages: [{ role: "user", content: userMessage }] });
        let responseText = data.content?.[0]?.text || "(No response text received)";
        let displayText = responseText;
        if (minTurnsReached && responseText.includes("[CONVERSATION COMPLETE]")) {
          displayText = responseText.replace("[CONVERSATION COMPLETE]", "").trim();
          ended = true; endReason = "agent_signal";
        }
        const newTurn = { agentId: agent.id, role: agent.role, content: displayText, turnNumber: turnNumber + 1 };
        history = [...history, newTurn]; setConvHistory([...history]);
        setCompletedAgentCount(history.length);
        if (ended) break;
        if (minTurnsReached) {
          try {
            const last3 = history.slice(-3).map(t => `${t.role}: ${t.content}`).join("\n\n");
            const checkData = await callConvergence(last3);
            if (checkData.content?.[0]?.text?.trim().toUpperCase().includes("DONE")) { ended = true; endReason = "convergence"; break; }
          } catch {}
        }
        turnNumber++;
        if (turnNumber >= maxTotalTurns) { ended = true; endReason = "turn_cap"; }
      } catch (err) {
        history = [...history, { agentId: agent.id, role: agent.role, content: `Error: ${err.message}`, turnNumber: turnNumber + 1 }];
        setConvHistory([...history]); ended = true; endReason = "turn_cap"; break;
      }
    }

    if (closingAgent && !cancelledRef.current) {
      const lastTurn = history[history.length - 1];
      if (!lastTurn || lastTurn.agentId !== closingAgent.id) {
        setConvCurrentAgentName(closingAgent.role); setRunningAgentName(closingAgent.role);
        const closingCfg = CAPACITY_CONFIG[outputCapacity] || CAPACITY_CONFIG.standard;
        const closingWords = capacityToWords(closingCfg.closingMaxTokens);
        const closingSystemPrompt = await buildConversationalSystemPrompt(closingAgent, input, { isClosingAgent: true, targetWords: closingWords });
        const closingUserMessage = `Here is the input:\n\n${input}\n\nConversation so far:\n\n${history.map(t => `${t.role} (Turn ${t.turnNumber}):\n${t.content}`).join("\n\n")}\n\nAll agents have now contributed. As the closing agent, produce the final consolidated output.`;
        try {
          const data = await callChat({ max_tokens: closingCfg.closingMaxTokens, system: closingSystemPrompt, messages: [{ role: "user", content: closingUserMessage }] });
          const closingText = data.content?.[0]?.text || "(No response text received)";
          const closingTurn = { agentId: closingAgent.id, role: closingAgent.role, content: closingText, turnNumber: history.length + 1, isClosingTurn: true };
          history = [...history, closingTurn]; setConvHistory([...history]);
          setCompletedAgentCount(history.length); endReason = "closing_agent";
        } catch {}
      } else {
        history = history.map((t, i) => i === history.length - 1 ? { ...t, isClosingTurn: true } : t);
        setConvHistory([...history]); endReason = "closing_agent";
      }
    }
    setConvEndReason(endReason); setConvCurrentAgentName(""); setRunningAgentName(""); setIsRunning(false);
  }

  // ── New analysis ──────────────────────────────────────────
  function handleNewAnalysis() {
    setInput(""); setUploadedFiles([]); setFileError(""); setOutputs([]); setAgentStatuses([]);
    setConvHistory([]); setConvEndReason(null); setWasCancelled(false); setHasManualEdits(false);
    setEditingOutputIndex(null); setEditDraft(""); setRerunningFromIndex(null);
    setRunError(""); setActivePanel("input"); setConfirmNewAnalysis(false);
    saveLastInput("").catch(() => {});
  }

  async function dismissWelcome() { setShowWelcome(false); await saveWelcomeSeen(); }
  function dismissWelcomeTemporary() { setShowWelcome(false); }

  // ── Render ────────────────────────────────────────────────
  return (
    <div style={{ minHeight: "100vh", background: "#f8fafc", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}@keyframes pulse{0%,100%{opacity:1}50%{opacity:0.3}}`}</style>

      {/* Welcome dialog */}
      {showWelcome && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.6)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: "#fff", borderRadius: 16, maxWidth: 560, width: "100%", boxShadow: "0 20px 60px rgba(0,0,0,0.25)", maxHeight: "90vh", overflowY: "auto", display: "flex", flexDirection: "column" }}>
            <div style={{ padding: "20px 24px 0", display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
              <div>
                <div style={{ fontSize: 18, fontWeight: 700, color: "#0f172a", marginBottom: 4 }}>Observability Platform Test Case Generator</div>
                <div style={{ fontSize: 13, color: "#64748b" }}>AI-assisted test case generation for Observability Platform systems</div>
              </div>
              <button onClick={dismissWelcomeTemporary} style={{ background: "transparent", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: 18, padding: 4, flexShrink: 0 }}>✕</button>
            </div>
            <div style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}><span>🤖</span> How it works</div>
                <div style={{ fontSize: 13, color: "#475569", lineHeight: 1.7 }}>Five specialist AI agents work in sequence: a Business Analyst writes user stories, an OSS Domain Expert adds operational edge cases, a Solution Architect produces PlantUML diagrams, a QA Engineer generates test cases, and a QA Lead reviews and issues a readiness verdict.</div>
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}><span>📋</span> What you need to provide</div>
                <div style={{ fontSize: 13, color: "#475569", lineHeight: 1.7 }}>Observability Platform requirements or use cases — integration specifications, operational workflows, or system behaviour descriptions. Type or paste directly, or upload a requirements document.</div>
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}><span>📄</span> What you get back</div>
                <div style={{ fontSize: 13, color: "#475569", lineHeight: 1.7 }}>User stories, domain edge cases, PlantUML architecture diagrams, detailed test cases — culminating in a consolidated test suite with a <strong>GO / CONDITIONAL GO / NOT READY</strong> verdict, coverage matrix, and gap analysis.</div>
              </div>
              <div style={{ background: "#fffbeb", border: "0.5px solid #fde68a", borderRadius: 10, padding: "12px 14px" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#92400e", marginBottom: 6 }}>⚠️ Important — review before use</div>
                <div style={{ fontSize: 13, color: "#92400e", lineHeight: 1.7 }}>Outputs are AI-generated and must be reviewed by a qualified QA engineer or domain expert before use in any real testing engagement.</div>
              </div>
            </div>
            <div style={{ padding: "16px 24px", borderTop: "0.5px solid #e2e8f0", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, background: "#f8fafc", borderRadius: "0 0 16px 16px" }}>
              <button onClick={dismissWelcomeTemporary} style={{ fontSize: 13, color: "#64748b", background: "transparent", border: "0.5px solid #e2e8f0", borderRadius: 8, padding: "8px 16px", cursor: "pointer" }}>Show again next time</button>
              <button onClick={dismissWelcome} style={{ fontSize: 13, fontWeight: 600, color: "#f8fafc", background: "#0f172a", border: "none", borderRadius: 8, padding: "8px 20px", cursor: "pointer" }}>Get started →</button>
            </div>
          </div>
        </div>
      )}

      {/* Global run banner */}
      {isRunning && !bannerDismissed && (
        <div style={{ background: "#0f172a", color: "#f8fafc", padding: "9px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 13 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 12, height: 12, border: "2px solid rgba(255,255,255,0.3)", borderTopColor: "#38bdf8", borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite", flexShrink: 0 }} />
            {runMode === "conversational"
              ? convHistory.length === 0 ? `${convCurrentAgentName || "Pipeline"} responding…` : `${convHistory.length} of ${maxTotalTurns} turns complete`
              : completedAgentCount === 0 ? `${runningAgentName || "Pipeline"} running…` : `${completedAgentCount} of ${agents.length} agents complete`}
          </div>
          <button onClick={() => setBannerDismissed(true)} style={{ background: "transparent", border: "none", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontSize: 16 }}>✕</button>
        </div>
      )}

      {/* Header */}
      <div style={{ background: "#0f172a", padding: "0 24px" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", padding: "18px 0", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 18, fontWeight: 700, color: "#f8fafc", letterSpacing: "-0.02em" }}>Observability Platform Test Case Generator</span>
              <span style={{ fontSize: 11, fontWeight: 500, color: "#38bdf8", background: "rgba(56,189,248,0.12)", border: "0.5px solid rgba(56,189,248,0.3)", borderRadius: 99, padding: "2px 8px" }}>AI-Assisted</span>
            </div>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 3 }}>5-agent pipeline · Observability Platform · Powered by Claude</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <span style={{ fontSize: 11, color: "#64748b", background: "#1e293b", border: "0.5px solid #334155", borderRadius: 6, padding: "3px 8px" }}>v1.0</span>
            <button onClick={() => setShowWelcome(true)} title="About this tool" style={{ width: 26, height: 26, borderRadius: "50%", background: "transparent", border: "0.5px solid #334155", color: "#64748b", cursor: "pointer", fontSize: 13, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>ⓘ</button>
          </div>
        </div>
      </div>

      {/* Main layout */}
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "24px 20px", display: "grid", gridTemplateColumns: "280px 1fr", gap: 20, alignItems: "start" }}>

        {/* Left panel */}
        <div style={{ position: "sticky", top: 20, height: "calc(100vh - 100px)", overflowY: "auto", scrollbarWidth: "thin", scrollbarColor: "#e2e8f0 transparent" }}>
          {/* Pipeline card */}
          <div style={{ background: "#fff", border: "0.5px solid #e2e8f0", borderRadius: 14, padding: 20, marginBottom: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 14 }}>Pipeline</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
              {agents.map((agent, i) => {
                const statusMap = agentStatuses[i];
                const convTurns = convHistory.filter(t => t.agentId === agent.id).length;
                const isDone = runMode === "sequential" ? statusMap === "done" : convTurns > 0 && !isRunning;
                const isActive = runMode === "sequential" ? statusMap === "running" : isRunning && convCurrentAgentName === agent.role;
                const isFailed = statusMap === "failed";
                return (
                  <div key={agent.id} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "10px 0", borderBottom: i < agents.length - 1 ? "0.5px solid #f1f5f9" : "none" }}>
                    <div style={{ width: 28, height: 28, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 11, fontWeight: 700, marginTop: 1, background: isFailed ? "#fee2e2" : isDone ? "#dcfce7" : isActive ? "#dbeafe" : "#f1f5f9", color: isFailed ? "#dc2626" : isDone ? "#166534" : isActive ? "#1d4ed8" : "#64748b", border: `1.5px solid ${isFailed ? "#fca5a5" : isDone ? "#86efac" : isActive ? "#93c5fd" : "#e2e8f0"}` }}>
                      {isFailed ? "✕" : isDone ? "✓" : isActive
                        ? <span style={{ width: 10, height: 10, border: "2px solid #93c5fd", borderTopColor: "#1d4ed8", borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite" }} />
                        : i + 1}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 12, fontWeight: 600, color: "#1e293b" }}>{agent.role}</span>
                        {agent.closingAgent && <span style={{ fontSize: 10, fontWeight: 600, color: "#166534", background: "#dcfce7", border: "0.5px solid #86efac", borderRadius: 99, padding: "1px 7px" }}>🎯 Closing agent</span>}
                      </div>
                      <div
                        style={{ position: "relative" }}
                        onMouseEnter={() => agent.goal.length > 60 && setTooltipAgentId(agent.id)}
                        onMouseLeave={() => setTooltipAgentId(null)}>
                        <div style={{ fontSize: 11, color: "#94a3b8", lineHeight: 1.4, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {agent.goal}
                        </div>
                        {tooltipAgentId === agent.id && (
                          <div style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, background: "#1e293b", color: "#f1f5f9", fontSize: 11, lineHeight: 1.6, padding: "8px 12px", borderRadius: 8, boxShadow: "0 4px 12px rgba(0,0,0,0.18)", maxWidth: 260, width: "max-content", zIndex: 100, pointerEvents: "none", whiteSpace: "normal" }}>
                            {agent.goal}
                          </div>
                        )}
                      </div>
                      {runMode === "conversational" && convTurns > 0 && (
                        <div style={{ fontSize: 10, color: "#1d4ed8", marginTop: 3 }}>{convTurns} turn{convTurns !== 1 ? "s" : ""}</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Knowledge base card */}
          <div style={{ background: "#f0fdf4", border: "0.5px solid #bbf7d0", borderRadius: 14, padding: 16 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: "#166534", textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 8 }}>Knowledge Base</div>
            <div style={{ fontSize: 11, color: "#15803d", lineHeight: 1.6 }}>Each agent is powered by a domain-specific skill file covering Observability Platform testing, architecture, and domain knowledge.</div>
            <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 4 }}>
              {["BA Requirements", "Domain Knowledge", "Architecture & PlantUML", "PlantUML for Testing", "Test Case Generation", "Test Review", "Market Context", "Terminology"].map(name => (
                <div key={name} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#166534" }}>
                  <span style={{ fontSize: 9 }}>📄</span><span>{name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right panel */}
        <div>
          {/* Input section */}
          {(!hasOutput || activePanel === "input") && (
            <div style={{ background: "#fff", border: "0.5px solid #e2e8f0", borderRadius: 14, padding: 24, marginBottom: 16 }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: "#1e293b", marginBottom: 6 }}>Requirements Input</div>
              <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 16 }}>Paste your Observability Platform requirements or use cases, or upload a requirements document.</div>

              <textarea value={input} onChange={e => { setInput(e.target.value); setRunError(""); }}
                placeholder={uploadedFiles.length > 0 ? "Additional context or notes (optional when files are attached)..." : "Paste Observability Platform requirements, use cases, or integration specifications…"}
                rows={8} style={{ ...inp, resize: "vertical", marginBottom: 12, lineHeight: 1.6 }} />

              {/* File upload zone */}
              <div
                onDragOver={e => { e.preventDefault(); setIsDragOver(true); }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={e => { e.preventDefault(); setIsDragOver(false); handleFiles(e.dataTransfer.files); }}
                onClick={() => { if (!isRunning) document.getElementById("oss-file-input").click(); }}
                style={{ border: `1.5px dashed ${isDragOver ? "#3b82f6" : "#cbd5e1"}`, borderRadius: 10, padding: "12px 16px", background: isDragOver ? "#eff6ff" : "#f8fafc", cursor: isRunning ? "default" : "pointer", transition: "all 0.15s", marginBottom: fileError || uploadedFiles.length > 0 ? 10 : 0 }}>
                <input id="oss-file-input" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.docx,.xlsx,.xls,.csv" style={{ display: "none" }} onChange={e => { handleFiles(e.target.files); e.target.value = ""; }} />
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 18 }}>📎</span>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 500, color: "#475569" }}>Attach planning documents</div>
                    <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 1 }}>PDF, JPEG, PNG, DOCX, XLSX, CSV · Max {MAX_FILES} files · {MAX_SIZE_MB} MB each · Drag and drop or click</div>
                  </div>
                </div>
              </div>

              {fileError && <div style={{ fontSize: 12, color: "#dc2626", background: "#fee2e2", border: "0.5px solid #fca5a5", borderRadius: 8, padding: "6px 10px", marginBottom: 10 }}>{fileError}</div>}

              {uploadedFiles.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
                  {uploadedFiles.map(file => (
                    <div key={file.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", background: file.status === "error" ? "#fee2e2" : "#f8fafc", border: `0.5px solid ${file.status === "error" ? "#fca5a5" : "#e2e8f0"}`, borderRadius: 8 }}>
                      <span style={{ fontSize: 10, fontWeight: 700, color: file.typeInfo?.color || "#64748b", background: file.typeInfo?.bg || "#f1f5f9", borderRadius: 4, padding: "1px 5px", flexShrink: 0 }}>{file.typeInfo?.label || "FILE"}</span>
                      <span style={{ fontSize: 12, color: "#334155", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.name}</span>
                      <span style={{ fontSize: 11, color: "#94a3b8", flexShrink: 0 }}>{file.size < 1048576 ? `${(file.size/1024).toFixed(0)} KB` : `${(file.size/1048576).toFixed(1)} MB`}</span>
                      {file.status === "processing" && <span style={{ width: 10, height: 10, border: "1.5px solid #cbd5e1", borderTopColor: "#3b82f6", borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite", flexShrink: 0 }} />}
                      {file.status === "ready" && <span style={{ fontSize: 11, color: "#166534", flexShrink: 0 }}>✓</span>}
                      {file.status === "error" && <span style={{ fontSize: 11, color: "#dc2626", flexShrink: 0 }} title={file.error}>⚠</span>}
                      {!isRunning && <button onClick={() => removeFile(file.id)} style={{ fontSize: 13, color: "#94a3b8", background: "transparent", border: "none", cursor: "pointer", padding: "0 2px", flexShrink: 0 }}>✕</button>}
                    </div>
                  ))}
                </div>
              )}

              {hasProcessingFiles && <div style={{ fontSize: 12, color: "#92400e", background: "#fffbeb", border: "0.5px solid #fde68a", borderRadius: 8, padding: "6px 10px", marginBottom: 12 }}>⏳ Processing files — please wait before running.</div>}

              {/* Output capacity */}
              <div style={{ marginBottom: 14 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                  <span style={{ fontSize: 12, fontWeight: 500, color: "#64748b" }}>Output capacity</span>
                  <div style={{ position: "relative", display: "inline-flex" }}
                    onMouseEnter={() => setTooltipAgentId("capacity")}
                    onMouseLeave={() => setTooltipAgentId(null)}>
                    <span style={{ width: 16, height: 16, borderRadius: "50%", background: "#f1f5f9", border: "0.5px solid #cbd5e1", color: "#94a3b8", fontSize: 10, display: "flex", alignItems: "center", justifyContent: "center", cursor: "default", userSelect: "none" }}>?</span>
                    {tooltipAgentId === "capacity" && (
                      <div style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, background: "#1e293b", color: "#f1f5f9", fontSize: 11, lineHeight: 1.6, padding: "8px 12px", borderRadius: 8, boxShadow: "0 4px 12px rgba(0,0,0,0.18)", maxWidth: 280, width: "max-content", zIndex: 100, pointerEvents: "none", whiteSpace: "normal" }}>
                        Controls the maximum length of each agent's output. Standard is suitable for most analyses.
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {Object.entries(CAPACITY_CONFIG).map(([key, cfg]) => (
                    <button key={key} onClick={() => setOutputCapacity(key)}
                      style={{ padding: "5px 14px", fontSize: 12, fontWeight: 500, borderRadius: 20, cursor: "pointer", background: outputCapacity === key ? "#0f172a" : "transparent", color: outputCapacity === key ? "#f8fafc" : "#64748b", border: outputCapacity === key ? "none" : "0.5px solid #cbd5e1", transition: "all 0.15s" }}>
                      {cfg.label}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 6 }}>{CAPACITY_CONFIG[outputCapacity]?.description}</div>
              </div>

              {/* Run mode */}
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12, fontWeight: 500, color: "#64748b" }}>Run mode:</span>
                {["sequential", "conversational"].map(mode => (
                  <button key={mode} onClick={() => setRunMode(mode)}
                    style={{ padding: "5px 14px", fontSize: 12, fontWeight: 500, borderRadius: 20, cursor: "pointer", background: runMode === mode ? "#0f172a" : "transparent", color: runMode === mode ? "#f8fafc" : "#64748b", border: runMode === mode ? "none" : "0.5px solid #cbd5e1", transition: "all 0.15s" }}>
                    {mode === "sequential" ? "Sequential" : "Conversational"}
                  </button>
                ))}
                {runMode === "conversational" && (
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: 4 }}>
                    <span style={{ fontSize: 12, color: "#64748b" }}>Max turns per agent:</span>
                    <input type="number" min={1} max={5} value={maxTurnsPerAgent}
                      onChange={e => setMaxTurnsPerAgent(Math.min(5, Math.max(1, parseInt(e.target.value) || 1)))}
                      style={{ width: 52, ...inp, padding: "4px 8px", fontSize: 12 }} />
                    <span style={{ fontSize: 11, color: "#94a3b8" }}>({maxTotalTurns} total max)</span>
                  </div>
                )}
              </div>

              {runMode === "conversational" && (
                <div style={{ marginBottom: 14 }}>
                  <button onClick={() => setConvExplanationOpen(p => !p)} style={{ fontSize: 11, color: "#3b82f6", background: "transparent", border: "0.5px solid #bfdbfe", borderRadius: 6, padding: "3px 10px", cursor: "pointer", marginBottom: convExplanationOpen ? 8 : 0 }}>
                    {convExplanationOpen ? "▲ Hide" : "▼ How conversational mode works"}
                  </button>
                  {convExplanationOpen && (
                    <div style={{ fontSize: 12, color: "#64748b", background: "#f8fafc", borderRadius: 8, padding: "10px 12px", lineHeight: 1.6, border: "0.5px solid #e2e8f0" }}>
                      Agents take turns in a shared conversation. Each agent sees all prior turns. The conversation ends when an agent signals completion, convergence is detected, or the turn limit is reached.
                    </div>
                  )}
                </div>
              )}

              {runError && <div style={{ marginBottom: 12, fontSize: 13, color: "#dc2626", background: "#fee2e2", border: "0.5px solid #fca5a5", borderRadius: 8, padding: "8px 12px" }}>{runError}</div>}

              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <button onClick={() => { runMode === "sequential" ? runAllAgents() : startConversation(); }} disabled={runDisabled}
                  style={{ padding: "10px 28px", fontSize: 14, fontWeight: 600, borderRadius: 10, cursor: runDisabled ? "not-allowed" : "pointer", background: runDisabled ? "#e2e8f0" : "#0f172a", color: runDisabled ? "#94a3b8" : "#f8fafc", border: "none", display: "flex", alignItems: "center", gap: 8, transition: "all 0.15s" }}>
                  {isRunning && <span style={{ width: 14, height: 14, border: "2px solid rgba(255,255,255,0.3)", borderTopColor: "#38bdf8", borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite" }} />}
                  {isRunning ? "Running…" : runMode === "sequential" ? "▶ Run Pipeline" : "▶ Start Conversation"}
                </button>
                {isRunning && !cancellationRequested && (
                  <button onClick={handleCancel} style={{ padding: "10px 18px", fontSize: 13, fontWeight: 500, borderRadius: 10, cursor: "pointer", background: "transparent", color: "#64748b", border: "0.5px solid #cbd5e1" }}>Cancel</button>
                )}
                {(hasOutput || isRunning) && !isRunning && (
                  <button onClick={() => setActivePanel("output")} style={{ padding: "10px 18px", fontSize: 13, fontWeight: 500, borderRadius: 10, cursor: "pointer", background: "transparent", color: "#0f172a", border: "0.5px solid #e2e8f0" }}>View results →</button>
                )}
              </div>
            </div>
          )}

          {/* Edit input / New analysis bar */}
          {(hasOutput || isRunning) && activePanel === "output" && (
            <div style={{ marginBottom: 16 }}>
              {confirmNewAnalysis && (
                <div style={{ background: "#fff8f0", border: "0.5px solid #fed7aa", borderRadius: 10, padding: "12px 16px", marginBottom: 10, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                  <span style={{ fontSize: 13, color: "#92400e" }}>Clear all outputs and start a new analysis?</span>
                  <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                    <button onClick={handleNewAnalysis} style={{ padding: "5px 14px", fontSize: 12, fontWeight: 500, borderRadius: 6, cursor: "pointer", background: "#0f172a", color: "#f8fafc", border: "none" }}>Yes, clear all</button>
                    <button onClick={() => setConfirmNewAnalysis(false)} style={{ padding: "5px 12px", fontSize: 12, borderRadius: 6, cursor: "pointer", background: "transparent", color: "#64748b", border: "0.5px solid #cbd5e1" }}>Cancel</button>
                  </div>
                </div>
              )}
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={() => setActivePanel("input")} disabled={isRunning} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "#64748b", background: "#fff", border: "0.5px solid #e2e8f0", borderRadius: 10, padding: "10px 16px", cursor: isRunning ? "not-allowed" : "pointer", flex: 1, opacity: isRunning ? 0.5 : 1 }}>✏️ Edit input</button>
                {!isRunning && <button onClick={() => setConfirmNewAnalysis(true)} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "#64748b", background: "#fff", border: "0.5px solid #e2e8f0", borderRadius: 10, padding: "10px 16px", cursor: "pointer" }}>＋ New analysis</button>}
              </div>
            </div>
          )}

          {/* Output section */}
          {(hasOutput || isRunning) && activePanel === "output" && (
            <div>
              {/* Output header */}
              <div style={{ marginBottom: 16 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
                  <div style={{ fontSize: 15, fontWeight: 600, color: "#1e293b" }}>
                    {runMode === "sequential" ? "Test Suite Output" : "Conversation"}
                    {hasManualEdits && <span style={{ fontSize: 11, fontWeight: 400, color: "#f59e0b", marginLeft: 8 }}>✏️ contains manual edits</span>}
                    <span style={{ fontSize: 12, fontWeight: 400, color: "#94a3b8", marginLeft: 8 }}>
                      {runMode === "sequential"
                        ? isRunning && outputs.length === 0 ? "Starting…" : `${outputs.filter(o => o.status === "done").length} of ${agents.length} agents`
                        : `${convHistory.length} turns`}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    {!isRunning && hasOutput && (
                      <>
                        <button onClick={exportToPDF} style={{ padding: "6px 12px", fontSize: 12, fontWeight: 500, borderRadius: 8, cursor: "pointer", background: "transparent", color: "#dc2626", border: "0.5px solid #fca5a5" }}>📄 PDF</button>
                        <button onClick={exportToWord} disabled={wordExporting} style={{ padding: "6px 12px", fontSize: 12, fontWeight: 500, borderRadius: 8, cursor: wordExporting ? "not-allowed" : "pointer", background: "transparent", color: "#1d4ed8", border: "0.5px solid #93c5fd", opacity: wordExporting ? 0.5 : 1 }}>
                          {wordExporting ? "Exporting…" : "📝 Word"}
                        </button>
                      </>
                    )}
                    {isRunning && !cancellationRequested && (
                      <button onClick={handleCancel} style={{ padding: "6px 12px", fontSize: 12, fontWeight: 500, borderRadius: 8, cursor: "pointer", background: "transparent", color: "#64748b", border: "0.5px solid #cbd5e1" }}>Cancel</button>
                    )}
                  </div>
                </div>

                {/* Re-run bar */}
                {!isRunning && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", background: "#f8fafc", borderRadius: 10, border: "0.5px solid #e2e8f0", flexWrap: "wrap" }}>
                    <span style={{ fontSize: 12, color: "#64748b", flexShrink: 0 }}>Mode:</span>
                    {["sequential", "conversational"].map(mode => (
                      <button key={mode} onClick={() => setRunMode(mode)}
                        style={{ padding: "4px 12px", fontSize: 12, fontWeight: 500, borderRadius: 20, cursor: "pointer", background: runMode === mode ? "#0f172a" : "transparent", color: runMode === mode ? "#f8fafc" : "#64748b", border: runMode === mode ? "none" : "0.5px solid #cbd5e1" }}>
                        {mode === "sequential" ? "Sequential" : "Conversational"}
                      </button>
                    ))}
                    {runMode === "conversational" && (
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 11, color: "#94a3b8" }}>Turns per agent:</span>
                        <input type="number" min={1} max={5} value={maxTurnsPerAgent}
                          onChange={e => setMaxTurnsPerAgent(Math.min(5, Math.max(1, parseInt(e.target.value) || 1)))}
                          style={{ width: 48, border: "0.5px solid #cbd5e1", borderRadius: 6, padding: "3px 7px", fontSize: 12, background: "#fff", color: "#1e293b", fontFamily: "inherit" }} />
                      </div>
                    )}
                    <button onClick={() => { setHasManualEdits(false); if (runMode === "sequential") runAllAgents(); else startConversation(); }}
                      style={{ padding: "6px 16px", fontSize: 12, fontWeight: 600, borderRadius: 8, cursor: "pointer", background: "#0f172a", color: "#f8fafc", border: "none", marginLeft: "auto" }}>
                      ↩ Re-run
                    </button>
                  </div>
                )}
              </div>

              {/* Cancellation pending */}
              {cancellationRequested && isRunning && (
                <div style={{ background: "#fffbeb", border: "0.5px solid #fde68a", borderRadius: 10, padding: "10px 14px", marginBottom: 12, display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#92400e" }}>
                  <span>⏳</span><span>Cancellation requested — the current agent will finish and then the pipeline will stop.</span>
                </div>
              )}

              {/* Live progress (sequential, before first output) */}
              {isRunning && outputs.length === 0 && runMode === "sequential" && (
                <div style={{ background: "#fff", border: "0.5px solid #e2e8f0", borderRadius: 14, padding: 20, marginBottom: 16 }}>
                  <div style={{ fontSize: 13, fontWeight: 500, color: "#64748b", marginBottom: 14 }}>Pipeline running…</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {agents.map((agent, i) => {
                      const status = agentStatuses[i] || "waiting";
                      const isActive = status === "running"; const isDone = status === "done"; const isFailed = status === "failed";
                      return (
                        <div key={agent.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", background: isActive ? "#eff6ff" : isDone ? "#f0fdf4" : isFailed ? "#fee2e2" : "#f8fafc", borderRadius: 8, border: `0.5px solid ${isActive ? "#bfdbfe" : isDone ? "#bbf7d0" : isFailed ? "#fca5a5" : "#e2e8f0"}` }}>
                          <div style={{ width: 24, height: 24, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, fontSize: 10, fontWeight: 700, background: isActive ? "#dbeafe" : isDone ? "#dcfce7" : isFailed ? "#fee2e2" : "#e2e8f0", color: isActive ? "#1d4ed8" : isDone ? "#166534" : isFailed ? "#dc2626" : "#94a3b8" }}>
                            {isActive ? <span style={{ width: 10, height: 10, border: "2px solid #93c5fd", borderTopColor: "#1d4ed8", borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite" }} /> : isDone ? "✓" : isFailed ? "✕" : i + 1}
                          </div>
                          <span style={{ fontSize: 13, fontWeight: isActive ? 600 : 400, color: isActive ? "#1e293b" : isDone ? "#166534" : isFailed ? "#dc2626" : "#94a3b8" }}>{agent.role}</span>
                          {isActive && <span style={{ fontSize: 11, color: "#3b82f6", marginLeft: "auto" }}>Running…</span>}
                          {isDone && <span style={{ fontSize: 11, color: "#166534", marginLeft: "auto" }}>Complete</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Conv: first turn loading */}
              {isRunning && convHistory.length === 0 && runMode === "conversational" && (
                <div style={{ background: "#eff6ff", border: "0.5px solid #bfdbfe", borderRadius: 14, padding: 20, display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ width: 16, height: 16, border: "2px solid #bfdbfe", borderTopColor: "#3b82f6", borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite", flexShrink: 0 }} />
                  <span style={{ fontSize: 13, color: "#1d4ed8" }}>{convCurrentAgentName || agents[0]?.role} is preparing their response…</span>
                </div>
              )}

              {/* Sequential output cards */}
              {runMode === "sequential" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  {outputs.map((output, i) => {
                    const isEditingThis = editingOutputIndex === i;
                    const isRerunningThis = rerunningFromIndex !== null && i >= rerunningFromIndex;
                    const isLastAgent = i === agents.length - 1;
                    return (
                      <div key={i} style={{ background: "#fff", border: `0.5px solid ${isEditingThis ? "#4f46e5" : output.status === "failed" ? "#fca5a5" : "#e2e8f0"}`, borderRadius: 14, overflow: "hidden" }}>
                        <div style={{ padding: "12px 16px", borderBottom: "0.5px solid #f1f5f9", display: "flex", alignItems: "center", gap: 10, background: "#f8fafc" }}>
                          <div style={{ width: 26, height: 26, borderRadius: "50%", background: output.status === "failed" ? "#fee2e2" : output.status === "done" ? "#dcfce7" : "#dbeafe", color: output.status === "failed" ? "#dc2626" : output.status === "done" ? "#166534" : "#1d4ed8", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, flexShrink: 0 }}>
                            {output.status === "failed" ? "✕" : isRerunningThis && isRunning
                              ? <span style={{ width: 10, height: 10, border: "1.5px solid #93c5fd", borderTopColor: "#1d4ed8", borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite" }} />
                              : output.status === "done" ? "✓" : i + 1}
                          </div>
                          <span style={{ fontSize: 13, fontWeight: 600, color: "#1e293b", flex: 1 }}>{output.agentRole}</span>
                          <span style={{ fontSize: 11, color: "#94a3b8" }}>Agent {i + 1} of {agents.length}</span>
                          {output.status === "done" && !isRunning && !isEditingThis && (
                            <button onClick={() => startEditingOutput(i)} style={{ fontSize: 11, color: "#64748b", background: "transparent", border: "none", cursor: "pointer", padding: "2px 6px", textDecoration: "underline", textDecorationStyle: "dotted", textUnderlineOffset: 2 }}>edit</button>
                          )}
                        </div>
                        {isEditingThis ? (
                          <div style={{ padding: "16px 20px" }}>
                            <textarea value={editDraft} onChange={e => setEditDraft(e.target.value)} rows={12}
                              style={{ width: "100%", border: "0.5px solid #c7d2fe", borderRadius: 8, padding: "10px 12px", fontSize: 13, background: "#fafafe", color: "#1e293b", lineHeight: 1.75, resize: "vertical", boxSizing: "border-box", fontFamily: "inherit", marginBottom: 10 }} />
                            <div style={{ display: "flex", gap: 8 }}>
                              <button onClick={() => saveAndRerunFrom(i)} style={{ padding: "7px 16px", fontSize: 12, fontWeight: 600, borderRadius: 8, cursor: "pointer", background: "#0f172a", color: "#f8fafc", border: "none" }}>
                                {isLastAgent ? "Save edit" : "Save & re-run from here"}
                              </button>
                              <button onClick={cancelEditingOutput} style={{ padding: "7px 14px", fontSize: 12, borderRadius: 8, cursor: "pointer", background: "transparent", color: "#64748b", border: "0.5px solid #e2e8f0" }}>Cancel</button>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div style={{ padding: "16px 20px", fontSize: 13, color: "#334155", lineHeight: 1.75, whiteSpace: "pre-wrap" }}>{output.text}</div>
                            {output.status === "done" && output.text && !output.text.trim().replace(/[*_`|~\-"')\]—]+$/, "").match(/[.!?:]\s*$/) && (
                              <div style={{ margin: "0 16px 14px", padding: "8px 12px", background: "#fffbeb", border: "0.5px solid #fde68a", borderRadius: 8, fontSize: 12, color: "#92400e", display: "flex", alignItems: "center", gap: 8 }}>
                                <span>⚠️</span><span>Output may be incomplete. Try running again with a higher output capacity (Extended or Maximum).</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {isRunning && (
                    <div style={{ background: "#eff6ff", border: "0.5px solid #bfdbfe", borderRadius: 14, padding: 20, display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ width: 16, height: 16, border: "2px solid #bfdbfe", borderTopColor: "#3b82f6", borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite", flexShrink: 0 }} />
                      <span style={{ fontSize: 13, color: "#1d4ed8" }}>Running {runningAgentName}…</span>
                    </div>
                  )}
                  {wasCancelled && !isRunning && (
                    <div style={{ background: "#fffbeb", border: "0.5px solid #fde68a", borderRadius: 14, padding: "12px 16px", fontSize: 13, color: "#92400e" }}>⚠️ Run was cancelled. Outputs shown above are from agents that completed before cancellation.</div>
                  )}
                </div>
              )}

              {/* Conversational output */}
              {runMode === "conversational" && (
                <div>
                  <div style={{ background: "#fff", border: "0.5px solid #e2e8f0", borderRadius: 14, padding: "12px 16px", marginBottom: 14, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                    <span style={{ fontSize: 13, fontWeight: 500, color: "#1e293b" }}>
                      {convHistory.length} turn{convHistory.length !== 1 ? "s" : ""}
                      {convEndReason && <span style={{ marginLeft: 10, fontSize: 12, fontWeight: 400, color: convEndReason === "turn_cap" ? "#92400e" : "#166534" }}>{END_REASON_LABELS[convEndReason]}</span>}
                    </span>
                    {isRunning && (
                      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#64748b" }}>
                        <span style={{ width: 10, height: 10, border: "1.5px solid #cbd5e1", borderTopColor: "#3b82f6", borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite" }} />
                        {convCurrentAgentName} responding…
                      </div>
                    )}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {convHistory.map((turn, tIdx) => {
                      const agentIdx = agents.findIndex(a => a.id === turn.agentId);
                      const colour = AGENT_COLOURS[agentIdx >= 0 ? agentIdx % AGENT_COLOURS.length : tIdx % AGENT_COLOURS.length];
                      return (
                        <div key={tIdx} style={{ background: "#fff", border: `0.5px solid ${turn.isClosingTurn ? "#86efac" : "#e2e8f0"}`, borderRadius: 14, padding: 16 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                            <span style={{ fontSize: 11, fontWeight: 600, color: colour.color, background: colour.bg, border: `0.5px solid ${colour.border}`, borderRadius: 99, padding: "2px 10px", flexShrink: 0 }}>{turn.role}</span>
                            <span style={{ fontSize: 11, color: "#94a3b8" }}>Turn {turn.turnNumber} of {maxTotalTurns}</span>
                            {turn.isClosingTurn && <span style={{ fontSize: 11, fontWeight: 500, color: "#166534", background: "#dcfce7", border: "0.5px solid #86efac", borderRadius: 99, padding: "1px 8px", marginLeft: "auto" }}>🎯 Closing agent — final synthesis</span>}
                          </div>
                          <div style={{ fontSize: 13, color: "#334155", lineHeight: 1.75, whiteSpace: "pre-wrap" }}>{turn.content}</div>
                        </div>
                      );
                    })}
                  </div>
                  {convEndReason && !isRunning && (
                    <div style={{ marginTop: 16, background: "#f8fafc", border: "0.5px solid #e2e8f0", borderRadius: 14, padding: 16 }}>
                      <div style={{ fontSize: 13, fontWeight: 500, color: "#1e293b", marginBottom: 8 }}>Conversation summary</div>
                      <div style={{ fontSize: 13, color: "#64748b", display: "flex", flexDirection: "column", gap: 4 }}>
                        <div>Turns used: <strong style={{ color: "#1e293b" }}>{convHistory.length} of {maxTotalTurns}</strong></div>
                        <div>Ended: <strong style={{ color: "#1e293b" }}>{END_REASON_LABELS[convEndReason]}</strong></div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Disclaimer */}
          <div style={{ marginTop: 20, fontSize: 11, color: "#cbd5e1", textAlign: "center", lineHeight: 1.6 }}>
            AI-generated outputs — review by a qualified QA engineer or domain expert before use in any testing engagement. Skill files at v0.1 pending expert review.
          </div>
        </div>
      </div>
    </div>
  );
}
