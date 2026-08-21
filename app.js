
const qs = (sel, el=document) => el.querySelector(sel);
const qsa = (sel, el=document) => [...el.querySelectorAll(sel)];
const app = qs("#app");
const searchInput = qs("#searchInput");
const storageKey = "bmBinderApp.v1";
let currentView = "dashboard";
let deferredPrompt = null;

const state = loadState();
let isUnlocked = !(state.settings?.pinEnabled && state.settings?.pinHash);
let pinEntry = "";
let lockTimer = null;

function defaultState() {
  return {
    issues: [],
    checklist: {},
    pocs: [],
    buildings: [],
    settings: {
      officialSystem: "QSRMax/USMCMax",
      backupReminderEnabled: true,
      backupReminderHours: 2,
      lastBackupAt: "",
      lastBackupPromptAt: "",
      pinEnabled: false,
      pinHash: "",
      pinSalt: "",
      pinAutoLockMinutes: 15
    }
  };
}
function normalizeState(raw) {
  const base = defaultState();
  const input = raw && typeof raw === "object" ? raw : {};
  const merged = Object.assign(base, input);
  merged.issues = Array.isArray(input.issues) ? input.issues : [];
  merged.pocs = Array.isArray(input.pocs) ? input.pocs : [];
  merged.buildings = Array.isArray(input.buildings) ? input.buildings : [];
  merged.checklist = input.checklist && typeof input.checklist === "object" ? input.checklist : {};
  merged.settings = Object.assign(defaultState().settings, input.settings || {});
  if (!merged.settings.backupReminderHours || Number(merged.settings.backupReminderHours) <= 0) merged.settings.backupReminderHours = 2;
  if (!merged.settings.pinAutoLockMinutes || Number(merged.settings.pinAutoLockMinutes) <= 0) merged.settings.pinAutoLockMinutes = 15;
  if (!merged.settings.pinHash || !merged.settings.pinSalt) merged.settings.pinEnabled = false;
  return merged;
}
function loadState() {
  try {
    return normalizeState(JSON.parse(localStorage.getItem(storageKey) || "{}"));
  } catch {
    return defaultState();
  }
}
function saveState() {
  localStorage.setItem(storageKey, JSON.stringify(state));
  updateStorageStatus();
}
function updateStorageStatus() {
  const count = (state.issues || []).length;
  const pocCount = (state.pocs || []).length;
  const bldgCount = (state.buildings || []).length;
  const last = state.settings?.lastBackupAt ? ` · last backup ${new Date(state.settings.lastBackupAt).toLocaleString()}` : " · no backup yet";
  qs("#storageStatus").textContent = `${count} issue item${count === 1 ? "" : "s"} · ${pocCount} POC${pocCount === 1 ? "" : "s"} · ${bldgCount} building${bldgCount === 1 ? "" : "s"}${last}`;
}
function escapeHTML(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
}

function randomSalt() {
  if (window.crypto?.getRandomValues) {
    const arr = new Uint32Array(4);
    window.crypto.getRandomValues(arr);
    return [...arr].map(n => n.toString(16).padStart(8, "0")).join("");
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
}
function fallbackHash(str) {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}
async function hashPin(pin, salt) {
  const material = `${salt}:${pin}`;
  if (window.crypto?.subtle && window.TextEncoder) {
    const bytes = new TextEncoder().encode(material);
    const digest = await window.crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2,"0")).join("");
  }
  return fallbackHash(material);
}
function isPinConfigured() {
  return !!(state.settings?.pinEnabled && state.settings?.pinHash && state.settings?.pinSalt);
}
function updateLockButton() {
  const btn = qs("#lockNowBtn");
  if (!btn) return;
  btn.classList.toggle("hidden", !isPinConfigured() || !isUnlocked);
}
function showLockScreen(message="") {
  const screen = qs("#lockScreen");
  if (!screen) return;
  if (!isPinConfigured() || isUnlocked) {
    screen.classList.add("hidden");
    document.body.classList.remove("locked");
    updateLockButton();
    return;
  }
  const dots = [0,1,2,3].map(i => `<span class="pin-dot ${pinEntry.length > i ? "filled" : ""}"></span>`).join("");
  screen.innerHTML = `
    <div class="lock-card">
      <div class="kicker">PIN Required</div>
      <h1>Building Manager Battle Binder</h1>
      <p>Enter your 4-digit PIN to unlock this personal binder on this browser.</p>
      <div class="pin-dots" aria-hidden="true">${dots}</div>
      <div class="pin-pad">
        ${[1,2,3,4,5,6,7,8,9].map(n => `<button type="button" data-pin="${n}">${n}</button>`).join("")}
        <button type="button" class="ghost" data-pin="clear">Clear</button>
        <button type="button" data-pin="0">0</button>
        <button type="button" class="ghost" data-pin="back">⌫</button>
      </div>
      <div class="lock-error">${escapeHTML(message || "")}</div>
      <div class="lock-meta">Privacy lock only. Backups remain readable JSON unless you store them securely.</div>
    </div>
  `;
  screen.classList.remove("hidden");
  document.body.classList.add("locked");
  updateLockButton();
  qsa("[data-pin]", screen).forEach(btn => btn.addEventListener("click", () => handlePinPad(btn.dataset.pin)));
}
async function handlePinPad(value) {
  if (value === "clear") pinEntry = "";
  else if (value === "back") pinEntry = pinEntry.slice(0, -1);
  else if (/^\d$/.test(value) && pinEntry.length < 4) pinEntry += value;
  if (pinEntry.length === 4) {
    const entered = await hashPin(pinEntry, state.settings.pinSalt);
    if (entered === state.settings.pinHash) {
      unlockApp();
      return;
    }
    pinEntry = "";
    showLockScreen("Incorrect PIN. Try again.");
    return;
  }
  showLockScreen();
}
function lockApp() {
  if (!isPinConfigured()) return;
  isUnlocked = false;
  pinEntry = "";
  showLockScreen();
}
function unlockApp() {
  isUnlocked = true;
  pinEntry = "";
  qs("#lockScreen")?.classList.add("hidden");
  document.body.classList.remove("locked");
  updateLockButton();
  resetAutoLockTimer();
}
function getAutoLockMs() {
  const mins = Math.max(1, Number(state.settings.pinAutoLockMinutes || 15));
  return mins * 60 * 1000;
}
function resetAutoLockTimer() {
  if (lockTimer) clearTimeout(lockTimer);
  if (!isPinConfigured() || !isUnlocked) return;
  lockTimer = setTimeout(() => lockApp(), getAutoLockMs());
}
async function setNewPin(pin) {
  const salt = randomSalt();
  const hash = await hashPin(pin, salt);
  state.settings.pinEnabled = true;
  state.settings.pinSalt = salt;
  state.settings.pinHash = hash;
  saveState();
  isUnlocked = true;
  updateLockButton();
  resetAutoLockTimer();
}
async function verifyCurrentPin(pin) {
  if (!isPinConfigured()) return true;
  const hash = await hashPin(pin, state.settings.pinSalt);
  return hash === state.settings.pinHash;
}
function pinModal(message, title="PIN Verification") {
  if (!isPinConfigured()) return Promise.resolve(true);
  return new Promise(resolve => {
    const overlay = document.createElement("div");
    overlay.className = "pin-modal";
    overlay.innerHTML = `
      <div class="pin-modal-card">
        <div class="kicker">${escapeHTML(title)}</div>
        <h2>Enter PIN</h2>
        <p>${escapeHTML(message || "Enter your PIN to continue.")}</p>
        <input id="pinModalInput" type="password" inputmode="numeric" maxlength="4" autocomplete="current-password" placeholder="4-digit PIN">
        <div class="lock-error" id="pinModalError"></div>
        <div class="toolbar">
          <button type="button" id="pinModalConfirm">Continue</button>
          <button type="button" class="ghost" id="pinModalCancel">Cancel</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const input = qs("#pinModalInput", overlay);
    const error = qs("#pinModalError", overlay);
    const cleanup = value => { overlay.remove(); resolve(value); };
    const submit = async () => {
      const pin = (input.value || "").trim();
      if (!/^\d{4}$/.test(pin)) { error.textContent = "Enter a 4-digit PIN."; return; }
      const ok = await verifyCurrentPin(pin);
      if (!ok) { error.textContent = "Incorrect PIN."; input.value = ""; input.focus(); return; }
      cleanup(true);
    };
    qs("#pinModalConfirm", overlay).addEventListener("click", submit);
    qs("#pinModalCancel", overlay).addEventListener("click", () => cleanup(false));
    input.addEventListener("keydown", e => { if (e.key === "Enter") submit(); if (e.key === "Escape") cleanup(false); });
    setTimeout(() => input.focus(), 50);
  });
}
async function requirePinForExport(label="export data") {
  if (!isPinConfigured()) return true;
  const ok = await pinModal(`Enter your PIN to ${label}.`, "Export Protection");
  if (!ok) alert("Export cancelled. PIN verification is required.");
  return ok;
}
function setupAutoLockActivityWatch() {
  ["click", "keydown", "touchstart", "mousemove", "scroll"].forEach(evt => {
    window.addEventListener(evt, () => {
      if (isUnlocked) resetAutoLockTimer();
    }, {passive:true});
  });
}
function stripHTML(v) {
  return String(v || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
function setView(view) {
  currentView = view;
  qsa(".nav").forEach(b => b.classList.toggle("active", b.dataset.view === view));
  searchInput.value = "";
  render();
}
qsa(".nav").forEach(b => b.addEventListener("click", () => setView(b.dataset.view)));
qs("#clearSearch").addEventListener("click", () => { searchInput.value = ""; render(); });
searchInput.addEventListener("input", () => render());

function render() {
  const query = searchInput.value.trim().toLowerCase();
  if (query) return renderSearch(query);
  if (currentView === "dashboard") return renderDashboard();
  if (currentView === "quick") return renderQuick();
  if (currentView === "binder") return renderBinderList();
  if (currentView === "checklists") return renderChecklists();
  if (currentView === "issues") return renderIssues();
  if (currentView === "directory") return renderDirectory();
  if (currentView === "brief") return renderBrief();
  if (currentView === "refs") return renderReferences();
  if (currentView === "settings") return renderSettings();
}

function renderDashboard() {
  const open = state.issues.filter(i => i.status !== "Closed").length;
  const urgent = state.issues.filter(i => ["Emergency","Urgent"].includes(i.priority) && i.status !== "Closed").length;
  app.innerHTML = `
    <div class="grid two">
      <div class="card">
        <div class="kicker">Operating Principle</div>
        <div class="big">Capture. Route. Track. Verify. Analyze.</div>
        <p>This app is your personal electronic binder. It supports your situational awareness and preparation. It does not replace official Marine Corps, ISN, government, or local SOP processes.</p>
        <div class="pillrow">
          ${["typhoon","trash","mold","HVAC","power","water","RACI","commander"].map(x => `<span class="pill" data-search="${x}">${x}</span>`).join("")}
        </div>
      </div>
      <div class="card">
        <div class="kicker">Full Data Backup</div>
        <div class="big">One button backup</div>
        <p class="muted">Downloads one JSON file with tracker items, checklists, POCs, buildings, and settings. Reminder is set for every ${escapeHTML(state.settings.backupReminderHours || 2)} hours while the app is open.</p>
        <div class="toolbar">
          <button class="good" onclick="exportFullBackup()">Back Up Everything</button>
          <button class="ghost" onclick="setView('settings')">Restore / Settings</button>
        </div>
      </div>
      <div class="card">
        <div class="kicker">Local No-PII Tracker</div>
        <div class="big">${open} open / ${urgent} urgent</div>
        <p class="muted">Track only non-PII personal follow-up data: building, general location, official request number, issue category, status, and next action.</p>
        <button onclick="setView('issues')">Open Tracker</button>
      </div>
    </div>
    <div class="grid three" style="margin-top:16px">
      <div class="card">
        <h2>Quick Cards</h2>
        <p>Use when something is urgent, safety-related, or command-sensitive.</p>
        <button onclick="setView('quick')">Open Quick Cards</button>
      </div>
      <div class="card">
        <h2>Commander Brief</h2>
        <p>Generate a simple update for your ISN chain or commander-level visibility.</p>
        <button onclick="setView('brief')">Build Brief</button>
      </div>
      <div class="card">
        <h2>References</h2>
        <p>Fast access to MCOs, MARADMINs, MCICOM UH, QSRMax, safety, security, environmental, and typhoon references.</p>
        <button onclick="setView('refs')">Open References</button>
      </div>
      <div class="card">
        <h2>POCs & Buildings</h2>
        <p>Maintain your local ISN chain, command chain, duty phones, and building master list.</p>
        <button onclick="setView('directory')">Open Directory</button>
      </div>
    </div>
  `;
  qsa(".pill").forEach(p => p.addEventListener("click", () => { searchInput.value = p.dataset.search; render(); }));
}

function renderSearch(query) {
  const results = [];
  for (const c of QUICK_CARDS) {
    const blob = [c.title, c.level, ...(c.do||[]), ...(c.notify||[]), ...(c.dont||[])].join(" ").toLowerCase();
    if (blob.includes(query)) results.push({type:"Quick Card", title:c.title, html:quickCardHTML(c)});
  }
  for (const s of BINDER_SECTIONS) {
    const blob = (s.title + " " + stripHTML(s.html)).toLowerCase();
    if (blob.includes(query)) results.push({type:"Binder", title:s.title, html:`<div class="detail">${s.html}</div>`});
  }
  for (const r of REFERENCES) {
    const blob = (r.title + " " + r.covers).toLowerCase();
    if (blob.includes(query)) results.push({type:"Reference", title:r.title, html:refHTML(r)});
  }
  for (const p of (state.pocs || [])) {
    const blob = [p.chain, p.role, p.name, p.organization, p.location, p.email, p.phone, p.dutyPhone, p.notes].join(" ").toLowerCase();
    if (blob.includes(query)) results.push({type:"POC", title:`${p.chain || "POC"} - ${p.role || "Role"}`, html:`<div class="detail"><p><b>Name:</b> ${escapeHTML(p.name || "Not specified")}</p><p><b>Organization:</b> ${escapeHTML(p.organization || "Not specified")}</p><p><b>Location:</b> ${escapeHTML(p.location || "Not specified")}</p><p><b>Email:</b> ${escapeHTML(p.email || "Not specified")}</p><p><b>Phone:</b> ${escapeHTML(p.phone || "Not specified")}</p><p><b>Duty phone:</b> ${escapeHTML(p.dutyPhone || "Not specified")}</p></div>`});
  }
  for (const b of (state.buildings || [])) {
    const blob = [b.number, b.camp, b.unit, b.location, b.grid, b.floors, b.rooms, b.pocs, b.notes].join(" ").toLowerCase();
    if (blob.includes(query)) results.push({type:"Building", title:`Bldg ${b.number || "Not specified"}`, html:`<div class="detail"><p><b>Camp/base:</b> ${escapeHTML(b.camp || "Not specified")}</p><p><b>Unit:</b> ${escapeHTML(b.unit || "Not specified")}</p><p><b>Location:</b> ${escapeHTML(b.location || "Not specified")}</p><p><b>Grid/map:</b> ${escapeHTML(b.grid || "Not specified")}</p><p><b>Floors/rooms:</b> ${escapeHTML(b.floors || "?")} / ${escapeHTML(b.rooms || "?")}</p></div>`});
  }
  app.innerHTML = `
    <div class="card">
      <div class="kicker">Search Results</div>
      <div class="big">${results.length} result${results.length === 1 ? "" : "s"} for “${escapeHTML(query)}”</div>
      <p class="muted">Search scans quick cards, binder content, checklists, and references.</p>
    </div>
    <div class="grid" style="margin-top:16px">
      ${results.length ? results.map(r => `<div class="card"><span class="badge">${escapeHTML(r.type)}</span><h2>${escapeHTML(r.title)}</h2>${r.html}</div>`).join("") : `<div class="card"><p>No matches. Try a broader term like <b>water</b>, <b>power</b>, <b>safety</b>, <b>commander</b>, or <b>work order</b>.</p></div>`}
    </div>
  `;
}

function quickCardHTML(c) {
  return `
    <p><span class="badge warn">${escapeHTML(c.level)}</span></p>
    <h3>Do</h3><ul>${c.do.map(x => `<li>${escapeHTML(x)}</li>`).join("")}</ul>
    <h3>Notify</h3><ul>${c.notify.map(x => `<li>${escapeHTML(x)}</li>`).join("")}</ul>
    <h3>Do not</h3><ul>${c.dont.map(x => `<li>${escapeHTML(x)}</li>`).join("")}</ul>
  `;
}
function renderQuick() {
  app.innerHTML = `
    <div class="card">
      <div class="kicker">Quick Reaction Cards</div>
      <div class="big">Use these when the building talks back.</div>
      <p class="muted">Life/safety first. Official systems first. Document facts. Escalate through the right chain.</p>
    </div>
    <div class="grid two" style="margin-top:16px">
      ${QUICK_CARDS.map(c => `<div class="card">${quickCardHTML(c).replace("<p>", `<h2>${escapeHTML(c.title)}</h2><p>`)}</div>`).join("")}
    </div>
  `;
}

function renderBinderList() {
  app.innerHTML = `
    <div class="grid two">
      <div class="card">
        <div class="kicker">Binder Tabs</div>
        <div class="big">${BINDER_SECTIONS.length} sections</div>
        <p class="muted">Open a section, search across all tabs, or print selected pages from your browser.</p>
      </div>
      <div class="card">
        <h2>Best first reads</h2>
        <ul>
          <li>Quick Reaction Cards</li>
          <li>Role, Authority, and Boundaries</li>
          <li>RACI / Ownership Matrix</li>
          <li>Escalation Triggers and Timelines</li>
          <li>Commander / ISN Brief Template</li>
        </ul>
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="section-list">
        ${BINDER_SECTIONS.map((s, idx) => `<div class="section-link" data-section="${idx}"><span>${escapeHTML(s.title)}</span><span class="badge">Open</span></div>`).join("")}
      </div>
    </div>
  `;
  qsa(".section-link").forEach(el => el.addEventListener("click", () => renderSection(Number(el.dataset.section))));
}
function renderSection(idx) {
  const s = BINDER_SECTIONS[idx];
  app.innerHTML = `
    <div class="toolbar">
      <button class="ghost" onclick="renderBinderList()">← Back to tabs</button>
      <button class="ghost" onclick="window.print()">Print</button>
    </div>
    <div class="card detail">
      <h1>${escapeHTML(s.title)}</h1>
      ${s.html}
    </div>
  `;
}

function checklistKey(id, idx){ return `${id}.${idx}`; }
function renderChecklists() {
  app.innerHTML = `
    <div class="card">
      <div class="kicker">Interactive Checklists</div>
      <div class="big">Daily discipline beats emergency improvisation.</div>
      <p class="muted">Checklist progress saves only on this device/browser.</p>
      <div class="toolbar"><button class="ghost" id="resetChecks">Reset all checklist marks</button></div>
    </div>
    <div class="grid two" style="margin-top:16px">
      ${DEFAULT_CHECKLISTS.map(cl => {
        const completed = cl.items.filter((_, idx) => !!state.checklist[checklistKey(cl.id, idx)]).length;
        return `
        <div class="card checklist-card">
          <div class="checklist-header">
            <div>
              <h2>${escapeHTML(cl.title)}</h2>
              <p class="muted">${completed}/${cl.items.length} complete</p>
            </div>
            <button class="ghost small" data-clear-checklist="${escapeHTML(cl.id)}">Clear this checklist</button>
          </div>
          ${cl.items.map((item, idx) => {
            const key = checklistKey(cl.id, idx);
            const checked = !!state.checklist[key];
            return `<div class="check-item ${checked ? "done" : ""}">
              <input type="checkbox" id="${key}" data-key="${key}" ${checked ? "checked" : ""}>
              <label for="${key}">${escapeHTML(item)}</label>
            </div>`;
          }).join("")}
        </div>
      `}).join("")}
    </div>
  `;
  qsa("input[type=checkbox][data-key]").forEach(cb => cb.addEventListener("change", () => {
    state.checklist[cb.dataset.key] = cb.checked;
    saveState();
    renderChecklists();
  }));
  qsa("button[data-clear-checklist]").forEach(btn => btn.addEventListener("click", () => {
    const id = btn.dataset.clearChecklist;
    const cl = DEFAULT_CHECKLISTS.find(x => x.id === id);
    const title = cl ? cl.title : "this checklist";
    if(confirm(`Clear marks for ${title} only?`)) {
      for (const key of Object.keys(state.checklist)) {
        if (key.startsWith(`${id}.`)) delete state.checklist[key];
      }
      saveState();
      renderChecklists();
    }
  }));
  qs("#resetChecks").addEventListener("click", () => {
    if(confirm("Reset all checklist marks on this device?")) {
      state.checklist = {};
      saveState();
      renderChecklists();
    }
  });
}

function todayISO(){ return new Date().toISOString().slice(0,10); }

function issueTitle(i) {
  const building = i.building ? `Bldg ${i.building}` : "Building not specified";
  const category = i.category || "Issue";
  const location = i.location ? ` - ${i.location}` : "";
  return `${building} - ${category}${location}`;
}

function cleanLine(v, fallback="Not specified") {
  const text = String(v ?? "").replace(/\s+/g, " ").trim();
  return text || fallback;
}

function issueReportText(i) {
  return `Building Manager Issue Update

Issue: ${issueTitle(i)}
Date reported/observed: ${cleanLine(i.reportedDate || (i.created || "").slice(0,10))}
Official system: ${cleanLine(i.officialSystem || state.settings?.officialSystem || "QSRMax/USMCMax")}
Official request / WO #: ${cleanLine(i.wo)}

Priority: ${cleanLine(i.priority)}
Urgency trigger: ${cleanLine(i.trigger)}
Category: ${cleanLine(i.category)}
Location type: ${cleanLine(i.locationType)}
Building: ${cleanLine(i.building)}
General location: ${cleanLine(i.location)}
Issue source: ${cleanLine(i.source)}
Owner / next agency: ${cleanLine(i.owner)}
Status: ${cleanLine(i.status)}
Access needed: ${cleanLine(i.accessNeeded)}
Recurring issue: ${cleanLine(i.recurring)}
Closure verified: ${cleanLine(i.verified)}
Follow-up date: ${cleanLine(i.due)}

Next action:
${cleanLine(i.next, "None entered")}

Notes, no PII:
${cleanLine(i.notes, "None entered")}

Privacy note: This update is intentionally limited to non-PII facility/work-order information. Official reporting remains through the approved maintenance process.`;
}

function weeklySnapshotText() {
  const issues = state.issues || [];
  const open = issues.filter(i => i.status !== "Closed");
  const urgent = open.filter(i => ["Emergency","Urgent"].includes(i.priority));
  const byCategory = countBy(open, "category");
  const byBuilding = countBy(open, "building");
  const aging = open.filter(i => daysOld(i.reportedDate || i.created) >= 14);
  const lines = open.slice(0, 25).map((i, idx) => `${idx+1}. ${issueTitle(i)} | ${cleanLine(i.priority)} | ${cleanLine(i.status)} | WO: ${cleanLine(i.wo)} | Next: ${cleanLine(i.next, "None entered")} | Follow-up: ${cleanLine(i.due)}`);
  return `Building Manager Weekly Snapshot
Date: ${todayISO()}
Official system: ${state.settings?.officialSystem || "QSRMax/USMCMax"}

BLUF:
- Open local follow-up items: ${open.length}
- Emergency/Urgent open items: ${urgent.length}
- Items aging 14+ days: ${aging.length}
- Closed local items retained in app: ${issues.length - open.length}

Open items by category:
${formatCounts(byCategory)}

Open items by building:
${formatCounts(byBuilding)}

Priority items:
${urgent.length ? urgent.map((i, idx) => `${idx+1}. ${issueTitle(i)} | WO: ${cleanLine(i.wo)} | Next: ${cleanLine(i.next, "None entered")}`).join("\n") : "None identified in the local tracker."}

Aging 14+ days:
${aging.length ? aging.map((i, idx) => `${idx+1}. ${issueTitle(i)} | Reported: ${cleanLine(i.reportedDate || (i.created || "").slice(0,10))} | Status: ${cleanLine(i.status)} | Next: ${cleanLine(i.next, "None entered")}`).join("\n") : "None identified in the local tracker."}

Open item details:
${lines.length ? lines.join("\n") : "No open local tracker items."}

Privacy note: This snapshot is generated from the personal no-PII tracker and does not replace official QSRMax/USMCMax, ISN, government, or local SOP reporting.`;
}

function countBy(items, field) {
  return items.reduce((acc, i) => {
    const key = cleanLine(i[field], "Not specified");
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}
function formatCounts(obj) {
  const entries = Object.entries(obj).sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0]));
  return entries.length ? entries.map(([k,v]) => `- ${k}: ${v}`).join("\n") : "- None";
}
function daysOld(v) {
  if(!v) return 0;
  const d = new Date(v);
  if(Number.isNaN(d.getTime())) return 0;
  return Math.floor((Date.now() - d.getTime()) / 86400000);
}

async function copyText(text, label="Text") {
  try {
    await navigator.clipboard.writeText(text);
    alert(`${label} copied.`);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    document.execCommand("copy");
    ta.remove();
    alert(`${label} copied.`);
  }
}

function downloadText(filename, text) {
  const blob = new Blob([text], {type:"text/plain;charset=utf-8"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function prepareMail(subject, body) {
  const url = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  if (url.length > 7500) {
    copyText(body, "Email body");
    alert("This email is long, so I copied the body instead. Paste it into your email app and add recipients manually.");
    return;
  }
  window.location.href = url;
}

function slug(v) {
  return String(v || "item").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/(^-|-$)/g,"").slice(0,60) || "item";
}

function renderIssues() {
  const rows = state.issues.map((i, idx) => `
    <tr>
      <td>${escapeHTML(i.priority)}</td>
      <td>${escapeHTML(i.category)}</td>
      <td>${escapeHTML(i.building)}</td>
      <td>${escapeHTML(i.location)}</td>
      <td>${escapeHTML(i.wo)}</td>
      <td>${escapeHTML(i.status)}</td>
      <td>${escapeHTML(i.next)}</td>
      <td>${escapeHTML(i.due)}</td>
      <td>
        <div class="row-actions">
          <button class="ghost" onclick="copyIssue(${idx})">Copy</button>
          <button class="ghost" onclick="emailIssue(${idx})">Email</button>
          <button class="ghost" onclick="exportIssueTxt(${idx})">TXT</button>
          <button class="ghost" onclick="closeIssue(${idx})">Close</button>
          <button class="danger" onclick="deleteIssue(${idx})">Delete</button>
        </div>
      </td>
    </tr>
  `).join("");
  app.innerHTML = `
    <div class="notice"><b>No PII rule:</b> Do not enter resident names, personal phone numbers, personal emails, medical facts, disciplinary allegations, CAC/DBIDS data, or sensitive photos. Use official systems for official reporting.</div>
    <div class="card">
      <div class="kicker">No-PII Personal Tracker</div>
      <div class="big">Track follow-up, not people.</div>
      <p class="muted">New buttons let you copy an item, open a manual email draft, export one item as TXT, or generate a weekly snapshot. Nothing sends automatically.</p>
      <form id="issueForm" class="form-grid">
        <label>Date reported/observed<input name="reportedDate" type="date" value="${todayISO()}"></label>
        <label>Official system<select name="officialSystem"><option>QSRMax/USMCMax</option><option>Phone / trouble desk</option><option>Email coordination</option><option>Observed / pending official request</option><option>Other approved process</option></select></label>
        <label>Priority<select name="priority"><option>Routine</option><option>Urgent</option><option>Emergency</option><option>Trend</option></select></label>
        <label>Urgency trigger<select name="trigger"><option>Routine</option><option>Safety</option><option>Habitability</option><option>Security</option><option>Sanitation</option><option>Environmental</option><option>Commander interest</option><option>Recurring issue</option></select></label>
        <label>Category<select name="category">${["HVAC","Plumbing/Water","Electrical/Power","Trash/Sanitation","Mold/Moisture","Pest","Laundry/Appliance","Security/Locks","Fire/Life Safety","Typhoon/Weather","Other"].map(x=>`<option>${x}</option>`).join("")}</select></label>
        <label>Location type<select name="locationType"><option>Room</option><option>Common area</option><option>Exterior</option><option>Laundry</option><option>Trash area</option><option>Mechanical/utility</option><option>Stairwell/hallway</option><option>Other</option></select></label>
        <label>Building<input name="building" type="text" placeholder="Building number only"></label>
        <label>General location<input name="location" type="text" placeholder="Common area, floor, exterior, or room number if authorized"></label>
        <label>Issue source<select name="source"><option>Observed by BM</option><option>Resident reported through official process</option><option>Unit POC</option><option>Inspection</option><option>Contractor/vendor</option><option>ISN leadership</option><option>Other</option></select></label>
        <label>Owner / next agency<select name="owner"><option>Unknown / determine owner</option><option>ISN</option><option>Public Works / facilities</option><option>UH / Housing</option><option>Contractor/vendor</option><option>Unit command</option><option>PMO / Fire / Emergency</option><option>Environmental / Safety</option></select></label>
        <label>Official request / WO #<input name="wo" type="text" placeholder="QSRMax/USMCMax or local WO number"></label>
        <label>Status<select name="status"><option>Open</option><option>Waiting on owner</option><option>Pending access</option><option>Pending parts</option><option>Escalated</option><option>Closed</option></select></label>
        <label>Access needed<select name="accessNeeded"><option>Unknown</option><option>No</option><option>Yes - coordinate through approved process</option></select></label>
        <label>Recurring issue<select name="recurring"><option>No</option><option>Yes</option><option>Unknown</option></select></label>
        <label>Closure verified<select name="verified"><option>No</option><option>Yes</option><option>Not applicable</option></select></label>
        <label>Follow-up date<input name="due" type="date"></label>
        <label class="full">Next action<input name="next" type="text" placeholder="The next concrete follow-up"></label>
        <label class="full">Notes, no PII<textarea name="notes" placeholder="Facts only. No names, phone numbers, medical info, disciplinary allegations, or personal details."></textarea></label>
        <div class="full toolbar"><button type="submit">Add Item</button><button type="button" class="ghost" id="copyWeekly">Copy Weekly Snapshot</button><button type="button" class="ghost" id="emailWeekly">Prepare Weekly Email</button><button type="button" class="ghost" id="exportWeekly">Export Weekly TXT</button><button type="button" class="ghost" id="exportIssues">Export JSON</button><button type="button" class="ghost" id="importIssues">Import JSON</button><button type="button" class="danger" id="clearIssues">Clear All</button></div>
      </form>
    </div>
    <div class="card" style="margin-top:16px">
      <h2>Issue Log</h2>
      <div class="table-wrap"><table><thead><tr><th>Priority</th><th>Category</th><th>Building</th><th>Location</th><th>WO #</th><th>Status</th><th>Next Action</th><th>Follow-up</th><th>Actions</th></tr></thead><tbody>${rows || `<tr><td colspan="9">No local items yet.</td></tr>`}</tbody></table></div>
    </div>
  `;
  qs("#issueForm").addEventListener("submit", e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const item = Object.fromEntries(fd.entries());
    item.created = new Date().toISOString();
    state.issues.unshift(item);
    saveState();
    renderIssues();
  });
  qs("#copyWeekly").addEventListener("click", () => copyText(weeklySnapshotText(), "Weekly snapshot"));
  qs("#emailWeekly").addEventListener("click", () => prepareMail(`Building Manager Weekly Snapshot - ${todayISO()}`, weeklySnapshotText()));
  qs("#exportWeekly").addEventListener("click", async () => { if (await requirePinForExport("export the weekly snapshot")) downloadText(`bm-weekly-snapshot-${todayISO()}.txt`, weeklySnapshotText()); });
  qs("#exportIssues").addEventListener("click", exportData);
  qs("#importIssues").addEventListener("click", importData);
  qs("#clearIssues").addEventListener("click", () => {
    if(confirm("Clear all local issue log items on this device?")) {
      state.issues = [];
      saveState();
      renderIssues();
    }
  });
}
window.closeIssue = function(idx) {
  state.issues[idx].status = "Closed";
  state.issues[idx].verified = state.issues[idx].verified || "No";
  saveState();
  renderIssues();
}
window.deleteIssue = function(idx) {
  if(confirm("Delete this local item?")) {
    state.issues.splice(idx,1);
    saveState();
    renderIssues();
  }
}
window.copyIssue = function(idx) {
  copyText(issueReportText(state.issues[idx]), "Issue update");
}
window.emailIssue = function(idx) {
  const i = state.issues[idx];
  prepareMail(`Building Manager Issue Update - ${issueTitle(i)}`, issueReportText(i));
}
window.exportIssueTxt = async function(idx) {
  if (!(await requirePinForExport("export this issue record"))) return;
  const i = state.issues[idx];
  downloadText(`bm-issue-${slug(i.building)}-${slug(i.category)}-${todayISO()}.txt`, issueReportText(i));
}
function backupCounts() {
  return {
    issues: (state.issues || []).length,
    openIssues: (state.issues || []).filter(i => i.status !== "Closed").length,
    checklistMarks: Object.values(state.checklist || {}).filter(Boolean).length,
    pocs: (state.pocs || []).length,
    buildings: (state.buildings || []).length
  };
}
function backupPayload() {
  return {
    app: "BM Battle Binder",
    version: "1.5",
    exportedAt: new Date().toISOString(),
    storageKey,
    counts: backupCounts(),
    data: state
  };
}
function downloadJSON(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], {type:"application/json"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
function backupFilename() {
  const stamp = new Date().toISOString().replace(/[:]/g,"-").replace(/\..+/,"");
  return `bm-battle-binder-full-backup-${stamp}.json`;
}
async function exportFullBackup() {
  if (!(await requirePinForExport("download a full backup"))) return;
  const now = new Date().toISOString();
  state.settings.lastBackupAt = now;
  state.settings.lastBackupPromptAt = now;
  saveState();
  downloadJSON(backupFilename(), backupPayload());
  alert("Full backup downloaded. Save the JSON file somewhere safe before moving to another computer/browser.");
}
async function exportData() {
  await exportFullBackup();
}
async function importData() {
  if (isPinConfigured() && !(await pinModal("Enter your PIN before restoring backup data.", "Restore Protection"))) return;
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json";
  input.onchange = async () => {
    const file = input.files[0];
    if(!file) return;
    const text = await file.text();
    try {
      const imported = JSON.parse(text);
      const importedData = imported.data || imported;
      const normalized = normalizeState(importedData);
      if(!confirm("Restore will replace local app data on this device/browser. Continue?")) return;
      Object.keys(state).forEach(k => delete state[k]);
      Object.assign(state, normalized);
      state.settings.lastBackupPromptAt = new Date().toISOString();
      saveState();
      render();
      alert("Backup restored on this device/browser.");
    } catch(e) {
      alert("Restore failed. File was not valid JSON or not a BM Battle Binder backup.");
    }
  };
  input.click();
}


function csvEscape(v) {
  const text = String(v ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
function rowsToCSV(headers, rows) {
  return [headers.map(csvEscape).join(","), ...rows.map(r => headers.map(h => csvEscape(r[h] || "")).join(","))].join("\n");
}
function pocLine(p, idx) {
  return `${idx+1}. [${cleanLine(p.chain)}] ${cleanLine(p.role)} | ${cleanLine(p.name)} | ${cleanLine(p.organization)} | Loc: ${cleanLine(p.location)} | Email: ${cleanLine(p.email)} | Phone: ${cleanLine(p.phone)} | Duty: ${cleanLine(p.dutyPhone)} | Notes: ${cleanLine(p.notes, "None")}`;
}
function buildingLine(b, idx) {
  return `${idx+1}. Bldg ${cleanLine(b.number)} | Camp/Base: ${cleanLine(b.camp)} | Unit: ${cleanLine(b.unit)} | Location: ${cleanLine(b.location)} | Grid/Map: ${cleanLine(b.grid)} | Floors: ${cleanLine(b.floors)} | Rooms: ${cleanLine(b.rooms)} | POCs: ${cleanLine(b.pocs)} | Notes: ${cleanLine(b.notes, "None")}`;
}
function pocDirectoryText() {
  const pocs = state.pocs || [];
  const grouped = ["ISN", "Command", "Support / External", "Other"].map(chain => {
    const items = pocs.filter(p => (p.chain || "Other") === chain);
    return `${chain} POCs:\n${items.length ? items.map(pocLine).join("\n") : "None entered."}`;
  }).join("\n\n");
  return `Building Manager POC Directory\nDate: ${todayISO()}\n\n${grouped}\n\nPrivacy note: Store work-related contacts only. Do not enter resident personal information.`;
}
function buildingDirectoryText() {
  const buildings = state.buildings || [];
  return `Building Manager Building Master List\nDate: ${todayISO()}\n\n${buildings.length ? buildings.map(buildingLine).join("\n") : "No buildings entered."}\n\nNote: Grid/map entries are local working references for your personal binder. Verify official grids/locations with local maps/SOPs.`;
}
function masterDirectoryText() {
  return `${pocDirectoryText()}\n\n----------------------------------------\n\n${buildingDirectoryText()}`;
}
async function exportPOCCSV() {
  if (!(await requirePinForExport("export the POC directory"))) return;
  const headers = ["chain","role","name","organization","location","email","phone","dutyPhone","notes"];
  downloadText(`bm-poc-directory-${todayISO()}.csv`, rowsToCSV(headers, state.pocs || []));
}
async function exportBuildingCSV() {
  if (!(await requirePinForExport("export the building list"))) return;
  const headers = ["number","camp","unit","location","grid","floors","rooms","pocs","notes"];
  downloadText(`bm-building-list-${todayISO()}.csv`, rowsToCSV(headers, state.buildings || []));
}
function renderDirectory() {
  const pocs = state.pocs || [];
  const buildings = state.buildings || [];
  const pocRows = pocs.map((p, idx) => `
    <tr>
      <td>${escapeHTML(p.chain)}</td>
      <td>${escapeHTML(p.role)}</td>
      <td>${escapeHTML(p.name)}</td>
      <td>${escapeHTML(p.organization)}</td>
      <td>${escapeHTML(p.location)}</td>
      <td>${p.email ? `<a href="mailto:${escapeHTML(p.email)}">${escapeHTML(p.email)}</a>` : ""}</td>
      <td>${p.phone ? `<a href="tel:${escapeHTML(p.phone)}">${escapeHTML(p.phone)}</a>` : ""}</td>
      <td>${p.dutyPhone ? `<a href="tel:${escapeHTML(p.dutyPhone)}">${escapeHTML(p.dutyPhone)}</a>` : ""}</td>
      <td><div class="row-actions"><button class="ghost" onclick="copyPOC(${idx})">Copy</button><button class="danger" onclick="deletePOC(${idx})">Delete</button></div></td>
    </tr>
  `).join("");
  const buildingRows = buildings.map((b, idx) => `
    <tr>
      <td>${escapeHTML(b.number)}</td>
      <td>${escapeHTML(b.camp)}</td>
      <td>${escapeHTML(b.unit)}</td>
      <td>${escapeHTML(b.location)}</td>
      <td>${escapeHTML(b.grid)}</td>
      <td>${escapeHTML(b.floors)}</td>
      <td>${escapeHTML(b.rooms)}</td>
      <td>${escapeHTML(b.pocs)}</td>
      <td><div class="row-actions"><button class="ghost" onclick="copyBuilding(${idx})">Copy</button><button class="danger" onclick="deleteBuilding(${idx})">Delete</button></div></td>
    </tr>
  `).join("");
  app.innerHTML = `
    <div class="notice"><b>Local-only directory:</b> Store work-related POCs and building master data only. Do not enter resident names, personal resident contact info, medical details, disciplinary allegations, CAC/DBIDS data, or sensitive security details.</div>
    <div class="grid two">
      <div class="card">
        <div class="kicker">POCs & Buildings</div>
        <div class="big">${pocs.length} POCs · ${buildings.length} buildings</div>
        <p class="muted">Use this as your master contact/location directory for ISN chain, command chain, duty desks, and assigned buildings.</p>
        <div class="toolbar">
          <button class="ghost" id="copyDirectory">Copy All</button>
          <button class="ghost" id="exportDirectoryTxt">Export All TXT</button>
          <button class="ghost" id="exportPocCsv">Export POCs CSV</button>
          <button class="ghost" id="exportBuildingCsv">Export Buildings CSV</button>
        </div>
      </div>
      <div class="card">
        <h2>Suggested command roles</h2>
        <p class="muted">CO, XO, SgtMaj, 1stSgt, Company Gunny, OOD, SDO, Barracks NCO, S-4/facilities, duty hut.</p>
        <p class="muted">Suggested ISN roles: Lead BM, Asset Property Manager, Deputy PM, PM, HR/recruiter, FSO/security.</p>
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <h2>Add POC</h2>
      <form id="pocForm" class="form-grid">
        <label>Chain<select name="chain"><option>ISN</option><option>Command</option><option>Support / External</option><option>Other</option></select></label>
        <label>Role / billet<select name="role"><option>Lead Building Manager</option><option>Asset Property Manager</option><option>Deputy Project Manager</option><option>Project Manager</option><option>Recruiter / HR</option><option>FSO / Security</option><option>Commanding Officer</option><option>Executive Officer</option><option>Sergeant Major</option><option>First Sergeant</option><option>Company Gunny</option><option>OOD</option><option>SDO</option><option>Barracks NCO</option><option>S-4 / Facilities</option><option>Duty NCO/SNCO</option><option>Public Works / Facilities</option><option>Fire / Safety</option><option>PMO</option><option>Other</option></select></label>
        <label>Name<input name="name" type="text" placeholder="Work POC name"></label>
        <label>Organization / unit<input name="organization" type="text" placeholder="ISN, Bn, Co, shop, section"></label>
        <label>Location<input name="location" type="text" placeholder="Camp, building, office, duty hut"></label>
        <label>Email<input name="email" type="email" placeholder="work email"></label>
        <label>Phone<input name="phone" type="text" placeholder="work phone"></label>
        <label>Duty phone<input name="dutyPhone" type="text" placeholder="OOD/SDO/duty hut if applicable"></label>
        <label class="full">Notes<textarea name="notes" placeholder="Hours, preferred contact method, escalation notes. No resident PII."></textarea></label>
        <div class="full toolbar"><button type="submit">Add POC</button><button type="button" class="ghost" id="clearPocs">Clear POCs</button></div>
      </form>
    </div>
    <div class="card" style="margin-top:16px">
      <h2>POC Directory</h2>
      <div class="table-wrap"><table><thead><tr><th>Chain</th><th>Role</th><th>Name</th><th>Organization</th><th>Location</th><th>Email</th><th>Phone</th><th>Duty</th><th>Actions</th></tr></thead><tbody>${pocRows || `<tr><td colspan="9">No POCs entered yet.</td></tr>`}</tbody></table></div>
    </div>
    <div class="card" style="margin-top:16px">
      <h2>Add Managed Building</h2>
      <form id="buildingForm" class="form-grid">
        <label>Building number<input name="number" type="text" placeholder="Bldg number"></label>
        <label>Camp / base<input name="camp" type="text" placeholder="Camp Foster, Courtney, Hansen, etc."></label>
        <label>Assigned unit<input name="unit" type="text" placeholder="Bn / Company / tenant unit"></label>
        <label>Location description<input name="location" type="text" placeholder="Near..., street, area, landmark"></label>
        <label>Grid / map reference<input name="grid" type="text" placeholder="Grid, map pin, Plus Code, MGRS, or local map note"></label>
        <label>Floors<input name="floors" type="text" placeholder="Example: 3"></label>
        <label>Rooms<input name="rooms" type="text" placeholder="Approx. room count"></label>
        <label>Primary POCs<input name="pocs" type="text" placeholder="Unit POC / barracks NCO / ISN lead"></label>
        <label class="full">Building notes<textarea name="notes" placeholder="Known chronic issues, trash point, laundry location, access notes, risks. No resident PII."></textarea></label>
        <div class="full toolbar"><button type="submit">Add Building</button><button type="button" class="ghost" id="clearBuildings">Clear Buildings</button></div>
      </form>
    </div>
    <div class="card" style="margin-top:16px">
      <h2>Managed Buildings</h2>
      <div class="table-wrap"><table><thead><tr><th>Bldg</th><th>Camp/Base</th><th>Unit</th><th>Location</th><th>Grid/Map</th><th>Floors</th><th>Rooms</th><th>POCs</th><th>Actions</th></tr></thead><tbody>${buildingRows || `<tr><td colspan="9">No buildings entered yet.</td></tr>`}</tbody></table></div>
    </div>
  `;
  qs("#pocForm").addEventListener("submit", e => {
    e.preventDefault();
    const item = Object.fromEntries(new FormData(e.target).entries());
    item.created = new Date().toISOString();
    state.pocs.push(item);
    saveState();
    renderDirectory();
  });
  qs("#buildingForm").addEventListener("submit", e => {
    e.preventDefault();
    const item = Object.fromEntries(new FormData(e.target).entries());
    item.created = new Date().toISOString();
    state.buildings.push(item);
    saveState();
    renderDirectory();
  });
  qs("#copyDirectory").addEventListener("click", () => copyText(masterDirectoryText(), "POC/building directory"));
  qs("#exportDirectoryTxt").addEventListener("click", async () => { if (await requirePinForExport("export the POC/building directory")) downloadText(`bm-directory-${todayISO()}.txt`, masterDirectoryText()); });
  qs("#exportPocCsv").addEventListener("click", exportPOCCSV);
  qs("#exportBuildingCsv").addEventListener("click", exportBuildingCSV);
  qs("#clearPocs").addEventListener("click", () => { if(confirm("Clear all POCs on this device?")) { state.pocs = []; saveState(); renderDirectory(); }});
  qs("#clearBuildings").addEventListener("click", () => { if(confirm("Clear all buildings on this device?")) { state.buildings = []; saveState(); renderDirectory(); }});
}
window.copyPOC = function(idx) { copyText(pocLine(state.pocs[idx], idx), "POC"); }
window.deletePOC = function(idx) { if(confirm("Delete this POC?")) { state.pocs.splice(idx,1); saveState(); renderDirectory(); }}
window.copyBuilding = function(idx) { copyText(buildingLine(state.buildings[idx], idx), "Building record"); }
window.deleteBuilding = function(idx) { if(confirm("Delete this building?")) { state.buildings.splice(idx,1); saveState(); renderDirectory(); }}

function renderBrief() {
  app.innerHTML = `
    <div class="card">
      <div class="kicker">Commander / ISN Brief Builder</div>
      <div class="big">Brief trends, risks, and help needed.</div>
      <p class="muted">Keep commanders out of tiny ticket-level details unless safety, habitability, readiness, morale, or command support is involved.</p>
    </div>
    <div class="card" style="margin-top:16px">
      <form id="briefForm" class="form-grid">
        <label>Date<input name="date" type="date" value="${new Date().toISOString().slice(0,10)}"></label>
        <label>Status<select name="status"><option>Green</option><option>Amber</option><option>Red</option></select></label>
        <label>Buildings covered<input name="buildings" type="text" placeholder="Bldg 1001, 1002, 1003"></label>
        <label>Unit / audience<input name="audience" type="text" placeholder="ISN chain, Bn Cdr, SgtMaj, etc."></label>
        <label>Open WOs<input name="open" type="number" min="0" value="0"></label>
        <label>Aging over 14 days<input name="aging" type="number" min="0" value="0"></label>
        <label class="full">BLUF<textarea name="bluf" placeholder="Overall status and primary concern."></textarea></label>
        <label class="full">Top issues<textarea name="issues" placeholder="1. ...&#10;2. ...&#10;3. ..."></textarea></label>
        <label class="full">Command support needed<textarea name="command" placeholder="Access coordination, resident reminders, cleanliness, reporting discipline, etc."></textarea></label>
        <label class="full">ISN/government support needed<textarea name="isn" placeholder="Escalation, owner clarification, vendor follow-up, local SOP, etc."></textarea></label>
        <label class="full">Next 7/30 days<textarea name="next" placeholder="Next 7 days: ...&#10;Next 30 days: ..."></textarea></label>
        <div class="full toolbar"><button type="submit">Generate Brief</button><button type="button" class="ghost" id="copyBrief">Copy</button></div>
      </form>
      <textarea id="briefOutput" class="copybox" readonly placeholder="Generated brief will appear here."></textarea>
    </div>
  `;
  qs("#briefForm").addEventListener("submit", e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    const out = `Building Manager Update
Date: ${f.date}
Audience: ${f.audience || "Not specified"}
Buildings covered: ${f.buildings || "Not specified"}
Overall status: ${f.status}

BLUF:
${f.bluf || "[Insert bottom line]"}

Work order picture:
- Total open: ${f.open || "0"}
- Aging over 14 days: ${f.aging || "0"}

Top issues:
${f.issues || "1. [Insert issue]\n2. [Insert issue]\n3. [Insert issue]"}

Command support needed:
${f.command || "None identified at this time."}

ISN / Government support needed:
${f.isn || "None identified at this time."}

Next 7 / 30 days:
${f.next || "[Insert next actions]"}

5-minute brief line:
Overall, the assigned buildings are assessed as ${f.status}. The main concern is ${firstLine(f.bluf) || "[primary concern]"}. I am tracking official requests to closure and will elevate safety, habitability, security, or recurring issues requiring leadership visibility.`;
    qs("#briefOutput").value = out;
  });
  qs("#copyBrief").addEventListener("click", async () => {
    const out = qs("#briefOutput").value;
    if(!out) return alert("Generate the brief first.");
    await navigator.clipboard.writeText(out);
    alert("Brief copied.");
  });
}
function firstLine(t){ return (t || "").split(/\n/).map(x=>x.trim()).filter(Boolean)[0] || ""; }

function refHTML(r) {
  return `<div class="ref"><p>${escapeHTML(r.covers)}</p><p><a href="${escapeHTML(r.url)}" target="_blank" rel="noopener">Open reference ↗</a></p></div>`;
}
function renderReferences() {
  app.innerHTML = `
    <div class="card">
      <div class="kicker">Reference Library</div>
      <div class="big">Policy is the map. Local SOP is the route.</div>
      <p class="muted">Use these links for orientation. Local MCIPAC/Camp Butler SOPs, ISN direction, and government customer guidance control daily execution.</p>
    </div>
    <div class="grid two" style="margin-top:16px">
      ${REFERENCES.map(r => `<div class="card"><h2>${escapeHTML(r.title)}</h2>${refHTML(r)}</div>`).join("")}
    </div>
  `;
}

function lastBackupText() {
  return state.settings.lastBackupAt ? new Date(state.settings.lastBackupAt).toLocaleString() : "No backup downloaded yet";
}
function nextBackupText() {
  if (!state.settings.backupReminderEnabled) return "Reminder disabled";
  const last = Date.parse(state.settings.lastBackupPromptAt || state.settings.lastBackupAt || new Date().toISOString());
  const due = new Date(last + getBackupIntervalMs());
  return due.toLocaleString();
}
function renderSettings() {
  app.innerHTML = `
    <div class="card">
      <div class="kicker">Settings and Data</div>
      <div class="big">Everything is local.</div>
      <p>This app stores checklist marks, the no-PII issue log, POC directory, and building master list in this browser's localStorage. There is no server, no login, and no cloud sync in this version.</p>
      <div class="notice"><b>Backup status:</b> Last backup: ${escapeHTML(lastBackupText())}. Next reminder: ${escapeHTML(nextBackupText())}.</div>
      <div class="toolbar">
        <button class="good" onclick="exportFullBackup()">One-Button Full Backup</button>
        <button class="ghost" onclick="importData()">Restore Backup</button>
        <button class="ghost" id="resetBackupTimer">Reset 2-Hour Timer</button>
        <button class="danger" id="wipeAll">Wipe Local Data</button>
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <h2>Backup reminder</h2>
      <p class="muted">The app will prompt you to download a full backup every 2 hours while it is open. If the app/browser is closed, the reminder appears the next time you open the app after the interval has passed.</p>
      <form id="backupSettingsForm" class="form-grid">
        <label>Reminder<select name="backupReminderEnabled"><option value="true" ${state.settings.backupReminderEnabled ? "selected" : ""}>Enabled</option><option value="false" ${!state.settings.backupReminderEnabled ? "selected" : ""}>Disabled</option></select></label>
        <label>Prompt every hours<input name="backupReminderHours" type="number" min="0.25" step="0.25" value="${escapeHTML(state.settings.backupReminderHours || 2)}"></label>
        <div class="full toolbar"><button type="submit">Save Backup Settings</button></div>
      </form>
    </div>
    <div class="card" style="margin-top:16px">
      <h2>PIN lock</h2>
      <p class="muted">This is a local privacy lock for this browser. It prevents casual access and requires PIN verification before exporting data. It is not full-data encryption.</p>
      <div class="notice"><b>Status:</b> ${isPinConfigured() ? "PIN enabled" : "PIN not set"}. Auto-lock: ${escapeHTML(state.settings.pinAutoLockMinutes || 15)} minute(s).</div>
      ${!isPinConfigured() ? `
        <form id="setPinForm" class="form-grid">
          <label>New 4-digit PIN<input name="pin" type="password" inputmode="numeric" maxlength="4" placeholder="1234"></label>
          <label>Confirm PIN<input name="confirm" type="password" inputmode="numeric" maxlength="4" placeholder="1234"></label>
          <label>Auto-lock minutes<input name="pinAutoLockMinutes" type="number" min="1" step="1" value="${escapeHTML(state.settings.pinAutoLockMinutes || 15)}"></label>
          <div class="full toolbar"><button type="submit">Enable PIN</button></div>
        </form>` : `
        <form id="changePinForm" class="form-grid">
          <label>Current PIN<input name="current" type="password" inputmode="numeric" maxlength="4"></label>
          <label>New PIN<input name="pin" type="password" inputmode="numeric" maxlength="4"></label>
          <label>Confirm New PIN<input name="confirm" type="password" inputmode="numeric" maxlength="4"></label>
          <label>Auto-lock minutes<input name="pinAutoLockMinutes" type="number" min="1" step="1" value="${escapeHTML(state.settings.pinAutoLockMinutes || 15)}"></label>
          <div class="full toolbar"><button type="submit">Change PIN / Auto-lock</button><button type="button" class="ghost" id="lockNowFromSettings">Lock Now</button><button type="button" class="danger" id="disablePinBtn">Disable PIN</button></div>
        </form>`}
    </div>
    <div class="card" style="margin-top:16px">
      <h2>Install notes</h2>
      <ul>
        <li>Opening <b>index.html</b> directly works for search and local tracking.</li>
        <li>For home-screen install/offline PWA behavior, serve the folder over HTTPS, GitHub Pages, Netlify, or local server.</li>
        <li>Keep the app personal unless ISN/government leadership approves wider use.</li>
      </ul>
    </div>
  `;
  qs("#backupSettingsForm").addEventListener("submit", e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    state.settings.backupReminderEnabled = f.backupReminderEnabled === "true";
    state.settings.backupReminderHours = Math.max(0.25, Number(f.backupReminderHours || 2));
    state.settings.lastBackupPromptAt = new Date().toISOString();
    saveState();
    renderSettings();
  });
  const setPinForm = qs("#setPinForm");
  if (setPinForm) setPinForm.addEventListener("submit", async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    if (!/^\d{4}$/.test(f.pin || "") || f.pin !== f.confirm) { alert("Enter matching 4-digit PINs."); return; }
    state.settings.pinAutoLockMinutes = Math.max(1, Number(f.pinAutoLockMinutes || 15));
    await setNewPin(f.pin);
    alert("PIN enabled. Exports will now require PIN verification.");
    renderSettings();
  });
  const changePinForm = qs("#changePinForm");
  if (changePinForm) changePinForm.addEventListener("submit", async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    if (!(await verifyCurrentPin(f.current || ""))) { alert("Current PIN is incorrect."); return; }
    state.settings.pinAutoLockMinutes = Math.max(1, Number(f.pinAutoLockMinutes || 15));
    if ((f.pin || "") || (f.confirm || "")) {
      if (!/^\d{4}$/.test(f.pin || "") || f.pin !== f.confirm) { alert("Enter matching 4-digit new PINs."); return; }
      await setNewPin(f.pin);
      alert("PIN changed.");
    } else {
      saveState();
      resetAutoLockTimer();
      alert("Auto-lock setting saved.");
    }
    renderSettings();
  });
  const lockNowFromSettings = qs("#lockNowFromSettings");
  if (lockNowFromSettings) lockNowFromSettings.addEventListener("click", lockApp);
  const disablePinBtn = qs("#disablePinBtn");
  if (disablePinBtn) disablePinBtn.addEventListener("click", async () => {
    const ok = await pinModal("Enter your PIN to disable the PIN lock.", "Disable PIN");
    if (!ok) return;
    if (!confirm("Disable PIN protection on this browser?")) return;
    state.settings.pinEnabled = false;
    state.settings.pinHash = "";
    state.settings.pinSalt = "";
    saveState();
    isUnlocked = true;
    updateLockButton();
    alert("PIN disabled.");
    renderSettings();
  });
  qs("#resetBackupTimer").addEventListener("click", () => {
    state.settings.lastBackupPromptAt = new Date().toISOString();
    saveState();
    renderSettings();
    alert("Backup reminder timer reset.");
  });
  qs("#wipeAll").addEventListener("click", () => {
    if(confirm("Wipe all local app data on this device?")) {
      localStorage.removeItem(storageKey);
      location.reload();
    }
  });
}

function getBackupIntervalMs() {
  const hours = Math.max(0.25, Number(state.settings.backupReminderHours || 2));
  return hours * 60 * 60 * 1000;
}
function checkBackupReminder(force=false) {
  if (!state.settings.backupReminderEnabled) return;
  const now = Date.now();
  if (!state.settings.lastBackupPromptAt && !state.settings.lastBackupAt) {
    state.settings.lastBackupPromptAt = new Date().toISOString();
    saveState();
    return;
  }
  const last = Date.parse(state.settings.lastBackupPromptAt || state.settings.lastBackupAt || new Date().toISOString());
  if (!force && now - last < getBackupIntervalMs()) return;
  state.settings.lastBackupPromptAt = new Date().toISOString();
  saveState();
  const hours = state.settings.backupReminderHours || 2;
  const yes = confirm(`Backup reminder: It has been about ${hours} hour(s). Download a full backup now?`);
  if (yes) exportFullBackup();
}
function startBackupReminder() {
  setTimeout(() => checkBackupReminder(false), 2500);
  setInterval(() => checkBackupReminder(false), 60 * 1000);
}

window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  deferredPrompt = e;
  qs("#installBtn").classList.remove("hidden");
});
qs("#installBtn").addEventListener("click", async () => {
  if(!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  qs("#installBtn").classList.add("hidden");
});

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("./service-worker.js").catch(()=>{});
}

qs("#lockNowBtn")?.addEventListener("click", lockApp);
setupAutoLockActivityWatch();
updateStorageStatus();
render();
if (isPinConfigured() && !isUnlocked) showLockScreen();
else resetAutoLockTimer();
startBackupReminder();
