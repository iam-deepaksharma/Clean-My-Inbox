// popup.js — Gmail Inbox Cleaner UI Logic

// ── State ─────────────────────────────────────────────────────────────────────
const state = {
  user: null,
  senders: [],
  selected: new Set(), // selected sender emails
  pendingAction: null,  // { type: 'trash'|'delete' }
};

// ── DOM refs ──────────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

const screens = {
  signin: $("screen-signin"),
  dashboard: $("screen-dashboard"),
};

// ── Screen management ─────────────────────────────────────────────────────────
function showScreen(name) {
  Object.values(screens).forEach((s) => s.classList.remove("active"));
  screens[name].classList.add("active");
}

// ── Chrome messaging ──────────────────────────────────────────────────────────
function send(msg) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (res) => {
      if (chrome.runtime.lastError) return reject(chrome.runtime.lastError);
      if (res?.error) return reject(new Error(res.error));
      resolve(res);
    });
  });
}

// ── Toast ─────────────────────────────────────────────────────────────────────
let toastTimer;
function showToast(msg, type = "") {
  const el = $("toast");
  el.textContent = msg;
  el.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

// ── Auth ──────────────────────────────────────────────────────────────────────
async function signIn() {
  const btn = $("btn-signin");
  const errEl = $("signin-error");
  btn.disabled = true;
  btn.textContent = "Signing in…";
  errEl.textContent = "";
  try {
    const res = await send({ type: "SIGN_IN" });
    state.user = res;
    chrome.storage.local.set({ user: res });
    initDashboard();
  } catch (err) {
    errEl.textContent = err.message || "Sign-in failed. Try again.";
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg> Sign in with Google`;
  }
}

async function signOut() {
  await send({ type: "SIGN_OUT" }).catch(() => {});
  state.user = null;
  state.senders = [];
  state.selected.clear();
  chrome.storage.local.remove("user");
  resetDashboard();
  showScreen("signin");
}

// ── Dashboard init ────────────────────────────────────────────────────────────
function initDashboard() {
  $("user-email").textContent = state.user?.email || "";
  showScreen("dashboard");
}

function resetDashboard() {
  $("scan-empty").classList.remove("hidden");
  $("scan-progress").classList.add("hidden");
  $("results-wrap").classList.add("hidden");
  $("stats-bar").classList.add("hidden");
  state.senders = [];
  state.selected.clear();
  updateStats();
}

// ── Scan ──────────────────────────────────────────────────────────────────────
async function startScan() {
  $("scan-empty").classList.add("hidden");
  $("results-wrap").classList.add("hidden");
  $("scan-progress").classList.remove("hidden");

  const labels = [
    "Connecting to Gmail…",
    "Fetching promotional emails…",
    "Analysing senders…",
    "Almost done…",
  ];
  let li = 0;
  $("progress-label").textContent = labels[li];
  const labelTimer = setInterval(() => {
    li = Math.min(li + 1, labels.length - 1);
    $("progress-label").textContent = labels[li];
  }, 1400);

  try {
    const res = await send({ type: "SCAN_INBOX" });
    clearInterval(labelTimer);
    state.senders = res.senders || [];
    state.selected.clear();
    renderResults(res.total);
  } catch (err) {
    clearInterval(labelTimer);
    showToast("Scan failed: " + (err.message || err), "error");
    $("scan-progress").classList.add("hidden");
    $("scan-empty").classList.remove("hidden");
  }
}

// ── Render results ────────────────────────────────────────────────────────────
function renderResults(total) {
  $("scan-progress").classList.add("hidden");
  $("stats-bar").classList.remove("hidden");
  $("results-wrap").classList.remove("hidden");

  $("stat-total").textContent = total.toLocaleString();
  $("stat-senders").textContent = state.senders.length.toLocaleString();
  updateStats();

  const list = $("sender-list");
  list.innerHTML = "";

  if (state.senders.length === 0) {
    list.innerHTML = `<div style="padding:32px;text-align:center;color:var(--text-3);font-size:13px;">🎉 No marketing emails found!</div>`;
    return;
  }

  state.senders.forEach((sender) => {
    const row = document.createElement("div");
    row.className = "sender-row";
    row.dataset.email = sender.email;

    const initial = (sender.name?.[0] || sender.email?.[0] || "?").toUpperCase();
    const unsubBadge = sender.hasUnsub
      ? `<span class="unsub-badge">unsub</span>`
      : "";

    row.innerHTML = `
      <input type="checkbox" data-email="${escHtml(sender.email)}" />
      <div class="sender-avatar">${escHtml(initial)}</div>
      <div class="sender-info">
        <div class="sender-name">${escHtml(sender.name)}</div>
        <div class="sender-email">${escHtml(sender.email)}</div>
      </div>
      <div class="sender-right">
        <div class="sender-count">${sender.count}</div>
        <div class="sender-unsub">${unsubBadge}</div>
      </div>
    `;

    const chk = row.querySelector("input");
    chk.addEventListener("change", (e) => {
      e.stopPropagation();
      toggleSender(sender.email, chk.checked, row);
    });
    row.addEventListener("click", (e) => {
      if (e.target.tagName === "INPUT") return;
      chk.checked = !chk.checked;
      toggleSender(sender.email, chk.checked, row);
    });

    list.appendChild(row);
  });
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ── Selection management ──────────────────────────────────────────────────────
function toggleSender(email, checked, row) {
  if (checked) {
    state.selected.add(email);
    row.classList.add("selected");
  } else {
    state.selected.delete(email);
    row.classList.remove("selected");
  }
  updateStats();
  syncSelectAll();
}

function updateStats() {
  const selectedCount = getSelectedEmailIds().length;
  $("stat-selected").textContent = state.selected.size;
  $("del-count").textContent = selectedCount.toLocaleString();

  if (state.selected.size > 0) {
    $("delete-bar").classList.remove("hidden");
  } else {
    $("delete-bar").classList.add("hidden");
  }
}

function syncSelectAll() {
  const chkAll = $("chk-all");
  if (state.senders.length === 0) { chkAll.checked = false; chkAll.indeterminate = false; return; }
  if (state.selected.size === 0) { chkAll.checked = false; chkAll.indeterminate = false; }
  else if (state.selected.size === state.senders.length) { chkAll.checked = true; chkAll.indeterminate = false; }
  else { chkAll.checked = false; chkAll.indeterminate = true; }
}

function getSelectedEmailIds() {
  const ids = [];
  state.senders
    .filter((s) => state.selected.has(s.email))
    .forEach((s) => ids.push(...s.ids));
  return ids;
}

// ── Select All ────────────────────────────────────────────────────────────────
$("chk-all").addEventListener("change", function () {
  const checked = this.checked;
  state.selected.clear();
  document.querySelectorAll(".sender-row").forEach((row) => {
    const email = row.dataset.email;
    const chk = row.querySelector("input");
    chk.checked = checked;
    row.classList.toggle("selected", checked);
    if (checked) state.selected.add(email);
  });
  updateStats();
});

// ── Delete flow ───────────────────────────────────────────────────────────────
function openConfirmModal(type) {
  const ids = getSelectedEmailIds();
  if (ids.length === 0) return;
  state.pendingAction = { type, ids };

  const isPerm = type === "delete";
  $("modal-icon").textContent = isPerm ? "⚠️" : "🗑";
  $("modal-title").textContent = isPerm ? "Delete Forever?" : "Move to Trash?";
  $("modal-desc").textContent = isPerm
    ? `This will permanently delete ${ids.length.toLocaleString()} emails. This cannot be undone.`
    : `${ids.length.toLocaleString()} emails will be moved to your Trash.`;
  $("modal-confirm").textContent = isPerm ? "Delete Forever" : "Move to Trash";

  $("modal-overlay").classList.remove("hidden");
}

$("btn-trash").addEventListener("click", () => openConfirmModal("trash"));
$("btn-delete").addEventListener("click", () => openConfirmModal("delete"));
$("modal-cancel").addEventListener("click", () => {
  $("modal-overlay").classList.add("hidden");
  state.pendingAction = null;
});

$("modal-confirm").addEventListener("click", async () => {
  const action = state.pendingAction;
  if (!action) return;
  $("modal-overlay").classList.add("hidden");

  const btnTrash = $("btn-trash");
  const btnDel = $("btn-delete");
  btnTrash.disabled = true;
  btnDel.disabled = true;

  try {
    const res = await send({
      type: "DELETE_EMAILS",
      ids: action.ids,
      permanent: action.type === "delete",
    });

    // Remove deleted senders from list
    const selectedEmails = [...state.selected];
    state.senders = state.senders.filter((s) => !state.selected.has(s.email));
    state.selected.clear();

    // Remove rows from DOM
    selectedEmails.forEach((email) => {
      const row = document.querySelector(`.sender-row[data-email="${CSS.escape(email)}"]`);
      if (row) row.remove();
    });

    // Update totals
    const totalEl = $("stat-total");
    const prev = parseInt(totalEl.textContent.replace(/,/g, "")) || 0;
    totalEl.textContent = Math.max(0, prev - res.deleted).toLocaleString();
    $("stat-senders").textContent = state.senders.length.toLocaleString();
    updateStats();
    syncSelectAll();

    const verb = action.type === "delete" ? "Permanently deleted" : "Moved to Trash";
    showToast(`✓ ${verb} ${res.deleted.toLocaleString()} emails`, "success");
  } catch (err) {
    showToast("Failed: " + (err.message || err), "error");
  } finally {
    btnTrash.disabled = false;
    btnDel.disabled = false;
    state.pendingAction = null;
  }
});

// ── Scan / Rescan buttons ─────────────────────────────────────────────────────
$("btn-scan").addEventListener("click", startScan);
$("btn-rescan").addEventListener("click", () => {
  state.selected.clear();
  startScan();
});

// ── Sign-in / Sign-out ────────────────────────────────────────────────────────
$("btn-signin").addEventListener("click", signIn);
$("btn-signout").addEventListener("click", signOut);

// ── Init: restore session ─────────────────────────────────────────────────────
chrome.storage.local.get("user", ({ user }) => {
  if (user?.email) {
    state.user = user;
    initDashboard();
  } else {
    showScreen("signin");
  }
});
