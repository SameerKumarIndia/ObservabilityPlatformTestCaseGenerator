// ── localStorage persistence ─────────────────────────────
// Replaces window.storage (artifact-only API) with standard localStorage.

async function get(key) {
  try {
    const v = localStorage.getItem(key);
    return v !== null ? { key, value: v } : null;
  } catch { return null; }
}

async function set(key, value) {
  try { localStorage.setItem(key, value); return { key, value }; } catch { return null; }
}

export async function loadLastInput() {
  try {
    const r = await get("obs_last_input");
    return r?.value || "";
  } catch { return ""; }
}

export async function saveLastInput(val) {
  try { await set("obs_last_input", val); } catch {}
}

export async function loadWelcomeSeen() {
  try {
    const r = await get("obs_welcome_seen");
    return !!(r?.value);
  } catch { return false; }
}

export async function saveWelcomeSeen() {
  try { await set("obs_welcome_seen", "true"); } catch {}
}

export async function loadLessons(agentId) {
  try {
    const r = await get(`lessons:${agentId}`);
    if (r?.value) { const p = JSON.parse(r.value); if (Array.isArray(p)) return p; }
  } catch {}
  return [];
}

export async function loadExamples() {
  try {
    const r = await get("examples");
    if (r?.value) { const p = JSON.parse(r.value); if (Array.isArray(p)) return p; }
  } catch {}
  return [];
}
