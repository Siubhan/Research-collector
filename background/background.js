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
  return { sessions: data.sessions, activeSession: data.activeSession, trashCount: data.trash?.length || 0 };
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
  if (!data.sessions[sessionId] || data.sessions[sessionId].archived) return { ok: false, error: "Session not found" };
  if (name !== undefined) data.sessions[sessionId].name = name;
  if (color !== undefined) data.sessions[sessionId].color = color;
  await setData(data);
  return { ok: true };
}

async function switchSession(sessionId) {
  const data = await getData();
  if (!data.sessions[sessionId] || data.sessions[sessionId].archived) return { ok: false, error: "Session not found" };
  data.activeSession = sessionId;
  await setData(data);
  return { ok: true };
}

async function archiveWork(id) {
  const data = await getData();
  const work = data.sessions[id];
  if (!work) return { ok: false };
  work.archived = !work.archived;
  if (work.archived && data.activeSession === id) {
    const next = Object.values(data.sessions).find(w => !w.archived);
    if (!next) return { ok: false };
    data.activeSession = next.id;
  }
  await setData(data);
  return { ok: true };
}

async function reorderEntry({ sessionId, id, target, after }) {
  const data = await getData();
  const entries = data.sessions[sessionId]?.entries;
  const source = entries?.find(e => e.id === id);
  const anchor = entries?.find(e => e.id === target);
  if (!source || !anchor || source === anchor || !!source.pinned !== !!anchor.pinned) return { ok: false };
  entries.splice(entries.indexOf(source), 1);
  entries.splice(entries.indexOf(anchor) + (after ? 1 : 0), 0, source);
  await setData(data);
  return { ok: true };
}

async function deleteSession(sessionId) {
  const data = await getData();
  const ids = Object.keys(data.sessions).filter(id => !data.sessions[id].archived);
  if (ids.length <= 1) return { ok: false, error: "Cannot delete last session" };
  if (!data.sessions[sessionId]) return { ok: false };
  (data.trash ||= []).push({ work: data.sessions[sessionId] });
  delete data.sessions[sessionId];
  if (data.activeSession === sessionId) {
    data.activeSession = ids.find(id => id !== sessionId);
  }
  await setData(data);
  return { ok: true, activeSession: data.activeSession };
}

// ─── Entry operations ─────────────────────────────────────────────────────────

function inheritSource(session, entry) {
  if (entry.url) {
    const known = session.entries.find(e => e.bibliography && publicationUrl(e) === publicationUrl(entry));
    if (known) entry.bibliography = known.bibliography;
  }
}

async function addEntry(entry, sessionId, allowDuplicate = false) {
  const data = await getData();
  const session = data.sessions[sessionId ?? data.activeSession];
  if (!session?.entries || session.archived) return { ok: false, error: "Session not found" };
  const normalize = value => value.trim().replace(/\s+/g, " ");
  if (!allowDuplicate && session.entries.some(e => normalize(e.text) === normalize(entry.text))) {
    return { ok: false, duplicate: true, sessionId: session.id };
  }
  inheritSource(session, entry);
  session.entries.push({ id: generateId(), ...entry, savedAt: Date.now() });
  await setData(data);
  return { ok: true };
}

async function updateEntry(entryId, fields) {
  const data = await getData();
  for (const session of Object.values(data.sessions)) {
    const idx = session.entries.findIndex(e => e.id === entryId);
    if (idx !== -1) {
      const entry = session.entries[idx];
      if (["text", "title", "comment"].some(key => key in fields && (entry[key] || "") !== fields[key])) {
        const version = { text: entry.text, title: entry.title || "", comment: entry.comment || "",
          formatted: !!entry.formatted, at: Date.now() };
        entry.history = [version, ...(entry.history || [])].slice(0, 10);
      }
      if (fields.bibliography && session.entries[idx].url) {
        const key = publicationUrl(session.entries[idx]);
        for (const other of session.entries) {
          if (publicationUrl(other) === key) other.bibliography = fields.bibliography;
        }
      }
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
      inheritSource(target, item.entry);
      target.archived = false;
      target.entries.push(item.entry);
      data.activeSession = target.id;
    }
  }
  if (!restore) {
    const keys = item.work
      ? ["draft:new:" + id, ...item.work.entries.map(e => "draft:" + e.id)]
      : ["draft:" + id];
    await browser.storage.local.remove(keys);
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
    if (!source || !destination || destination.archived || (from && source.id !== from)) return { ok: false };
    if (source === destination) continue;
    const index = source.entries.findIndex(e => e.id === id);
    const [entry] = source.entries.splice(index, 1);
    inheritSource(destination, entry);
    destination.entries.push(entry);
    undo.unshift({ id, target: source.id, from: target });
  }
  if (!undo.length) return { ok: false };
  await setData(data);
  return { ok: true, undo };
}

// ─── Контекстное меню ─────────────────────────────────────────────────────────

const menuPrefix = "save-in:";
const menuNames = new Map();

function syncWorkMenus(sessions = {}) {
  const works = Object.values(sessions).filter(w => !w.archived);
  if (works.length < 2) {
    if (menuNames.size) browser.contextMenus.remove("save-in");
    menuNames.clear();
    return;
  }
  if (!menuNames.size) {
    browser.contextMenus.create({ id: "save-in", title: t("Сохранить цитату в…", "Save quote to…"), contexts: ["selection"] });
  }
  for (const id of menuNames.keys()) {
    if (!sessions[id] || sessions[id].archived) {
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

// MV3 keeps menu items across worker restarts, but the menuNames cache is new.
function createMenus() {
  browser.contextMenus.create({
    id: "save-quote",
    title: t("Сохранить цитату в Research Collector", "Save quote to Research Collector"),
    contexts: ["selection"]
  });
  browser.contextMenus.create({
    id: "annotate", title: t("Сохранить с комментарием…", "Save with a comment…"), contexts: ["selection"]
  });
  return browser.storage.local.get("sessions").then(data => syncWorkMenus(data.sessions));
}

const menusReady = browser.runtime.getManifest?.().manifest_version === 3
  ? new Promise(resolve => browser.contextMenus.removeAll(resolve)).then(createMenus)
  : createMenus();

browser.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.sessions) {
    menusReady.then(() => syncWorkMenus(changes.sessions.newValue));
  }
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
  const action = browser.action || browser.browserAction;
  if (!action) return;
  action.setBadgeText({ text });
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => action.setBadgeText({ text: "" }), 3000);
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
      case "ARCHIVE_WORK": return archiveWork(msg.sessionId);
      case "REORDER_ENTRY": return reorderEntry(msg);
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
      default: return { ok: false, error: "Unknown message type" };
    }
  };
  enqueue(handle).then(sendResponse, () => sendResponse({ ok: false }));
  return true;
});
