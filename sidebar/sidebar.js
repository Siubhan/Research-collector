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

function escapeHtml(str) {
  return String(str).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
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
  const sessions = Object.values(state.sessions);
  sessions.forEach(s => {
    const chip = document.createElement("div");
    chip.className = "session-chip" + (s.id === state.activeSession ? " active" : "");
    chip.innerHTML = `
      <span class="chip-dot" style="background:${s.color || "#7c6af7"}"></span>
      <button class="chip-name">${escapeHtml(s.name)}</button>
      <span class="chip-count" title="Количество цитат">${s.entries.length}</span>
      <button class="chip-edit" title="Редактировать">✎</button>
      <button class="chip-del" title="Удалить">×</button>
    `;
    chip.querySelector(".chip-name").title = s.name;
    chip.querySelector(".chip-edit").addEventListener("click", e => {
      e.stopPropagation();
      picker.open = false;
      openSessionModal(s);
    });
    const deleteButton = chip.querySelector(".chip-del");
    if (sessions.length === 1) {
      deleteButton.disabled = true;
      deleteButton.title = "Последнюю работу удалить нельзя";
    }
    deleteButton.addEventListener("click", async e => {
      e.stopPropagation();
      picker.open = false;
      if (!await confirmDelete(`Удалить работу «${s.name}»? Цитат в работе — ${s.entries.length}.`)) return;
      const res = await send({ type: "DELETE_SESSION", sessionId: s.id });
      if (res.ok) {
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
  const usedColors = [...new Set(session.entries.map(e => e.color).filter(Boolean))];
  if (!usedColors.includes(activeColorFilter)) activeColorFilter = "";

  usedColors.forEach(color => {
    const btn = document.createElement("button");
    btn.className = "filter-dot" + (activeColorFilter === color ? " active" : "");
    btn.style.background = color;
    btn.title = "Фильтр по цвету " + color;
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

  let entries = [...session.entries];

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

  const filtered = Boolean(query.trim() || activeColorFilter || favoritesOnly);
  document.getElementById("search-summary").hidden = !filtered;
  document.getElementById("result-count").textContent =
    `Найдено ${entries.length} из ${session?.entries.length || 0}`;

  if (!entries.length) {
    list.innerHTML = filtered
      ? '<p class="empty-state">Совпадений нет. Измените запрос или сбросьте фильтры.</p>'
      : '<p class="empty-state">Здесь появятся ваши цитаты.<br>Выделите текст на странице, нажмите правую кнопку мыши и выберите «Сохранить цитату в Research Collector».</p>';
    return;
  }

  list.innerHTML = "";
  entries.forEach(entry => {
    const accentColor = entry.color || currentSessionColor;
    const card = document.createElement("div");
    card.className = "entry-card";
    const sourceLabel = entry.pageTitle || shortUrl(entry.url) || "";
    card.innerHTML = `
      <div class="entry-accent-bar" style="background:${accentColor}"></div>
      <button class="entry-delete-btn" title="Удалить">×</button>
      ${entry.title ? `<div class="entry-title">${escapeHtml(entry.title)}</div>` : ""}
      <div class="entry-text">${entry.favorite ? "★ " : ""}${escapeHtml(entry.text)}</div>
      <div class="entry-meta">
        ${entry.favicon ? `<img class="entry-favicon" src="${escapeHtml(entry.favicon)}" />` : ""}
        <span class="entry-source">${escapeHtml(sourceLabel)}</span>
        ${entry.comment ? `<span class="entry-comment-badge">заметка</span>` : ""}
      </div>
    `;
    const favicon = card.querySelector(".entry-favicon");
    if (favicon) favicon.addEventListener("error", () => { favicon.style.display = "none"; });
    card.querySelector(".entry-delete-btn").addEventListener("click", async e => {
      e.stopPropagation();
      if (!await confirmDelete("Удалить цитату вместе с комментарием?")) return;
      await send({ type: "DELETE_ENTRY", entryId: entry.id });
      await loadAll();
    });
    card.addEventListener("click", () => openEntryModal(entry));
    list.appendChild(card);
  });
}

// ─── Entry modal ──────────────────────────────────────────────────────────────

const entryModal = document.getElementById("modal-entry");
const editButton = document.getElementById("modal-edit");

function setEntryEditing(editing) {
  entryModal.classList.toggle("editing", editing);
  editButton.textContent = editing ? "Отмена" : "Редактировать";
  entryModal.querySelector(".modal-body").scrollTop = 0;
  if (editing) document.getElementById("modal-title").focus();
}

function openEntryModal(entry) {
  document.getElementById("preview-title").textContent = entry.title || "";
  const quote = document.getElementById("preview-text");
  quote.textContent = entry.text;
  quote.style.borderLeftColor = entry.color || currentSessionColor;
  document.getElementById("preview-comment").textContent = entry.comment || "";
  editButton.onclick = () => {
    if (entryModal.classList.contains("editing")) openEntryModal(entry);
    else setEntryEditing(true);
  };

  setupReading(entry);
  currentEntryId = entry.id;
  selectedEntryColor = entry.color || "";

  document.getElementById("modal-title").value = entry.title || "";
  document.getElementById("modal-text").value = entry.text;
  const urlEl = document.getElementById("modal-url");
  urlEl.textContent = entry.url || "";
  urlEl.removeAttribute("href");
  if (/^(https?|file):/i.test(entry.url)) urlEl.href = entry.url;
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
  document.getElementById("modal-entry").classList.add("hidden");
});

document.getElementById("modal-save").addEventListener("click", async () => {
  await send({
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
  document.getElementById("modal-entry").classList.add("hidden");
  await loadAll();
});

document.getElementById("modal-delete").addEventListener("click", async () => {
  if (!await confirmDelete("Удалить цитату вместе с комментарием?")) return;
  await send({ type: "DELETE_ENTRY", entryId: currentEntryId });
  document.getElementById("modal-entry").classList.add("hidden");
  await loadAll();
});

// ─── Move modal ───────────────────────────────────────────────────────────────

document.getElementById("btn-move").addEventListener("click", () => {
  const moveList = document.getElementById("move-sessions-list");
  moveList.innerHTML = "";

  Object.values(state.sessions)
    .filter(s => s.id !== state.activeSession)
    .forEach(s => {
      const btn = document.createElement("button");
      btn.className = "move-session-btn";
      btn.innerHTML = `<span class="chip-dot" style="background:${s.color || "#7c6af7"}"></span>${escapeHtml(s.name)}`;
      btn.addEventListener("click", async () => {
        await send({ type: "MOVE_ENTRY", entryId: currentEntryId, targetSessionId: s.id });
        document.getElementById("modal-move").classList.add("hidden");
        document.getElementById("modal-entry").classList.add("hidden");
        await loadAll();
      });
      moveList.appendChild(btn);
    });

  if (moveList.children.length === 0) {
    moveList.innerHTML = `<p class="empty-state" style="padding:12px 0">Нет других работ</p>`;
  }

  document.getElementById("modal-move").classList.remove("hidden");
});

document.getElementById("modal-move-close").addEventListener("click", () => {
  document.getElementById("modal-move").classList.add("hidden");
});

// ─── Session modal ────────────────────────────────────────────────────────────

function openSessionModal(session = null) {
  editingSessionId = session ? session.id : null;
  selectedSessionColor = session ? (session.color || "#7c6af7") : "#7c6af7";
  document.getElementById("modal-session-title").textContent = session ? "Редактировать работу" : "Новая работа";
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

document.getElementById("btn-export-json").addEventListener("click", () => send({ type: "EXPORT_JSON" }));
document.getElementById("btn-export-txt").addEventListener("click", () => send({ type: "EXPORT_TXT" }));
document.getElementById("btn-export-md").addEventListener("click", () => send({ type: "EXPORT_MD" }));

// ─── Live update from background ─────────────────────────────────────────────

browser.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  // Не обновляем пока открыта модалка цитаты — иначе сбросятся несохранённые изменения
  const modalOpen = !document.getElementById("modal-entry").classList.contains("hidden");
  if (!modalOpen) loadAll();
});

// ─── Start ────────────────────────────────────────────────────────────────────

loadAll();
