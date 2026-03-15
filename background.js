// background.js — Service Worker for Gmail Inbox Cleaner

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1/users/me";

// ── Auth ──────────────────────────────────────────────────────────────────────
async function getAuthToken(interactive = true) {
  return new Promise((resolve, reject) => {
    chrome.identity.getAuthToken({ interactive }, (token) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
      } else {
        resolve(token);
      }
    });
  });
}

async function revokeToken(token) {
  return new Promise((resolve) => {
    chrome.identity.removeCachedAuthToken({ token }, resolve);
  });
}

// ── Gmail API helpers ─────────────────────────────────────────────────────────
async function gmailFetch(path, options = {}) {
  const token = await getAuthToken();
  const res = await fetch(`${GMAIL_API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  if (res.status === 401) {
    await revokeToken(token);
    throw new Error("AUTH_EXPIRED");
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || `HTTP ${res.status}`);
  }
  return res.json();
}

// Search messages with pagination
async function searchMessages(query, maxResults = 500, pageToken = null) {
  let url = `/messages?q=${encodeURIComponent(query)}&maxResults=${maxResults}`;
  if (pageToken) url += `&pageToken=${pageToken}`;
  return gmailFetch(url);
}

// Get message metadata (headers only — fast)
async function getMessageMeta(id) {
  return gmailFetch(`/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=List-Unsubscribe`);
}

// Batch delete (trash) messages
async function trashMessages(ids) {
  return gmailFetch("/messages/batchModify", {
    method: "POST",
    body: JSON.stringify({
      ids,
      addLabelIds: ["TRASH"],
      removeLabelIds: ["INBOX"],
    }),
  });
}

// Permanently delete messages (irreversible)
async function deleteMessages(ids) {
  return gmailFetch("/messages/batchDelete", {
    method: "POST",
    body: JSON.stringify({ ids }),
  });
}

// ── Sender aggregation ────────────────────────────────────────────────────────
function extractEmail(fromHeader) {
  const match = fromHeader?.match(/<(.+?)>/) || fromHeader?.match(/(\S+@\S+)/);
  return match ? match[1].toLowerCase() : (fromHeader || "").toLowerCase();
}

function extractName(fromHeader) {
  const match = fromHeader?.match(/^(.+?)\s*</);
  if (match) return match[1].replace(/"/g, "").trim();
  return fromHeader?.split("@")[0] || fromHeader || "Unknown";
}

// ── Message handling ──────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  handleMessage(msg).then(sendResponse).catch((err) => {
    sendResponse({ error: err.message || String(err) });
  });
  return true; // keep channel open for async
});

async function handleMessage(msg) {
  switch (msg.type) {
    case "SIGN_IN": {
      await getAuthToken(true);
      const profile = await gmailFetch("/profile");
      return { email: profile.emailAddress, messagesTotal: profile.messagesTotal };
    }

    case "SIGN_OUT": {
      const token = await getAuthToken(false).catch(() => null);
      if (token) await revokeToken(token);
      return { ok: true };
    }

    case "SCAN_INBOX": {
      // Collect up to 2000 marketing emails across pages
      const query =
        "category:promotions OR unsubscribe OR label:marketing -is:important";
      let allIds = [];
      let pageToken = null;
      let pages = 0;
      do {
        const result = await searchMessages(query, 500, pageToken);
        const ids = (result.messages || []).map((m) => m.id);
        allIds.push(...ids);
        pageToken = result.nextPageToken || null;
        pages++;
      } while (pageToken && pages < 4);

      if (allIds.length === 0) return { senders: [], total: 0 };

      // Fetch metadata in parallel (batches of 50)
      const BATCH = 50;
      const metas = [];
      for (let i = 0; i < allIds.length; i += BATCH) {
        const batch = allIds.slice(i, i + BATCH);
        const results = await Promise.allSettled(batch.map(getMessageMeta));
        results.forEach((r) => {
          if (r.status === "fulfilled") metas.push(r.value);
        });
      }

      // Aggregate by sender
      const senderMap = {};
      for (const meta of metas) {
        const headers = meta.payload?.headers || [];
        const fromH = headers.find((h) => h.name === "From")?.value || "";
        const subject = headers.find((h) => h.name === "Subject")?.value || "(no subject)";
        const date = headers.find((h) => h.name === "Date")?.value || "";
        const hasUnsub = !!headers.find((h) => h.name === "List-Unsubscribe");

        const email = extractEmail(fromH);
        const name = extractName(fromH);

        if (!senderMap[email]) {
          senderMap[email] = {
            email,
            name,
            count: 0,
            ids: [],
            lastSubject: subject,
            lastDate: date,
            hasUnsub,
          };
        }
        senderMap[email].count++;
        senderMap[email].ids.push(meta.id);
        senderMap[email].lastSubject = subject;
        senderMap[email].lastDate = date;
      }

      const senders = Object.values(senderMap).sort((a, b) => b.count - a.count);
      return { senders, total: allIds.length };
    }

    case "DELETE_EMAILS": {
      const { ids, permanent } = msg;
      if (!ids || ids.length === 0) return { deleted: 0 };
      // Process in batches of 1000 (API limit)
      const BATCH = 1000;
      for (let i = 0; i < ids.length; i += BATCH) {
        const batch = ids.slice(i, i + BATCH);
        if (permanent) {
          await deleteMessages(batch);
        } else {
          await trashMessages(batch);
        }
      }
      return { deleted: ids.length };
    }

    default:
      throw new Error(`Unknown message type: ${msg.type}`);
  }
}
