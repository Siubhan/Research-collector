let selecting = false;
let currentWork;
let originalFields;
let noticeTimer;
const selected = new Set();

function scopeEntries() {
  const works = byId("global").checked ? Object.values(state.sessions) : [state.sessions[state.activeSession]];
  return works.filter(w => !w.archived).flatMap(work => work.entries.map(entry => ({
    ...entry, workId: work.id, workName: work.name, workColor: work.color
  })));
}

function editorSnapshot() {
  return JSON.stringify(["modal-title", "modal-text", "modal-comment", "tags", "page-number", "section-name", "pub-title", "pub-author", "pub-publisher", "pub-year"]
    .map(id => byId(id).value).concat(selectedEntryColor, formatted, ...noteLinks));
}

function dirty() {
  return entryModal.classList.contains("editing") && originalFields !== editorSnapshot();
}

function canDiscard() {
  if (!dirty()) return true;
  if (!confirm(t("Удалить черновик и закрыть?", "Discard draft and close?"))) return false;
  clearDraft();
  return true;
}

window.addEventListener("beforeunload", event => {
  if (dirty()) {
    event.preventDefault();
    event.returnValue = true;
  }
});

function notify(message, undo) {
  clearTimeout(noticeTimer);
  byId("notice-text").textContent = message;
  byId("notice").hidden = false;
  byId("undo").hidden = !undo;
  byId("undo").onclick = async () => {
    byId("notice").hidden = true;
    const result = await send(undo);
    if (!result.ok) notify(t("Не удалось отменить", "Undo failed"));
    await loadAll();
  };
  noticeTimer = setTimeout(() => byId("notice").hidden = true, 9000);
}

function offerRestore(id) {
  notify(t("В корзине", "Moved to trash"), { type: "CHANGE_TRASH", id, restore: true });
}

async function removeEntry(id) {
  const result = await send({ type: "DELETE_ENTRY", entryId: id });
  if (result.ok) offerRestore(id);
  else notify(t("Ошибка удаления", "Delete failed"));
  return result.ok;
}

function setSelecting(enabled) {
  selecting = enabled;
  byId("export-open").disabled = enabled;
  selected.clear();
  byId("bulk").hidden = !enabled;
  byId("select-mode").textContent = enabled ? t("Готово", "Done") : t("Выбрать", "Select");
  byId("entries-list").classList.toggle("selecting", enabled);
}

function updateSelection(entries) {
  if (!selecting) return;
  const visible = new Set(entries.map(entry => entry.id));
  for (const id of selected) if (!visible.has(id)) selected.delete(id);
  byId("quantity").textContent = selected.size;
  byId("bulk-move").disabled = byId("export-open").disabled = !selected.size;
}

byId("select-mode").onclick = () => {
  setSelecting(!selecting);
  renderEntries();
};
byId("select-all").onclick = () => {
  const visible = getSortedFilteredEntries(search.value);
  if (selected.size === visible.length) selected.clear();
  else visible.forEach(entry => selected.add(entry.id));
  renderEntries();
};
byId("global").onchange = () => {
  selected.clear();
  renderColorFilter();
  renderEntries();
};
byId("bulk-move").onclick = () => showMove([...selected], byId("global").checked ? null : state.activeSession);
function exportSelection(format) {
  const entries = getSortedFilteredEntries(search.value).filter(e => selected.has(e.id));
  if (entries.length) format({ name: t("Выбранные записи", "Selected entries"), entries });
}
function exportSelectedJson() {
  const works = Object.values(state.sessions).map(work => ({
    ...work, entries: work.entries.filter(entry => selected.has(entry.id))
  })).filter(work => work.entries.length);
  downloadWorks(works);
}

const exportMenu = byId("export-menu");
exportMenu.onbeforetoggle = event => {
  if (event.newState === "open") {
    byId("export-target").textContent = selecting
      ? t("Выбрано", "Selected") + " · " + selected.size
      : state.sessions[state.activeSession].name;
  }
};
exportMenu.ontoggle = () => {
  if (!exportMenu.matches(":popover-open")) return;
  const anchor = byId("export-open").getBoundingClientRect();
  exportMenu.style.left = Math.max(6, anchor.right - exportMenu.offsetWidth) + "px";
  exportMenu.style.top = Math.max(6, Math.min(anchor.bottom + 4, innerHeight - exportMenu.offsetHeight - 6)) + "px";
};
window.addEventListener("resize", () => exportMenu.hidePopover());
exportMenu.onclick = event => {
  const format = event.target.dataset.format;
  if (!format) return;
  exportMenu.hidePopover();
  const writer = { docx: exportWord, txt: exportTxt, md: exportMarkdown, json: exportJson }[format];
  if (!selecting) writer(state.sessions[state.activeSession]);
  else if (selected.size && format === "json") exportSelectedJson();
  else exportSelection(writer);
};

byId("options").onclick = () => browser.runtime.openOptionsPage();

document.addEventListener("keydown", event => {
  if (exportMenu.matches(":popover-open") || document.querySelector("dialog[open]") || picker.open) return;
  if (event.key === "Escape") {
    if (entryModal.classList.contains("focus-mode")) return toggleFocus(false);
    if (!byId("modal-move").classList.contains("hidden")) byId("modal-move-close").click();
    else if (!byId("modal-session").classList.contains("hidden")) byId("modal-session-close").click();
    else if (!entryModal.classList.contains("hidden")) byId("modal-close").click();
    else if (selecting) byId("select-mode").click();
  }
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && entryModal.classList.contains("editing")) {
    event.preventDefault();
    byId("modal-save").click();
  }
  if (event.key === "/" && !event.target.matches("input,textarea,select") && !document.querySelector(".modal:not(.hidden):not(#modal-entry)") && (entryModal.classList.contains("hidden") || (isSplit() && reading()))) {
    event.preventDefault();
    search.focus();
  }
});
