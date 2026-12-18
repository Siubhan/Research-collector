// ─── Helpers ──────────────────────────────────────────────────────────────────

function send(msg) {
  return browser.runtime.sendMessage(msg);
}

function confirmDelete(question, permanent = false) {
  document.querySelector("#confirm-delete p").hidden = permanent;
  const dialog = document.getElementById("confirm-delete");
  document.getElementById("delete-question").textContent = question;
  dialog.returnValue = "cancel";
  return new Promise(resolve => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "delete"), { once: true });
    dialog.showModal();
  });
}

function makeElement(tag, className, text = "", title = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  if (title) node.title = title;
  return node;
}

function colorDot(color) {
  const dot = makeElement("span", "chip-dot");
  dot.style.backgroundColor = color || "#7c6af7";
  return dot;
}

function shortUrl(url) {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/#.*/, "");
    const short = u.hostname + (path.length > 24 ? path.slice(0, 24) + "…" : path);
    return short;
  } catch {
    return url.slice(0, 40);
  }
}

// ─── State ────────────────────────────────────────────────────────────────────

let state = { sessions: {}, activeSession: null };
let currentEntryId = null;
let currentSessionColor = "#7c6af7";
let editingSessionId = null;
let selectedSessionColor = "#7c6af7";
let selectedEntryColor = "";
let activeColorFilter = "";
let favoritesOnly = false;
let currentSort = "date-desc";

// ─── Init ─────────────────────────────────────────────────────────────────────

async function loadAll() {
  const res = await send({ type: "GET_SESSIONS" });
  state = res;
  if (reading()) {
    const fresh = scopeEntries().find(entry => entry.id === currentEntryId);
    if (!fresh) { toggleFocus(false); entryModal.classList.add("hidden"); }
    else if (isSplit()) {
      const body = entryModal.querySelector(".modal-body");
      const scroll = body.scrollTop;
      openEntryModal(fresh);
      body.scrollTop = scroll;
    }
  }
  byId("trash-count").textContent = res.trashCount ? " (" + res.trashCount + ")" : "";
  renderSessions();
  renderColorFilter();
  renderEntries();
}

// ─── Sessions render ──────────────────────────────────────────────────────────

const picker = document.getElementById("work-picker");
const workSearch = document.getElementById("work-search");

const manageWorks = byId("manage-works");
function setManaging(enabled) {
  picker.classList.toggle("managing", enabled);
  manageWorks.setAttribute("aria-pressed", String(enabled));
  manageWorks.textContent = enabled ? t("Готово", "Done") : t("Править", "Edit");
}
setManaging(false);
manageWorks.onclick = () => setManaging(!picker.classList.contains("managing"));

function filterWorks() {
  const query = workSearch.value.trim().toLowerCase();
  const list = document.getElementById("sessions-list");
  for (const row of list.querySelectorAll(".session-chip")) {
    row.hidden = !row.querySelector(".chip-name").title.toLowerCase().includes(query);
  }
  if (!list.children.length) return;
  const hasPinned = !!list.querySelector(".pinned:not([hidden])");
  list.querySelector(".pinned-heading").hidden = !hasPinned;
  list.querySelector(".other-heading").hidden = !hasPinned || !list.querySelector(".session-chip:not(.pinned,[hidden])");
  list.classList.toggle("no-match", !list.querySelector(".session-chip:not([hidden])"));
}

workSearch.addEventListener("input", filterWorks);
picker.addEventListener("toggle", () => {
  if (picker.open) {
    workSearch.focus();
  } else {
    setManaging(false);
    workSearch.value = "";
    filterWorks();
  }
});
document.addEventListener("click", event => {
  if (!event.composedPath().includes(picker)) picker.open = false;
});
picker.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    picker.open = false;
    picker.querySelector("summary").focus();
  }
});

function lineIcon(path) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const shape = document.createElementNS(svg.namespaceURI, "path");
  shape.setAttribute("d", path);
  svg.append(shape);
  return svg;
}

function workAction(className, label, path) {
  const button = makeElement("button", className, "", label);
  button.setAttribute("aria-label", label);
  button.append(lineIcon(path));
  return button;
}

function renderSessions() {
  const active = state.sessions[state.activeSession];
  document.getElementById("work-dot").style.background = active.color || "#7c6af7";
  document.getElementById("work-count").textContent = active.entries.length;
  document.getElementById("session-name").title = active.name;
  const list = document.getElementById("sessions-list");
  const pinnedHeading = makeElement("h2", "work-group pinned-heading", t("Закреплённые", "Pinned"));
  const otherHeading = makeElement("h2", "work-group other-heading", t("Остальные работы", "Other projects"));
  list.replaceChildren(pinnedHeading, otherHeading);
  const sessions = Object.values(state.sessions).filter(w => !w.archived).sort((a,b) => Number(!!b.pinned) - Number(!!a.pinned));
  sessions.forEach(s => {
    const chip = document.createElement("div");
    chip.className = "session-chip" + (s.id === state.activeSession ? " active" : "");
    const name = makeElement("button", "chip-name", s.name, s.name);
    const pin = workAction("chip-pin", s.pinned ? t("Открепить", "Unpin project") : t("Закрепить", "Pin project"),
      "M7 3h10l-2 2v5l4 4v1H5v-1l4-4V5ZM12 15v7");
    pin.setAttribute("aria-pressed", String(!!s.pinned));
    const actions = makeElement("div", "chip-actions");
    const archive = workAction("chip-archive", t("В архив", "Archive"), "M3 4h18v5H3ZM5 9v11h14V9M10 13h4");
    archive.disabled = sessions.length === 1;
    archive.onclick = event => {
      event.stopPropagation();
      changeArchive(s.id);
    };
    actions.append(archive, pin,
      workAction("chip-edit", t("Редактировать", "Edit"), "M4 16 17 3l4 4L8 20l-5 1ZM14 6l4 4"),
      workAction("chip-del", t("Удалить", "Delete"), "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"));
    const folder = lineIcon("M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z");
    folder.style.color = s.color || "var(--muted)";
    chip.classList.toggle("pinned", !!s.pinned);
    chip.append(folder, name);
    if (s.id === state.activeSession) {
      name.setAttribute("aria-current", "true");
      chip.append(lineIcon("M4 12l5 5L20 6"));
    }
    chip.append(makeElement("span", "chip-count", s.entries.length, t("Количество цитат", "Quote count")), actions);
    pin.onclick = async event => {
      event.stopPropagation();
      await send({ type: "PIN_WORK", sessionId: s.id });
      await loadAll();
    };
    chip.querySelector(".chip-edit").addEventListener("click", e => {
      e.stopPropagation();
      picker.open = false;
      openSessionModal(s);
    });
    const deleteButton = chip.querySelector(".chip-del");
    if (sessions.length === 1) {
      deleteButton.disabled = true;
      deleteButton.title = t("Последнюю работу удалить нельзя", "You cannot delete the last project");
    }
    deleteButton.addEventListener("click", async e => {
      e.stopPropagation();
      picker.open = false;
      if (!await confirmDelete(t(`Удалить работу «${s.name}»? Цитат в работе — ${s.entries.length}.`, `Delete “${s.name}” and its ${s.entries.length} quotes?`))) return;
      const res = await send({ type: "DELETE_SESSION", sessionId: s.id });
      if (res.ok) {
        offerRestore(s.id);
        if (res.activeSession) state.activeSession = res.activeSession;
        activeColorFilter = "";
        await loadAll();
      }
    });
    chip.addEventListener("click", async () => {
      picker.open = false;
      const result = await send({ type: "SWITCH_SESSION", sessionId: s.id });
      if (!result.ok) return loadAll();
      state.activeSession = s.id;
      byId("global").checked = false;
      setSelecting(false);
      activeColorFilter = "";
      renderSessions();
      renderColorFilter();
      renderEntries();
    });
    list.insertBefore(chip, s.pinned ? otherHeading : null);
  });
  renderArchive();
  filterWorks();
}

// ─── Color filter ─────────────────────────────────────────────────────────────



function renderColorFilter() {
  const session = state.sessions[state.activeSession];
  const container = document.getElementById("color-filter");
  container.innerHTML = "";
  if (!session) return;

  // Собираем только те цвета, которые реально используются
  const colors = new Set(scopeEntries().map(e => e.color || ""));
  const usedColors = colors.size > 1 ? [...colors].filter(Boolean) : [];
  if (!usedColors.includes(activeColorFilter)) activeColorFilter = "";

  usedColors.forEach(color => {
    const btn = document.createElement("button");
    btn.className = "filter-dot" + (activeColorFilter === color ? " active" : "");
    btn.style.background = color;
    btn.title = t("Фильтр по цвету ", "Filter by color ") + (colorNames[color] || color);
    btn.setAttribute("aria-label", btn.title);
    btn.setAttribute("aria-pressed", String(activeColorFilter === color));
    btn.addEventListener("click", () => {
      activeColorFilter = activeColorFilter === color ? "" : color;
      renderColorFilter();
      renderEntries();
    });
    container.appendChild(btn);
    if (activeColorFilter === color && colorNames[color]) container.append(makeElement("small", "active-label", colorNames[color]));
  });
}

// ─── Entries render ───────────────────────────────────────────────────────────

let sectionFilter = null;
let draggedEntry = null;
let sectionScope;

function sectionNames(entries) {
  return [...new Set(entries.map(e => e.section).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

function renderSections() {
  const scope = byId("global").checked ? null : state.activeSession;
  const names = sectionNames(scopeEntries());
  if (scope !== sectionScope || !names.length || (sectionFilter && !names.includes(sectionFilter))) sectionFilter = null;
  sectionScope = scope;
  const row = byId("sections");
  row.hidden = !names.length;
  row.replaceChildren();
  if (!names.length) return;
  for (const name of [null, ...names, ""]) {
    const label = name === null ? t("Все разделы", "All sections") : name || t("Без раздела", "Unfiled");
    const button = makeElement("button", "chip-btn", label, label);
    button.setAttribute("aria-pressed", String(sectionFilter === name));
    button.onclick = () => {
      sectionFilter = name;
      renderEntries();
    };
    if (name !== null) {
      button.ondragover = event => {
        if (draggedEntry) event.preventDefault();
      };
      button.ondrop = async event => {
        if (!draggedEntry) return;
        event.preventDefault();
        const entryId = draggedEntry;
        draggedEntry = null;
        const result = await send({ type: "UPDATE_ENTRY", entryId, fields: { section: name } });
        if (!result.ok) return notify(t("Не удалось сохранить", "Save failed"));
        await loadAll();
        notify(label);
      };
    }
    row.append(button);
  }
}

function getSortedFilteredEntries(query = "") {
  const session = state.sessions[state.activeSession];
  if (!session) return [];

  let entries = scopeEntries();
  if (sectionFilter !== null) entries = entries.filter(e => (e.section || "") === sectionFilter);

  if (usage.value) entries = entries.filter(e => !!e.used === (usage.value === "used"));
  if (originFilter.value) entries = entries.filter(e => publicationUrl(e) === originFilter.value);
  if (favoritesOnly) entries = entries.filter(e => e.favorite);
  // Фильтр по тексту
  const q = query.toLowerCase().trim();
  if (q.startsWith("#") && q.length > 1) {
    entries = entries.filter(e => (e.tags || []).some(tag => tag.toLowerCase() === q.slice(1)));
  } else if (q) {
    entries = entries.filter(e =>
      e.text.toLowerCase().includes(q) ||
      (e.title || "").toLowerCase().includes(q) ||
      (e.tags || []).some(tag => tag.toLowerCase().includes(q.replace(/^#/, ""))) ||
      (e.url || "").toLowerCase().includes(q) ||
      Object.values(e.bibliography || {}).some(value => value.toLowerCase().includes(q)) ||
      (e.pageTitle || "").toLowerCase().includes(q) ||
      (e.comment || "").toLowerCase().includes(q)
    );
  }

  // Фильтр по цвету
  if (activeColorFilter) {
    entries = entries.filter(e => e.color === activeColorFilter);
  }

  // Сортировка
  switch (currentSort) {
    case "date-asc":
      entries.sort((a, b) => a.savedAt - b.savedAt);
      break;
    case "date-desc":
      entries.sort((a, b) => b.savedAt - a.savedAt);
      break;
    case "source":
      entries.sort((a, b) => publicationUrl(a).localeCompare(publicationUrl(b)));
      break;
    case "color":
      entries.sort((a, b) => (a.color || "").localeCompare(b.color || ""));
      break;
  }

  return entries.sort((a,b) => Number(!!b.pinned) - Number(!!a.pinned));
}

function renderEntries() {
  syncFilters();
  renderSections();
  const query = search.value;
  const session = state.sessions[state.activeSession];
  const nameEl = document.getElementById("session-name");
  nameEl.textContent = session ? session.name : "—";
  currentSessionColor = session ? (session.color || "#7c6af7") : "#7c6af7";

  const list = document.getElementById("entries-list");
  const entries = getSortedFilteredEntries(query);

  if (isSplit() && reading() && (selecting || !entries.some(entry => entry.id === currentEntryId))) {
    toggleFocus(false);
    entryModal.classList.add("hidden");
  }
  updateSelection(entries);
  const filtered = Boolean(usage.value || originFilter.value || sectionFilter !== null || query.trim() || activeColorFilter || favoritesOnly);
  document.getElementById("search-summary").hidden = !filtered;
  document.getElementById("result-count").textContent =
    t(`Найдено ${entries.length} из ${scopeEntries().length}`, `${entries.length} of ${scopeEntries().length}`);

  if (!entries.length) {
    const hint = filtered
      ? t("Совпадений нет. Измените запрос или сбросьте фильтры.", "No matches. Try another search or clear the filters.")
      : t("Нажмите «+ Заметка» или сохраните выделенный текст через контекстное меню страницы.", "Click “+ Note” or right-click selected text on a page to save a quote.");
    list.replaceChildren(makeElement("p", "empty-state", hint));
    return;
  }

  list.innerHTML = "";
  let previousSource;
  entries.forEach(entry => {
    const key = publicationUrl(entry);
    if (currentSort === "source" && key !== previousSource) {
      list.append(makeElement("h3", "source-group", key ? sourceTitle(entry) : t("Заметки", "Notes")));
      previousSource = key;
    }
    const accentColor = entry.color || entry.workColor || currentSessionColor;
    const card = document.createElement("div");
    card.className = "entry-card";
    card.dataset.id = entry.id;
    if (reading() && entry.id === currentEntryId) card.setAttribute("aria-current", "true");
    if (!selecting) {
      card.tabIndex = 0;
      card.onkeydown = event => {
        if (event.target === card && ["Enter", " "].includes(event.key)) {
          event.preventDefault();
          card.click();
        }
      };
    }
    card.draggable = !selecting;
    card.ondragstart = event => {
      draggedEntry = entry.id;
      event.dataTransfer.setData("application/x-research-collector-entry", entry.id);
      event.dataTransfer.effectAllowed = "move";
    };
    card.ondragend = () => { draggedEntry = null; };
    const sourceLabel = entry.url ? sourceTitle(entry) : t("Заметка", "Note");
    const marker = lineIcon(entry.url
      ? "M10 6H4v7h5q0 4-4 5M10 6v7M20 6h-6v7h5q0 4-4 5M20 6v7"
      : "M4 4h16v11l-5 5H4ZM15 20v-5h5M8 9h8M8 13h3");
    marker.classList.add("entry-marker");
    marker.style.color = accentColor;
    const meta = makeElement("div", "entry-meta");
    const source = sourceLabel + pageLabel(entry);
    meta.append(makeElement("span", "entry-source", source, source));
    if (entry.section) meta.append(makeElement("span", "entry-source", entry.section, entry.section));
    if (entry.pinned) meta.prepend(makeElement("span", "entry-used", t("Закреплено", "Pinned")));
    if (entry.used) meta.append(makeElement("span", "entry-used", t("Использовано", "Used")));
    if (entry.comment) {
      const comment = makeElement("span", "comment-mark", "", t("Комментарий", "Comment"));
      comment.append(lineIcon("M3 4h18v13H9l-5 4v-4H3ZM7 9h10M7 13h6"));
      meta.append(comment);
    }
    if (byId("global").checked) card.append(makeElement("div", "work-label", entry.workName));
    card.append(marker, makeElement("button", "entry-delete-btn", "×", t("Удалить", "Delete")));
    if (entry.title) card.append(makeElement("div", "entry-title", entry.title));
    card.append(makeElement("div", "entry-text", (entry.favorite ? "★ " : "") + entry.text), meta);
    decorateCard(card, entry, query);
    card.querySelector(".entry-delete-btn").addEventListener("click", async e => {
      e.stopPropagation();
      if (!await confirmDelete(t("Удалить запись вместе с комментарием?", "Delete this entry and its comment?"))) return;
      if (!await removeEntry(entry.id)) return;
      await loadAll();
    });
    if (selecting) {
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = selected.has(entry.id);
      check.setAttribute("aria-label", t("Выбрать", "Select"));
      card.prepend(check);
      card.onclick = event => {
        if (event.target !== check) check.checked = !check.checked;
        if (check.checked) selected.add(entry.id);
        else selected.delete(entry.id);
        updateSelection(entries);
      };
    } else card.onclick = () => openEntryModal(entry);
    list.appendChild(card);
  });
}

// ─── Entry modal ──────────────────────────────────────────────────────────────

const entryModal = document.getElementById("modal-entry");
const libraryTab = new URLSearchParams(location.search).has("library");
const wideScreen = matchMedia("(min-width: 840px)");
document.body.classList.toggle("library", libraryTab);
byId("library-open").hidden = libraryTab;
byId("library-open").onclick = () => browser.tabs.create({
  url: browser.runtime.getURL("sidebar/sidebar.html?library")
});

function isSplit() {
  return libraryTab && wideScreen.matches;
}

function reading() {
  return !entryModal.classList.contains("hidden") && !entryModal.classList.contains("editing");
}

function updateTextStats() {
  const text = byId("modal-text").value;
  const words = text.match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu)?.length || 0;
  const chars = Array.from(text).length;
  byId("text-stats").textContent = t(`Слов ${words} · Знаков ${chars}`, `Words ${words} · Characters ${chars}`);
}
byId("modal-text").addEventListener("input", updateTextStats);

const editButton = document.getElementById("modal-edit");

function setEntryEditing(editing) {
  entryModal.classList.toggle("editing", editing);
  if (editing) toggleFocus(false);
  document.querySelector(".app").inert = editing || entryModal.classList.contains("focus-mode");
  if (editing) {
    originalFields = editorSnapshot();
    offerDraft();
    entryModal.querySelector(".entry-editor").append(byId("reading-source"));
  } else {
    byId("preview-comment").before(byId("reading-source"));
  }
  editButton.textContent = editing ? t("Отмена", "Cancel") : t("Редактировать", "Edit");
  entryModal.querySelector(".modal-body").scrollTop = 0;
  if (editing) document.getElementById("modal-title").focus();
}

byId("note-new").onclick = () => {
  openEntryModal({ workId: state.activeSession, text: "", url: "" });
  setEntryEditing(true);
  byId("modal-text").focus();
};

const publicationFields = ["title", "author", "publisher", "year"];
let initialPublication;
function readPublication() {
  return Object.fromEntries(publicationFields.map(key => [key, byId("pub-" + key).value.trim()]));
}

function openEntryModal(entry) {
  byId("entry-heading").textContent = entry.url ? t("Цитата", "Quote") : t("Заметка", "Note");
  editButton.hidden = false;
  byId("section-name").value = entry.id ? entry.section || "" : sectionFilter || "";
  const names = sectionNames(state.sessions[entry.workId]?.entries || []);
  byId("section-list").replaceChildren(...names.map(name => new Option(name, name)));
  byId("page-number").value = entry.page || "";
  byId("publication").hidden = !entry.url;
  byId("publication").open = false;
  for (const key of publicationFields) {
    byId("pub-" + key).value = entry.bibliography?.[key] || (key === "title" ? entry.pageTitle || "" : "");
  }
  initialPublication = JSON.stringify(readPublication());
  byId("source-label").textContent = (entry.url ? sourceTitle(entry) : "") + pageLabel(entry);
  for (const id of ["page-number", "page-label", "source-label", "modal-url", "copy-ref"]) {
    byId(id).hidden = !entry.url;
  }
  byId("modal-comment").placeholder = t("Добавьте комментарий…", "Add a comment…");
  document.getElementById("preview-title").textContent = entry.title || "";
  const quote = document.getElementById("preview-text");
  quote.textContent = entry.text;
  quote.style.borderLeftColor = entry.color || entry.workColor || currentSessionColor;
  document.getElementById("preview-comment").textContent = entry.comment || "";
  editButton.onclick = () => {
    if (!canDiscard()) return;
    if (!entry.id) {
      setEntryEditing(false);
      return byId("modal-close").click();
    }
    if (entryModal.classList.contains("editing")) openEntryModal(entry);
    else setEntryEditing(true);
  };

  setupReading(entry);
  currentEntryId = entry.id;
  currentWork = entry.workId;
  selectedEntryColor = entry.color || "";

  document.getElementById("modal-title").value = entry.title || "";
  document.getElementById("modal-text").value = entry.text;
  const urlEl = document.getElementById("modal-url");
  urlEl.textContent = sourceUrl(entry.url);
  urlEl.removeAttribute("href");
  if (/^(https?|file):/i.test(entry.url)) urlEl.href = navigationUrl(entry);
  document.getElementById("modal-comment").value = entry.comment || "";
  document.getElementById("modal-date").textContent =
    entry.savedAt ? new Date(entry.savedAt).toLocaleString("ru") : state.sessions[currentWork]?.name || "";

  setupStudio(entry);
  updateEntrySwatches();
  updateTextStats();
  for (const card of document.querySelectorAll(".entry-card")) {
    if (card.dataset.id === entry.id) card.setAttribute("aria-current", "true");
    else card.removeAttribute("aria-current");
  }
  entryModal.classList.remove("hidden");
  setEntryEditing(false);
}

function updateEntrySwatches() {
  document.querySelectorAll("#entry-color-picker .color-swatch").forEach(btn => {
    const chosen = btn.dataset.color === selectedEntryColor;
    btn.classList.toggle("selected", chosen);
    btn.setAttribute("aria-pressed", String(chosen));
  });
}

document.querySelectorAll("#entry-color-picker .color-swatch").forEach(btn => {
  btn.addEventListener("click", () => {
    selectedEntryColor = btn.dataset.color;
    saveDraft();
    updateEntrySwatches();
  });
});

document.getElementById("modal-close").addEventListener("click", () => {
  if (dirty()) saveDraft();
  toggleFocus(false);
  setEntryEditing(false);
  loadAll();
  document.getElementById("modal-entry").classList.add("hidden");
});

document.getElementById("modal-save").addEventListener("click", async () => {
  const fields = {
      title:   document.getElementById("modal-title").value.trim(),
      text:    document.getElementById("modal-text").value.trim(),
      comment: document.getElementById("modal-comment").value.trim(),
      tags: [...new Set(document.getElementById("tags").value.split(",").map(tag => tag.trim()).filter(Boolean))],
      section: byId("section-name").value.trim(),
      page: byId("page-number").value.trim(),
      links: [...noteLinks], formatted, color: selectedEntryColor
  };
  if (!byId("publication").hidden && JSON.stringify(readPublication()) !== initialPublication) {
    fields.bibliography = readPublication();
  }
  if (!fields.text) {
    byId("modal-text").focus();
    return notify(t("Введите текст записи", "Enter some text"));
  }
  const creating = !currentEntryId;
  const message = creating
    ? { type: "ADD_ENTRY", sessionId: currentWork, entry: { ...fields, url: "", pageTitle: "" } }
    : { type: "UPDATE_ENTRY", entryId: currentEntryId, fields };
  const button = byId("modal-save");
  button.disabled = true;
  let saved;
  try {
    saved = await send(message);
    if (saved.duplicate) {
      if (!confirm(t("Такой текст уже есть. Сохранить ещё раз?", "This text already exists. Save again?"))) return;
      saved = await send({ ...message, allowDuplicate: true });
    }
  } finally {
    button.disabled = false;
  }
  if (creating && saved.ok) notify(t("Заметка сохранена", "Note saved"));
  if (!saved.ok) return notify(t("Не удалось сохранить", "Save failed"));
  clearDraft();
  setEntryEditing(false);
  if (!isSplit() || creating) entryModal.classList.add("hidden");
  await loadAll();
});

document.getElementById("modal-delete").addEventListener("click", async () => {
  if (!await confirmDelete(t("Удалить запись вместе с комментарием?", "Delete this entry and its comment?"))) return;
  if (!await removeEntry(currentEntryId)) return;
  document.getElementById("modal-entry").classList.add("hidden");
  await loadAll();
});

// ─── Move modal ───────────────────────────────────────────────────────────────

byId("btn-move").onclick = () => showMove([currentEntryId], currentWork);

function showMove(ids, exclude) {
  const moveList = document.getElementById("move-sessions-list");
  moveList.innerHTML = "";

  Object.values(state.sessions)
    .filter(s => !s.archived && s.id !== exclude)
    .forEach(s => {
      const btn = document.createElement("button");
      btn.className = "move-session-btn";
      btn.append(colorDot(s.color), s.name);
      btn.addEventListener("click", async () => {
        const result = await send({ type: "MOVE_ENTRIES", moves: ids.map(id => ({ id, target: s.id })) });
        if (!result.ok) return notify(t("Выберите другую работу", "Choose another project"));
        notify(t("Перенесено", "Moved"), { type: "MOVE_ENTRIES", moves: result.undo });
        setSelecting(false);
        document.getElementById("modal-move").classList.add("hidden");
        document.getElementById("modal-entry").classList.add("hidden");
        await loadAll();
      });
      moveList.appendChild(btn);
    });

  if (moveList.children.length === 0) {
    moveList.append(makeElement("p", "empty-state", t("Нет других работ", "No other projects")));
  }

  document.getElementById("modal-move").classList.remove("hidden");
}

document.getElementById("modal-move-close").addEventListener("click", () => {
  document.getElementById("modal-move").classList.add("hidden");
});

// ─── Session modal ────────────────────────────────────────────────────────────

function openSessionModal(session = null) {
  editingSessionId = session ? session.id : null;
  selectedSessionColor = session ? (session.color || "#7c6af7") : "#7c6af7";
  document.getElementById("modal-session-title").textContent = session ? t("Редактировать работу", "Edit project") : t("Новая работа", "New project");
  document.getElementById("modal-session-name").value = session ? session.name : "";
  updateSessionSwatches();
  document.getElementById("modal-session").classList.remove("hidden");
}

function updateSessionSwatches() {
  document.querySelectorAll("#modal-session .color-swatch").forEach(btn => {
    const chosen = btn.dataset.color === selectedSessionColor;
    btn.classList.toggle("selected", chosen);
    btn.setAttribute("aria-pressed", String(chosen));
  });
}

document.querySelectorAll("#modal-session .color-swatch").forEach(btn => {
  btn.addEventListener("click", () => {
    selectedSessionColor = btn.dataset.color;
    updateSessionSwatches();
  });
});

document.getElementById("modal-session-close").addEventListener("click", () => {
  document.getElementById("modal-session").classList.add("hidden");
});
document.getElementById("modal-session-cancel").addEventListener("click", () => {
  document.getElementById("modal-session").classList.add("hidden");
});

document.getElementById("modal-session-save").addEventListener("click", async () => {
  const name = document.getElementById("modal-session-name").value.trim();
  if (!name) return;
  if (editingSessionId) {
    await send({ type: "RENAME_SESSION", sessionId: editingSessionId, name, color: selectedSessionColor });
  } else {
    await send({ type: "CREATE_SESSION", name, color: selectedSessionColor });
  }
  document.getElementById("modal-session").classList.add("hidden");
  await loadAll();
});

document.getElementById("btn-new-session").addEventListener("click", () => openSessionModal());

// ─── Search + sort ────────────────────────────────────────────────────────────

const search = document.getElementById("search");
search.addEventListener("input", renderEntries);
document.getElementById("reset-filters").addEventListener("click", () => {
  sectionFilter = null;
  usage.value = originFilter.value = "";
  search.value = "";
  setFavorites(false);
  activeColorFilter = "";
  renderColorFilter();
  renderEntries();
  search.focus();
});

document.getElementById("sort-select").addEventListener("change", e => {
  currentSort = e.target.value;
  renderEntries();
});


// ─── Live update from background ─────────────────────────────────────────────

browser.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.trash && byId("trash-dialog").open) renderTrash();
  if (!changes.sessions && !changes.trash) return;
  // Не обновляем пока открыта модалка цитаты — иначе сбросятся несохранённые изменения
  const modalOpen = !document.getElementById("modal-entry").classList.contains("hidden");
  if (!modalOpen || (isSplit() && reading())) loadAll();
});

// ─── Start ────────────────────────────────────────────────────────────────────

loadAll();

byId("references-open").onclick = () => {
  const work = state.sessions[state.activeSession];
  const { lines } = references(work.entries);
  byId("refs-name").textContent = work.name;
  byId("refs-list").textContent = lines.join("\n\n") || t("В работе пока нет источников", "No sources in this project yet");
  byId("refs-status").textContent = "";
  byId("refs-copy").disabled = !lines.length;
  byId("refs-copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      byId("refs-status").textContent = t("Скопировано", "Copied");
    } catch {
      byId("refs-status").textContent = t("Выделите список и скопируйте вручную", "Select and copy the list manually");
    }
  };
  byId("references").showModal();
};
