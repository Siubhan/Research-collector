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
  byId("trash-count").textContent = res.trashCount ? " (" + res.trashCount + ")" : "";
  renderSessions();
  renderColorFilter();
  renderEntries();
}

// ─── Sessions render ──────────────────────────────────────────────────────────

const picker = document.getElementById("work-picker");
const workSearch = document.getElementById("work-search");

function filterWorks() {
  const query = workSearch.value.trim().toLowerCase();
  const list = document.getElementById("sessions-list");
  for (const row of list.children) {
    row.hidden = !row.querySelector(".chip-name").title.toLowerCase().includes(query);
  }
  list.classList.toggle("no-match", !list.querySelector(".session-chip:not([hidden])"));
}

workSearch.addEventListener("input", filterWorks);
picker.addEventListener("toggle", () => {
  if (picker.open) {
    workSearch.focus();
  } else {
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

function renderSessions() {
  const active = state.sessions[state.activeSession];
  document.getElementById("work-dot").style.background = active.color || "#7c6af7";
  document.getElementById("work-count").textContent = active.entries.length;
  document.getElementById("session-name").title = active.name;
  const list = document.getElementById("sessions-list");
  list.innerHTML = "";
  const sessions = Object.values(state.sessions).sort((a,b) => Number(!!b.pinned) - Number(!!a.pinned));
  sessions.forEach(s => {
    const chip = document.createElement("div");
    chip.className = "session-chip" + (s.id === state.activeSession ? " active" : "");
    const pin = makeElement("button", "chip-pin", s.pinned ? "◆" : "◇",
      s.pinned ? t("Открепить", "Unpin project") : t("Закрепить", "Pin project"));
    pin.setAttribute("aria-pressed", String(!!s.pinned));
    chip.append(
      colorDot(s.color),
      makeElement("button", "chip-name", s.name, s.name),
      makeElement("span", "chip-count", s.entries.length, t("Количество цитат", "Quote count")),
      pin,
      makeElement("button", "chip-edit", "✎", t("Редактировать", "Edit")),
      makeElement("button", "chip-del", "×", t("Удалить", "Delete"))
    );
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
    list.appendChild(chip);
  });
  filterWorks();
}

// ─── Color filter ─────────────────────────────────────────────────────────────

const PALETTE = ["#7c6af7","#f76a6a","#6af7a0","#f7c46a","#6ac8f7","#f76ac8","#a0f76a","#f7a06a"];

function renderColorFilter() {
  const session = state.sessions[state.activeSession];
  const container = document.getElementById("color-filter");
  container.innerHTML = "";
  if (!session) return;

  // Собираем только те цвета, которые реально используются
  const usedColors = [...new Set(scopeEntries().map(e => e.color).filter(Boolean))];
  if (!usedColors.includes(activeColorFilter)) activeColorFilter = "";

  usedColors.forEach(color => {
    const btn = document.createElement("button");
    btn.className = "filter-dot" + (activeColorFilter === color ? " active" : "");
    btn.style.background = color;
    btn.title = t("Фильтр по цвету ", "Filter by color ") + color;
    btn.setAttribute("aria-pressed", String(activeColorFilter === color));
    btn.addEventListener("click", () => {
      activeColorFilter = activeColorFilter === color ? "" : color;
      renderColorFilter();
      renderEntries();
    });
    container.appendChild(btn);
  });
}

// ─── Entries render ───────────────────────────────────────────────────────────

function getSortedFilteredEntries(query = "") {
  const session = state.sessions[state.activeSession];
  if (!session) return [];

  let entries = scopeEntries();

  if (favoritesOnly) entries = entries.filter(e => e.favorite);
  // Фильтр по тексту
  const q = query.toLowerCase().trim();
  if (q) {
    entries = entries.filter(e =>
      e.text.toLowerCase().includes(q) ||
      (e.title || "").toLowerCase().includes(q) ||
      (e.tags || []).some(tag => tag.toLowerCase().includes(q.replace(/^#/, ""))) ||
      (e.url || "").toLowerCase().includes(q) ||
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
      entries.sort((a, b) => (a.pageTitle || a.url || "").localeCompare(b.pageTitle || b.url || ""));
      break;
    case "color":
      entries.sort((a, b) => (a.color || "").localeCompare(b.color || ""));
      break;
  }

  return entries;
}

function renderEntries() {
  const query = search.value;
  const session = state.sessions[state.activeSession];
  const nameEl = document.getElementById("session-name");
  nameEl.textContent = session ? session.name : "—";
  currentSessionColor = session ? (session.color || "#7c6af7") : "#7c6af7";

  const list = document.getElementById("entries-list");
  const entries = getSortedFilteredEntries(query);

  updateSelection(entries);
  const filtered = Boolean(query.trim() || activeColorFilter || favoritesOnly);
  document.getElementById("search-summary").hidden = !filtered;
  document.getElementById("result-count").textContent =
    t(`Найдено ${entries.length} из ${scopeEntries().length}`, `${entries.length} of ${scopeEntries().length}`);

  if (!entries.length) {
    const hint = filtered
      ? t("Совпадений нет. Измените запрос или сбросьте фильтры.", "No matches. Try another search or clear the filters.")
      : t("Выделите текст на странице и нажмите правую кнопку мыши, чтобы сохранить первую цитату.", "Select text on a page and right-click to save your first quote.");
    list.replaceChildren(makeElement("p", "empty-state", hint));
    return;
  }

  list.innerHTML = "";
  entries.forEach(entry => {
    const accentColor = entry.color || entry.workColor || currentSessionColor;
    const card = document.createElement("div");
    card.className = "entry-card";
    const sourceLabel = entry.pageTitle || shortUrl(entry.url) || "";
    const bar = makeElement("div", "entry-accent-bar");
    bar.style.backgroundColor = accentColor;
    const meta = makeElement("div", "entry-meta");
    meta.append(makeElement("span", "entry-source", sourceLabel));
    if (entry.comment) meta.append(makeElement("span", "entry-comment-badge", t("заметка", "note")));
    if (byId("global").checked) card.append(makeElement("div", "work-label", entry.workName));
    card.append(bar, makeElement("button", "entry-delete-btn", "×", t("Удалить", "Delete")));
    if (entry.title) card.append(makeElement("div", "entry-title", entry.title));
    card.append(makeElement("div", "entry-text", (entry.favorite ? "★ " : "") + entry.text), meta);
    card.querySelector(".entry-delete-btn").addEventListener("click", async e => {
      e.stopPropagation();
      if (!await confirmDelete(t("Удалить цитату вместе с комментарием?", "Delete this quote and its comment?"))) return;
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
const editButton = document.getElementById("modal-edit");

function setEntryEditing(editing) {
  entryModal.classList.toggle("editing", editing);
  if (editing) originalFields = editorSnapshot();
  editButton.textContent = editing ? t("Отмена", "Cancel") : t("Редактировать", "Edit");
  entryModal.querySelector(".modal-body").scrollTop = 0;
  if (editing) document.getElementById("modal-title").focus();
}

function openEntryModal(entry) {
  document.getElementById("preview-title").textContent = entry.title || "";
  const quote = document.getElementById("preview-text");
  quote.textContent = entry.text;
  quote.style.borderLeftColor = entry.color || entry.workColor || currentSessionColor;
  document.getElementById("preview-comment").textContent = entry.comment || "";
  editButton.onclick = () => {
    if (!canDiscard()) return;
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
    entry.savedAt ? new Date(entry.savedAt).toLocaleString("ru") : "";

  updateEntrySwatches();
  entryModal.classList.remove("hidden");
  setEntryEditing(false);
}

function updateEntrySwatches() {
  document.querySelectorAll("#entry-color-picker .color-swatch").forEach(btn => {
    btn.classList.toggle("selected", btn.dataset.color === selectedEntryColor);
  });
}

document.querySelectorAll("#entry-color-picker .color-swatch").forEach(btn => {
  btn.addEventListener("click", () => {
    selectedEntryColor = btn.dataset.color;
    updateEntrySwatches();
  });
});

document.getElementById("modal-close").addEventListener("click", () => {
  if (!canDiscard()) return;
  setEntryEditing(false);
  loadAll();
  document.getElementById("modal-entry").classList.add("hidden");
});

document.getElementById("modal-save").addEventListener("click", async () => {
  const saved = await send({
    type: "UPDATE_ENTRY",
    entryId: currentEntryId,
    fields: {
      title:   document.getElementById("modal-title").value.trim(),
      text:    document.getElementById("modal-text").value.trim(),
      comment: document.getElementById("modal-comment").value.trim(),
      tags: [...new Set(document.getElementById("tags").value.split(",").map(tag => tag.trim()).filter(Boolean))],
      color:   selectedEntryColor
    }
  });
  if (!saved.ok) return notify(t("Не удалось сохранить", "Save failed"));
  setEntryEditing(false);
  document.getElementById("modal-entry").classList.add("hidden");
  await loadAll();
});

document.getElementById("modal-delete").addEventListener("click", async () => {
  if (!await confirmDelete(t("Удалить цитату вместе с комментарием?", "Delete this quote and its comment?"))) return;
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
    .filter(s => s.id !== exclude)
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
    btn.classList.toggle("selected", btn.dataset.color === selectedSessionColor);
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

// ─── Export ───────────────────────────────────────────────────────────────────

document.getElementById("btn-export-json").addEventListener("click", () => exportJson(state.sessions[state.activeSession]));
document.getElementById("btn-export-txt").addEventListener("click", () => exportTxt(state.sessions[state.activeSession]));
document.getElementById("btn-export-md").addEventListener("click", () => exportMarkdown(state.sessions[state.activeSession]));

// ─── Live update from background ─────────────────────────────────────────────

browser.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.trash && byId("trash-dialog").open) renderTrash();
  if (!changes.sessions && !changes.trash) return;
  // Не обновляем пока открыта модалка цитаты — иначе сбросятся несохранённые изменения
  const modalOpen = !document.getElementById("modal-entry").classList.contains("hidden");
  if (!modalOpen) loadAll();
});

// ─── Start ────────────────────────────────────────────────────────────────────

loadAll();
