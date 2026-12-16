// ─── Storage helpers ──────────────────────────────────────────────────────────

const DEFAULT_SESSION_NAME = t("Новая работа", "New project");

async function getData() {
  const result = await browser.storage.local.get(["sessions", "activeSession", "trash"]);
  if (!result.sessions) {
    const id = generateId();
    const sessions = {
      [id]: { id, name: DEFAULT_SESSION_NAME, color: "#7c6af7", createdAt: Date.now(), entries: [] }
    };
    await browser.storage.local.set({ sessions, activeSession: id });
    return { sessions, activeSession: id };
  }
  return result;
}

async function setData(data) {
  await browser.storage.local.set(data);
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

// ─── Text Fragment helper ─────────────────────────────────────────────────────

function buildSourceUrl(text, rawUrl) {
  try {
    const url = new URL(rawUrl);
    const isPdf = url.pathname.toLowerCase().endsWith(".pdf") ||
                  (url.searchParams.has("file") && rawUrl.toLowerCase().includes(".pdf"));
    if (isPdf) return rawUrl;

    const trimmed = text.trim().replace(/\s+/g, " ");
    if (trimmed.length === 0) return rawUrl;

    url.hash = "";
    const base = url.toString();

    let fragment;
    if (trimmed.length <= 100) {
      fragment = encodeTextFragment(trimmed);
    } else {
      const start = trimmed.slice(0, 50).trim();
      const end = trimmed.slice(-50).trim();
      fragment = encodeTextFragment(start) + "," + encodeTextFragment(end);
    }

    return base + "#:~:text=" + fragment;
  } catch {
    return rawUrl;
  }
}

function encodeTextFragment(str) {
  return encodeURIComponent(str)
    .replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}

// Storage writes replace the sessions object. Serialize read-modify-write cycles.
let pending = Promise.resolve();
function enqueue(task) {
  const result = pending.then(task);
  pending = result.catch(() => {});
  return result;
}

async function pinWork(id) {
  const data = await getData();
  const work = data.sessions[id];
  if (!work) return { ok: false };
  work.pinned = !work.pinned;
  await setData(data);
  return { ok: true };
}

// ─── Session operations ───────────────────────────────────────────────────────

async function getSessions() {
  const data = await getData();
  return { sessions: data.sessions, activeSession: data.activeSession };
}

async function createSession(name, color) {
  const data = await getData();
  const id = generateId();
  data.sessions[id] = { id, name: name || DEFAULT_SESSION_NAME, color: color || "#7c6af7", createdAt: Date.now(), entries: [] };
  data.activeSession = id;
  await setData(data);
  return { ok: true, id };
}

async function renameSession(sessionId, name, color) {
  const data = await getData();
  if (!data.sessions[sessionId]) return { ok: false, error: "Session not found" };
  if (name !== undefined) data.sessions[sessionId].name = name;
  if (color !== undefined) data.sessions[sessionId].color = color;
  await setData(data);
  return { ok: true };
}

async function switchSession(sessionId) {
  const data = await getData();
  if (!data.sessions[sessionId]) return { ok: false, error: "Session not found" };
  data.activeSession = sessionId;
  await setData(data);
  return { ok: true };
}

async function deleteSession(sessionId) {
  const data = await getData();
  const ids = Object.keys(data.sessions);
  if (ids.length <= 1) return { ok: false, error: "Cannot delete last session" };
  if (!data.sessions[sessionId]) return { ok: false };
  (data.trash ||= []).push({ work: data.sessions[sessionId] });
  delete data.sessions[sessionId];
  if (data.activeSession === sessionId) {
    data.activeSession = Object.keys(data.sessions)[0];
  }
  await setData(data);
  return { ok: true, activeSession: data.activeSession };
}

// ─── Entry operations ─────────────────────────────────────────────────────────

async function addEntry(entry, sessionId, allowDuplicate = false) {
  const data = await getData();
  const session = data.sessions[sessionId ?? data.activeSession];
  if (!session?.entries) return { ok: false, error: "Session not found" };
  const normalize = value => value.trim().replace(/\s+/g, " ");
  if (!allowDuplicate && session.entries.some(e => normalize(e.text) === normalize(entry.text))) {
    return { ok: false, duplicate: true, sessionId: session.id };
  }
  session.entries.push({ id: generateId(), ...entry, savedAt: Date.now() });
  await setData(data);
  return { ok: true };
}

async function updateEntry(entryId, fields) {
  const data = await getData();
  for (const session of Object.values(data.sessions)) {
    const idx = session.entries.findIndex(e => e.id === entryId);
    if (idx !== -1) {
      session.entries[idx] = { ...session.entries[idx], ...fields };
      await setData(data);
      return { ok: true };
    }
  }
  return { ok: false, error: "Entry not found" };
}

async function deleteEntry(entryId) {
  const data = await getData();
  for (const work of Object.values(data.sessions)) {
    const index = work.entries.findIndex(entry => entry.id === entryId);
    if (index < 0) continue;
    const [entry] = work.entries.splice(index, 1);
    (data.trash ||= []).push({ entry, sessionId: work.id });
    await setData(data);
    return { ok: true };
  }
  return { ok: false };
}

async function changeTrash(id, restore) {
  const data = await getData();
  const index = data.trash?.findIndex(item => (item.work || item.entry).id === id);
  if (!(index >= 0)) return { ok: false };
  const [item] = data.trash.splice(index, 1);
  if (restore) {
    if (item.work) {
      data.sessions[id] = item.work;
      data.activeSession = id;
    } else {
      const target = data.sessions[item.sessionId] || data.sessions[data.activeSession];
      target.entries.push(item.entry);
      data.activeSession = target.id;
    }
  }
  await setData(data);
  return { ok: true };
}

async function moveEntries(moves) {
  const data = await getData();
  const undo = [];
  for (const { id, target, from } of moves) {
    const source = Object.values(data.sessions).find(s => s.entries.some(e => e.id === id));
    const destination = data.sessions[target];
    if (!source || !destination || (from && source.id !== from)) return { ok: false };
    if (source === destination) continue;
    const index = source.entries.findIndex(e => e.id === id);
    destination.entries.push(...source.entries.splice(index, 1));
    undo.unshift({ id, target: source.id, from: target });
  }
  if (!undo.length) return { ok: false };
  await setData(data);
  return { ok: true, undo };
}

async function exportJson() {
  const data = await getData();
  const session = data.sessions[data.activeSession];
  const blob = new Blob([JSON.stringify(session, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  await browser.downloads.download({
    url,
    filename: `${session.name.replace(/\s+/g, "_")}_sources.json`,
    saveAs: true
  });
  return { ok: true };
}

async function exportTxt() {
  const data = await getData();
  const session = data.sessions[data.activeSession];
  const text = session.entries.map((e, i) => {
    let out = `[${i + 1}]${e.title ? " " + e.title : ""}\n${e.text}\n    — ${e.pageTitle}\n    ${e.url}\n    (сохранено: ${new Date(e.savedAt).toLocaleString("ru")})`;
    if (e.comment) out += `\n    Комментарий: ${e.comment}`;
    return out;
  }).join("\n\n");

  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  await browser.downloads.download({
    url,
    filename: `${session.name.replace(/\s+/g, "_")}_sources.txt`,
    saveAs: true
  });
  return { ok: true };
}

async function exportMarkdown() {
  const data = await getData();
  const session = data.sessions[data.activeSession];
  const date = new Date().toLocaleDateString("ru");

  let md = `# ${session.name}\n\n_Экспорт: ${date}_\n\n---\n\n`;

  session.entries.forEach((e, i) => {
    if (e.title) md += `## ${e.title}\n\n`;
    md += `> ${e.text.replace(/\n/g, "\n> ")}\n\n`;
    const sourceLabel = e.pageTitle || e.url;
    md += `**Источник:** [${sourceLabel}](${e.url})\n\n`;
    if (e.comment) md += `**Комментарий:** ${e.comment}\n\n`;
    md += `---\n\n`;
  });

  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  await browser.downloads.download({
    url,
    filename: `${session.name.replace(/\s+/g, "_")}_sources.md`,
    saveAs: true
  });
  return { ok: true };
}

// ─── Контекстное меню ─────────────────────────────────────────────────────────

browser.contextMenus.create({
  id: "save-quote",
  title: t("📌 Сохранить цитату в Research Collector", "Save quote to Research Collector"),
  contexts: ["selection"]
});

const menuPrefix = "save-in:";
const menuNames = new Map();

function syncWorkMenus(sessions = {}) {
  const works = Object.values(sessions);
  if (works.length < 2) {
    if (menuNames.size) browser.contextMenus.remove("save-in");
    menuNames.clear();
    return;
  }
  if (!menuNames.size) {
    browser.contextMenus.create({ id: "save-in", title: t("Сохранить цитату в…", "Save quote to…"), contexts: ["selection"] });
  }
  for (const id of menuNames.keys()) {
    if (!sessions[id]) {
      browser.contextMenus.remove(menuPrefix + id);
      menuNames.delete(id);
    }
  }
  for (const { id, name } of works) {
    if (menuNames.get(id) === name) continue;
    const title = name.replaceAll("&", "&&");
    if (menuNames.has(id)) browser.contextMenus.update(menuPrefix + id, { title });
    else browser.contextMenus.create({ id: menuPrefix + id, parentId: "save-in", title, contexts: ["selection"] });
    menuNames.set(id, name);
  }
}

browser.storage.local.get("sessions").then(data => syncWorkMenus(data.sessions));
browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.sessions) syncWorkMenus(changes.sessions.newValue);
});

browser.contextMenus.create({
  id: "annotate", title: t("Сохранить с комментарием…", "Save with a comment…"), contexts: ["selection"]
});

const drafts = new Map();
async function openDraft(draft) {
  const key = generateId();
  drafts.set(key, draft);
  setTimeout(() => drafts.delete(key), 60000);
  await browser.windows.create({
    type: "popup", width: 380, height: 520,
    url: browser.runtime.getURL("popup/popup.html") + "#" + key
  });
}

let badgeTimer;
function badge(text) {
  if (!browser.browserAction) return;
  browser.browserAction.setBadgeText({ text });
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => browser.browserAction.setBadgeText({ text: "" }), 3000);
}

browser.contextMenus.onClicked.addListener(async (info, tab) => {
  const id = String(info.menuItemId);
  if (!["save-quote", "annotate"].includes(id) && !id.startsWith(menuPrefix)) return;
  const sessionId = id.startsWith(menuPrefix) ? id.slice(menuPrefix.length) : undefined;
  const text = info.selectionText?.trim();
  if (!text) return;
  const url = info.pageUrl || tab.url || "";
  const entry = {
    text, url: buildSourceUrl(text, url), pageTitle: tab.title || "",
    title: "", comment: "", color: ""
  };
  if (id === "annotate") return openDraft({ entry });
  const result = await enqueue(() => addEntry(entry, sessionId)).catch(() => ({ ok: false }));
  if (result.ok) badge("✓");
  else await openDraft({ entry, sessionId: result.sessionId, duplicate: result.duplicate, failed: !result.duplicate });
});

// ─── Message handler ──────────────────────────────────────────────────────────

browser.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const handle = async () => {
    switch (msg.type) {
      case "GET_DRAFT": {
        const draft = drafts.get(msg.key);
        drafts.delete(msg.key);
        return draft || null;
      }
      case "PIN_WORK": return pinWork(msg.sessionId);
      case "MOVE_ENTRIES": return moveEntries(msg.moves);
      case "GET_SESSIONS":     return getSessions();
      case "CREATE_SESSION":   return createSession(msg.name, msg.color);
      case "RENAME_SESSION":   return renameSession(msg.sessionId, msg.name, msg.color);
      case "SWITCH_SESSION":   return switchSession(msg.sessionId);
      case "DELETE_SESSION":   return deleteSession(msg.sessionId);
      case "ADD_ENTRY":        return addEntry(msg.entry, msg.sessionId, msg.allowDuplicate);
      case "UPDATE_ENTRY":     return updateEntry(msg.entryId, msg.fields);
      case "DELETE_ENTRY":     return deleteEntry(msg.entryId);
      case "MOVE_ENTRY":       return moveEntries([{ id: msg.entryId, target: msg.targetSessionId }]);
      case "RESTORE_BACKUP": return restoreBackup(msg.input);
      case "GET_TRASH": return getData().then(data => data.trash || []);
      case "CHANGE_TRASH": return changeTrash(msg.id, msg.restore);
      case "EXPORT_JSON":      return exportJson();
      case "EXPORT_TXT":       return exportTxt();
      case "EXPORT_MD":        return exportMarkdown();
      default: return { ok: false, error: "Unknown message type" };
    }
  };
  enqueue(handle).then(sendResponse, () => sendResponse({ ok: false }));
  return true;
});
