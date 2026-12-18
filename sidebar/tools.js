const byId = id => document.getElementById(id);

function setFavorites(enabled) {
  favoritesOnly = enabled;
  byId("favorites").setAttribute("aria-pressed", String(enabled));
}

byId("favorites").onclick = () => {
  setFavorites(!favoritesOnly);
  renderEntries();
};

function pageLabel(entry) {
  return entry.page ? t(", с. ", ", p. ") + entry.page : "";
}

function sourceTitle(entry) {
  return entry.bibliography?.title || entry.pageTitle || shortUrl(entry.url);
}

function references(entries) {
  const sources = new Map();
  for (const entry of entries) {
    const url = publicationUrl(entry);
    if (url && (!sources.has(url) || entry.bibliography && !sources.get(url).bibliography)) {
      sources.set(url, entry);
    }
  }
  const numbers = new Map();
  const lines = [];
  for (const [url, entry] of sources) {
    numbers.set(url, numbers.size + 1);
    lines.push(numbers.size + ". " + reference({ ...entry, url, page: "" }));
  }
  return { numbers, lines };
}

function reference(entry) {
  const info = entry.bibliography || {};
  const title = [info.author, sourceTitle(entry), info.publisher, info.year].filter(Boolean).join(". ");
  const url = sourceUrl(entry.url);
  const date = entry.savedAt ? new Date(entry.savedAt).toLocaleDateString("ru-RU") : "";
  return title + pageLabel(entry) + ". URL: " + url + (date ? " (дата обращения: " + date + ")" : "") + ".";
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    byId("copy-status").textContent = t("Скопировано", "Copied");
  } catch {
    byId("copy-status").textContent = t("Скопируйте вручную\n", "Copy manually\n") + text;
  }
}

function setupReading(entry) {
  byId("copy-status").textContent = "";
  const used = byId("used");
  used.checked = !!entry.used;
  used.onchange = async () => {
    const value = used.checked;
    const result = await send({ type: "UPDATE_ENTRY", entryId: entry.id, fields: { used: value } });
    if (result.ok) entry.used = value;
    else if (currentEntryId === entry.id) used.checked = !!entry.used;
    await loadAll();
  };
  const copy = byId("copy-quote");
  copy.title = entry.url ? t("Копировать с источником", "Copy with source") : t("Копировать текст", "Copy text");
  copy.setAttribute("aria-label", copy.title);
  copy.replaceChildren(lineIcon("M9 9h11v12H9ZM15 6V3H4v12h2"), entry.url ? t("С источником", "With source") : t("Копировать текст", "Copy text"));
  byId("copy-ref").replaceChildren(lineIcon("M9 9h11v12H9ZM15 6V3H4v12h2"), t("Ссылка по ГОСТ", "GOST reference"));
  byId("copy-quote").onclick = () => copyText([entry.text, (entry.url ? sourceTitle(entry) : "") + pageLabel(entry), sourceUrl(entry.url)].filter(Boolean).join("\n"));
  byId("copy-ref").disabled = !entry.url;
  byId("copy-ref").title = t("Шаблон для веб-страницы. Дата обращения взята из даты сохранения.", "Web page template using the save date as the access date.");
  byId("copy-ref").onclick = () => copyText(reference(entry));
  byId("tags").value = (entry.tags || []).join(", ");
  byId("preview-tags").replaceChildren(...(entry.tags || []).map(tag => {
    const button = makeElement("button", "chip-btn", "#" + tag);
    button.onclick = () => {
      byId("modal-close").click();
      search.value = "#" + tag;
      renderEntries();
    };
    return button;
  }));
  const star = byId("favorite");
  function showFavorite(enabled) {
    star.setAttribute("aria-pressed", String(!!enabled));
    star.title = enabled ? t("Убрать из избранного", "Remove from favorites") : t("В избранное", "Add to favorites");
    star.setAttribute("aria-label", star.title);
  }
  showFavorite(entry.favorite);
  star.onclick = async () => {
    const favorite = !entry.favorite;
    const result = await send({ type: "UPDATE_ENTRY", entryId: entry.id, fields: { favorite } });
    if (!result.ok) return;
    entry.favorite = favorite;
    if (currentEntryId === entry.id) showFavorite(favorite);
    await loadAll();
  };
}

byId("backup").onclick = async () => {
  const { sessions } = await send({ type: "GET_SESSIONS" });
  downloadWorks(Object.values(sessions));
};

function downloadWorks(works) {
  const backup = { format: "research-collector-v1", works };
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json" }));
  link.download = "research-collector-" + new Date().toISOString().slice(0, 10) + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

byId("import").onclick = () => byId("backup-file").click();
byId("backup-file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  try {
    const input = JSON.parse(await file.text());
    const result = await send({ type: "RESTORE_BACKUP", input });
    if (!result.ok) throw new Error("Import failed");
    byId("data-status").textContent = t("Добавлено работ — ", "Projects imported — ") + result.count;
    await loadAll();
    byId("reset-filters").click();
  } catch {
    byId("data-status").textContent = t("Не удалось импортировать. Проверьте формат JSON и свободное место.", "Import failed. Check the JSON format and available storage.");
  }
};

async function renderTrash() {
  const items = await send({ type: "GET_TRASH" });
  const list = byId("trash");
  list.textContent = items.length ? "" : t("Корзина пуста", "Trash is empty");
  for (const { work, entry } of items.reverse()) {
    const row = document.createElement("section");
    const title = document.createElement("div");
    title.textContent = work ? t("Работа «", "Project «") + work.name + "» (" + work.entries.length + ")" :
      (entry.url ? t("Цитата «", "Quote «") : t("Заметка «", "Note «")) + (entry.title || entry.text).slice(0, 80) + "»";
    row.append(title);
    for (const restore of [true, false]) {
      const button = document.createElement("button");
      button.className = "chip-btn";
      button.textContent = restore ? t("Восстановить", "Restore") : t("Удалить навсегда", "Delete permanently");
      button.onclick = async () => {
        if (!restore && !await confirmDelete(t("Удалить навсегда? ", "Delete permanently? ") + title.textContent, true)) return;
        const result = await send({ type: "CHANGE_TRASH", id: (work || entry).id, restore });
        byId("trash-status").textContent = result.ok ? (restore ? t("Восстановлено", "Restored") : t("Удалено навсегда", "Permanently deleted")) : t("Не удалось выполнить действие", "Action failed");
        await renderTrash();
        await loadAll();
      };
      row.append(button);
    }
    list.append(row);
  }
}

byId("tools-open").onclick = () => {
  byId("data-status").textContent = "";
  const entries = state.sessions[state.activeSession].entries;
  const sources = new Set(entries.map(publicationUrl).filter(Boolean));
  byId("stats").textContent = [
    t("Записи", "Entries") + " · " + entries.length,
    t("Источники", "Sources") + " · " + sources.size,
    t("Комментарии", "Comments") + " · " + entries.filter(e => e.comment?.trim()).length
  ].join("   /   ");
  byId("tools").showModal();
};

byId("trash-open").onclick = () => {
  byId("trash-status").textContent = "";
  byId("trash-dialog").showModal();
  renderTrash();
};
