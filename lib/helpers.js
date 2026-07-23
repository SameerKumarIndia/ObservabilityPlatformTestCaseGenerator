export function escapeHtml(str) {
  return (str || "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function applyInlineBold(escaped) {
  return escaped.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

export function formatTextForPrint(text) {
  if (!text) return "";
  const lines = text.split("\n");
  let html = ""; let inList = false;
  for (const line of lines) {
    const t = line.trim();
    if (!t) { if (inList) { html += "</ul>"; inList = false; } html += "<br/>"; continue; }
    if (t.startsWith("### ")) { if (inList) { html += "</ul>"; inList = false; } html += `<h3 class="v14-h3">${escapeHtml(t.slice(4))}</h3>`; }
    else if (t.startsWith("## ")) { if (inList) { html += "</ul>"; inList = false; } html += `<h2 class="v14-h2">${escapeHtml(t.slice(3))}</h2>`; }
    else if (t.startsWith("# ")) { if (inList) { html += "</ul>"; inList = false; } html += `<h2 class="v14-h2">${escapeHtml(t.slice(2))}</h2>`; }
    else if (t.match(/^[-•*] /)) { if (!inList) { html += `<ul class="v14-ul">`; inList = true; } html += `<li>${escapeHtml(t.slice(2))}</li>`; }
    else if (t.match(/^\d+\. /)) { if (inList) { html += "</ul>"; inList = false; } html += `<p class="v14-p">${escapeHtml(t)}</p>`; }
    else if (t.startsWith("|") && t.endsWith("|") && !t.match(/^[\|\-\s]+$/)) {
      if (inList) { html += "</ul>"; inList = false; }
      const cells = t.split("|").filter(c => c.trim()).map(c => `<td class="v14-td">${escapeHtml(c.trim())}</td>`).join("");
      html += `<table class="v14-table"><tr>${cells}</tr></table>`;
    }
    else if (t.startsWith("**") && t.endsWith("**")) { if (inList) { html += "</ul>"; inList = false; } html += `<p class="v14-p"><strong>${escapeHtml(t.slice(2, -2))}</strong></p>`; }
    else { if (inList) { html += "</ul>"; inList = false; } html += `<p class="v14-p">${escapeHtml(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")}</p>`; }
  }
  if (inList) html += "</ul>";
  return html;
}

export function formatTextForWord(text) {
  if (!text) return "";
  const lines = text.split("\n");
  let html = ""; let inList = false; let inTable = false; let blankCount = 0;
  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      blankCount++;
      if (blankCount === 1) { if (inList) { html += "</ul>"; inList = false; } if (inTable) { html += "</table>"; inTable = false; } html += "<br/>"; }
      continue;
    }
    blankCount = 0;
    if (t.startsWith("### ")) { if (inList) { html += "</ul>"; inList = false; } if (inTable) { html += "</table>"; inTable = false; } html += `<h3>${escapeHtml(t.slice(4))}</h3>`; }
    else if (t.startsWith("## ")) { if (inList) { html += "</ul>"; inList = false; } if (inTable) { html += "</table>"; inTable = false; } html += `<h2>${escapeHtml(t.slice(3))}</h2>`; }
    else if (t.startsWith("# ")) { if (inList) { html += "</ul>"; inList = false; } if (inTable) { html += "</table>"; inTable = false; } html += `<h2>${escapeHtml(t.slice(2))}</h2>`; }
    else if (t.match(/^[-•*] /)) { if (inTable) { html += "</table>"; inTable = false; } if (!inList) { html += "<ul>"; inList = true; } html += `<li>${applyInlineBold(escapeHtml(t.slice(2)))}</li>`; }
    else if (t.match(/^\d+\. /)) { if (inList) { html += "</ul>"; inList = false; } if (inTable) { html += "</table>"; inTable = false; } html += `<p>${applyInlineBold(escapeHtml(t))}</p>`; }
    else if (t.startsWith("|") && t.endsWith("|") && !t.match(/^[\|\-\s]+$/)) {
      if (inList) { html += "</ul>"; inList = false; } if (!inTable) { html += "<table>"; inTable = true; }
      const cells = t.split("|").filter(c => c.trim()).map(c => `<td>${applyInlineBold(escapeHtml(c.trim()))}</td>`).join("");
      html += `<tr>${cells}</tr>`;
    }
    else if (t.match(/^[\|\-\s]+$/) && t.includes("|")) { continue; }
    else { if (inList) { html += "</ul>"; inList = false; } if (inTable) { html += "</table>"; inTable = false; } html += `<p>${applyInlineBold(escapeHtml(t))}</p>`; }
  }
  if (inList) html += "</ul>";
  if (inTable) html += "</table>";
  return html;
}
