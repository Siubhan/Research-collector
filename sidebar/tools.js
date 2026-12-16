const byId = id => document.getElementById(id);

function setFavorites(enabled) {
  favoritesOnly = enabled;
  byId("favorites").setAttribute("aria-pressed", String(enabled));
  byId("favorites").textContent = enabled ? "★" : "☆";
}

byId("favorites").onclick = () => {
  setFavorites(!favoritesOnly);
  renderEntries();
};

function reference(entry) {
  const title = entry.pageTitle || shortUrl(entry.url);
  const url = entry.url.split(":~:text=")[0].replace(/#$/, "");
  const date = entry.savedAt ? new Date(entry.savedAt).toLocaleDateString("ru-RU") : "";
  return title + ". URL: " + url + (date ? " (дата обращения: " + date + ")" : "") + ".";
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    byId("copy-status").textContent = "Скопировано";
  } catch {
    byId("copy-status").textContent = "Скопируйте вручную\n" + text;
  }
}

function setupReading(entry) {
  byId("copy-status").textContent = "";
  byId("copy-quote").onclick = () => copyText([entry.text, entry.pageTitle, entry.url].filter(Boolean).join("\n"));
  byId("copy-ref").disabled = !entry.url;
  byId("copy-ref").title = "Шаблон для веб-страницы. Дата обращения взята из даты сохранения.";
  byId("copy-ref").onclick = () => copyText(reference(entry));
  byId("tags").value = (entry.tags || []).join(", ");
  byId("preview-tags").textContent = (entry.tags || []).map(tag => "#" + tag).join(" ");
  const star = byId("favorite");
  star.textContent = entry.favorite ? "★ Убрать из избранного" : "☆ В избранное";
  star.onclick = async () => {
    const favorite = !entry.favorite;
    const result = await send({ type: "UPDATE_ENTRY", entryId: entry.id, fields: { favorite } });
    if (!result.ok) return;
    entry.favorite = favorite;
    if (currentEntryId === entry.id) star.textContent = favorite ? "★ Убрать из избранного" : "☆ В избранное";
    await loadAll();
  };
}

byId("backup").onclick = async () => {
  const { sessions } = await send({ type: "GET_SESSIONS" });
  const backup = { format: "research-collector-v1", works: Object.values(sessions) };
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json" }));
  link.download = "research-collector-" + new Date().toISOString().slice(0, 10) + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
};

byId("import").onclick = () => byId("backup-file").click();
byId("backup-file").onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = "";
  try {
    const input = JSON.parse(await file.text());
    const result = await send({ type: "RESTORE_BACKUP", input });
    if (!result.ok) throw new Error("Import failed");
    byId("data-status").textContent = "Добавлено работ — " + result.count;
    await loadAll();
    byId("reset-filters").click();
  } catch {
    byId("data-status").textContent = "Не удалось импортировать. Проверьте формат JSON и свободное место.";
  }
};

async function renderTrash() {
  const items = await send({ type: "GET_TRASH" });
  const list = byId("trash");
  list.textContent = items.length ? "" : "Корзина пуста";
  for (const { work, entry } of items.reverse()) {
    const row = document.createElement("section");
    const title = document.createElement("div");
    title.textContent = work ? "Работа «" + work.name + "» (" + work.entries.length + ")" :
      "Цитата «" + (entry.title || entry.text).slice(0, 80) + "»";
    row.append(title);
    for (const restore of [true, false]) {
      const button = document.createElement("button");
      button.className = "chip-btn";
      button.textContent = restore ? "Восстановить" : "Удалить навсегда";
      button.onclick = async () => {
        if (!restore && !await confirmDelete("Удалить навсегда? " + title.textContent, true)) return;
        const result = await send({ type: "CHANGE_TRASH", id: (work || entry).id, restore });
        byId("data-status").textContent = result.ok ? (restore ? "Восстановлено" : "Удалено навсегда") : "Не удалось выполнить действие";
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
  byId("tools").showModal();
  renderTrash();
};
