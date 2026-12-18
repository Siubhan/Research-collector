const usage = byId("usage-filter");
const originFilter = byId("origin-filter");
const filterButton = byId("filter-toggle");
filterButton.onclick = () => {
  const panel = byId("filters");
  panel.hidden = !panel.hidden;
  filterButton.setAttribute("aria-expanded", String(!panel.hidden));
};
usage.onchange = originFilter.onchange = () => renderEntries();

function syncFilters() {
  const old = originFilter.value;
  const sources = new Map();
  for (const e of scopeEntries()) {
    if (e.url) sources.set(publicationUrl(e), sourceTitle(e));
  }
  originFilter.replaceChildren(new Option(t("Все источники", "All sources"), ""));
  for (const [url, name] of sources) {
    originFilter.add(new Option(name && name !== url ? name + " · " + url : url, url));
  }
  if (sources.has(old)) originFilter.value = old;
  originFilter.title = originFilter.value;
  filterButton.classList.toggle("active", !!(usage.value || originFilter.value));
  const manual = byId("sort-select").querySelector('[value=manual]');
  manual.disabled = byId("global").checked;
  if (manual.disabled && currentSort === "manual") currentSort = byId("sort-select").value = "date-desc";
  byId("sort-select").title = currentSort === "manual" ? t("Перетаскивайте записи внутри группы", "Drag entries within their group") : "";
}

async function changeArchive(sessionId) {
  const result = await send({ type: "ARCHIVE_WORK", sessionId });
  if (!result.ok) return notify(t("Нужна хотя бы одна активная работа", "Keep at least one active project"));
  await loadAll();
}
function renderArchive() {
  const folder = byId("archive");
  const items = Object.values(state.sessions).filter(w => w.archived);
  folder.hidden = !items.length;
  folder.querySelector("summary").textContent = t("Архив", "Archive") + " · " + items.length;
  folder.querySelector("div").replaceChildren(...items.map(w => {
    const row = makeElement("section", "");
    const restore = makeElement("button", "chip-btn", t("Вернуть", "Restore"));
    restore.onclick = () => changeArchive(w.id);
    row.append(makeElement("span", "", w.name), restore);
    return row;
  }));
}

function markMatches(node, q) {
  const text = node.textContent;
  const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
  let offset = 0;
  for (const match of text.matchAll(pattern)) {
    if (!offset) node.replaceChildren();
    node.append(text.slice(offset, match.index), makeElement("mark", "", match[0]));
    offset = match.index + match[0].length;
  }
  if (offset) node.append(text.slice(offset));
}
function decorateCard(card, entry, query) {
  const q = query.trim().replace(/^#(?=.)/, "");
  if (q) {
    for (const node of card.querySelectorAll(".entry-title,.entry-text,.entry-source")) markMatches(node, q);
    const hidden = [entry.comment, ...(entry.tags || []), ...Object.values(entry.bibliography || {}), entry.pageTitle, entry.url];
    const hit = hidden.find(v => v?.toLowerCase().includes(q.toLowerCase()));
    if (hit && !card.querySelector("mark")) {
      const start = Math.max(0, hit.toLowerCase().indexOf(q.toLowerCase()) - 25);
      const snippet = makeElement("small", "match", hit.slice(start, start + q.length + 60));
      markMatches(snippet, q);
      card.append(snippet);
    }
  }
  if (currentSort !== "manual" || selecting) return;
  card.classList.add("manual");
  const after = event => event.clientY > card.getBoundingClientRect().top + card.offsetHeight / 2;
  card.ondragover = event => {
    if (!draggedEntry || draggedEntry === entry.id) return;
    const source = state.sessions[entry.workId].entries.find(e => e.id === draggedEntry);
    if (!source || !!source.pinned !== !!entry.pinned) return;
    event.preventDefault();
    card.dataset.drop = after(event) ? "after" : "before";
  };
  card.ondragleave = () => delete card.dataset.drop;
  card.ondrop = async event => {
    event.preventDefault();
    delete card.dataset.drop;
    if (!draggedEntry) return;
    await send({ type: "REORDER_ENTRY", sessionId: entry.workId, id: draggedEntry, target: entry.id, after: after(event) });
    await loadAll();
  };
}

let formatted = false;
let noteLinks = new Set();
const draftKey = () => "draft:" + (currentEntryId || "new:" + currentWork);
function clearDraft() {
  browser.storage.local.remove(draftKey());
  byId("draft-status").textContent = "";
}
function saveDraft() {
  if (!entryModal.classList.contains("editing")) return;
  if (!dirty()) return clearDraft();
  const key = draftKey();
  const values = {};
  for (const field of document.querySelectorAll(".entry-editor input[id],.entry-editor textarea")) values[field.id] = field.value;
  const draft = { values, color: selectedEntryColor, formatted, links: [...noteLinks] };
  browser.storage.local.set({ [key]: draft }).then(() => {
    if (key === draftKey() && dirty()) byId("draft-status").textContent = t("Черновик сохранён", "Draft saved");
  }).catch(() => notify(t("Черновик не сохранён", "Draft not saved")));
}
document.querySelector(".entry-editor").addEventListener("input", saveDraft);
async function offerDraft() {
  const key = draftKey();
  const draft = (await browser.storage.local.get(key))[key];
  if (!draft || key !== draftKey() || dirty() || !entryModal.classList.contains("editing")) return;
  for (const field of document.querySelectorAll(".entry-editor input[id],.entry-editor textarea")) {
    if (Object.hasOwn(draft.values, field.id)) field.value = draft.values[field.id];
  }
  formatted = draft.formatted;
  noteLinks = new Set(draft.links);
  selectedEntryColor = draft.color;
  updateEntrySwatches();
  renderLinks();
  updateTextStats();
  byId("draft-status").textContent = t("Восстановлено", "Restored");
}

// Only interpret markup inserted via the toolbar. All content stays in text nodes.
function renderFormatted(root, text) {
  root.replaceChildren();
  let list;
  for (const line of text.split("\n")) {
    const bullet = line.startsWith("- ");
    if (bullet && !list) {
      list = document.createElement("ul");
      root.append(list);
    }
    if (!bullet) list = null;
    const row = document.createElement(bullet ? "li" : "div");
    (list || root).append(row);
    for (const part of (bullet ? line.slice(2) : line).split(/(\*\*[^*]+\*\*|\*[^*]+\*)/)) {
      const width = /^\*\*[^*]+\*\*$/.test(part) ? 2 : /^\*[^*]+\*$/.test(part) ? 1 : 0;
      row.append(width ? makeElement(width === 2 ? "strong" : "em", "", part.slice(width, -width)) : part);
    }
    if (!line) row.append(document.createElement("br"));
  }
}
document.querySelectorAll("#format-bar button").forEach((button, index) => {
  button.onclick = () => {
    const field = byId("modal-text");
    let start = field.selectionStart;
    const end = field.selectionEnd;
    if (index === 2) start = field.value.slice(0, start).lastIndexOf("\n") + 1;
    const selectedText = field.value.slice(start, end);
    const token = ["**", "*", "- "][index];
    const value = index === 2 ? selectedText.replace(/^/gm, token) : token + selectedText + token;
    field.setRangeText(value, start, end, "end");
    field.focus();
    if (index !== 2) field.setSelectionRange(start + token.length, end + token.length);
    formatted = true;
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
});

function renderLinks() {
  const list = byId("links");
  const related = byId("related");
  related.replaceChildren();
  const choices = list.querySelector("div");
  choices.replaceChildren();
  for (const e of state.sessions[currentWork].entries) {
    if (e.id === currentEntryId) continue;
    const title = e.title || e.text.slice(0, 70);
    if (noteLinks.has(e.id) || e.links?.includes(currentEntryId)) {
      const link = makeElement("button", "chip-btn", "↗ " + title);
      link.onclick = () => openEntryModal({ ...e, workId: currentWork, workColor: state.sessions[currentWork].color });
      related.append(link);
    }
    if (!list.open) continue;
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = noteLinks.has(e.id);
    check.onchange = () => {
      if (check.checked) noteLinks.add(e.id);
      else noteLinks.delete(e.id);
      saveDraft();
    };
    const label = document.createElement("label");
    label.append(check, title);
    choices.append(label);
  }
  list.hidden = !state.sessions[currentWork].entries.some(e => e.id !== currentEntryId);
}
byId("links").ontoggle = () => {
  if (byId("links").open) renderLinks();
};

function setupStudio(entry) {
  byId("draft-status").textContent = "";
  formatted = !!entry.formatted;
  if (formatted) renderFormatted(byId("preview-text"), entry.text);
  noteLinks = new Set(entry.links || []);
  byId("links").open = false;
  renderLinks();
  const pin = byId("pin-note");
  function paintPin() {
    pin.setAttribute("aria-pressed", String(!!entry.pinned));
    pin.title = entry.pinned ? t("Открепить", "Unpin") : t("Закрепить", "Pin");
    pin.setAttribute("aria-label", pin.title);
  }
  paintPin();
  pin.onclick = async () => {
    const pinned = !entry.pinned;
    const result = await send({ type: "UPDATE_ENTRY", entryId: entry.id, fields: { pinned } });
    if (!result.ok) return;
    entry.pinned = pinned;
    if (entry.id === currentEntryId) paintPin();
    await loadAll();
  };
  const versions = byId("versions");
  versions.hidden = !entry.history?.length;
  versions.open = false;
  versions.querySelector("div").replaceChildren(...(entry.history || []).map(version => {
    const item = document.createElement("section");
    const restore = makeElement("button", "chip-btn", t("В редактор", "Load into editor"));
    restore.onclick = () => {
      if (dirty() && !confirm(t("Заменить текущий текст?", "Replace current text?"))) return;
      for (const key of ["title", "text", "comment"]) byId("modal-" + key).value = version[key];
      formatted = version.formatted;
      versions.open = false;
      updateTextStats();
      saveDraft();
    };
    item.append(new Date(version.at).toLocaleString(), makeElement("p", "", [version.title, version.text, version.comment].filter(Boolean).join("\n")), restore);
    return item;
  }));
}

function toggleFocus(enabled) {
  entryModal.classList.toggle("focus-mode", enabled);
  byId("focus-mode").setAttribute("aria-pressed", String(enabled));
  document.querySelector(".app").inert = enabled;
}
byId("focus-mode").onclick = () => toggleFocus(!entryModal.classList.contains("focus-mode"));

document.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || selecting || picker.open ||
      event.target.matches("input,textarea,select") || document.querySelector("dialog[open],:popover-open,.modal:not(.hidden):not(#modal-entry)") ||
      entryModal.classList.contains("editing")) return;
  const step = { ArrowDown: 1, ArrowUp: -1, ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!step || (!reading() && !event.target.closest(".entry-card"))) return;
  const entries = getSortedFilteredEntries(search.value);
  const id = reading() ? currentEntryId : event.target.closest(".entry-card").dataset.id;
  const index = entries.findIndex(e => e.id === id);
  if (index < 0 || !entries[index + step]) return;
  event.preventDefault();
  openEntryModal(entries[index + step]);
  document.querySelector('.entry-card[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
});

const rail = byId("rail-width");
function resizeRail(value) {
  rail.value = value;
  document.body.style.setProperty("--rail", "clamp(340px, " + rail.value + "vw, 100vw - 380px)");
}
rail.oninput = () => resizeRail(rail.value);
rail.onchange = () => browser.storage.local.set({ railWidth: rail.value });
browser.storage.local.get("railWidth").then(({ railWidth }) => resizeRail(railWidth || 36));
